const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');
require('dotenv').config();

const app = express();
const port = process.env.PORT || 4000;

// Middleware
app.use(cors());
app.use(express.json());

// PostgreSQL Pool configuration
const pool = new Pool({
  connectionString: process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/fabs_foot_db',
});

function normalizeExpertPublication(body) {
  const sourceName = body.sourceName || body.expertName;
  const sourceUrl = body.sourceUrl;
  const homeTeam = body.homeTeam;
  const awayTeam = body.awayTeam;
  const market = body.market;
  const choice = body.choice || body.pick || body.tip || body.recommendation;
  const publishedAt = body.publishedAt || body.dateEvent;

  if (![sourceName, sourceUrl, homeTeam, awayTeam, market, choice, publishedAt].every(value => typeof value === 'string' && value.trim())) {
    throw new Error('Champs requis : sourceName, sourceUrl, homeTeam, awayTeam, market, choice et publishedAt.');
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(sourceUrl);
  } catch {
    throw new Error('sourceUrl doit être une URL HTTPS valide.');
  }
  if (parsedUrl.protocol !== 'https:') {
    throw new Error('sourceUrl doit utiliser HTTPS.');
  }
  if (Number.isNaN(Date.parse(publishedAt))) {
    throw new Error('publishedAt doit être une date valide.');
  }

  const confidence = body.confidence == null ? null : Number(body.confidence);
  const odds = body.odds == null ? null : Number(body.odds);
  if (confidence !== null && (!Number.isFinite(confidence) || confidence < 0 || confidence > 100)) {
    throw new Error('confidence doit être comprise entre 0 et 100.');
  }
  if (odds !== null && (!Number.isFinite(odds) || odds <= 1)) {
    throw new Error('odds doit être une cote décimale supérieure à 1.');
  }

  return {
    sourceName: sourceName.trim(),
    sourceUrl: parsedUrl.toString(),
    matchId: typeof body.matchId === 'string' ? body.matchId : typeof body.idEvent === 'string' ? body.idEvent : '',
    homeTeam: homeTeam.trim(),
    awayTeam: awayTeam.trim(),
    market: market.trim(),
    choice: choice.trim(),
    publishedAt: new Date(publishedAt).toISOString(),
    confidence,
    odds,
    analysis: typeof body.analysis === 'string' ? body.analysis : null,
  };
}

// Middleware d'authentification
const authMiddleware = (req, res, next) => {
  const apiKey = req.headers['x-api-key'];
  if (!apiKey || apiKey !== process.env.N8N_INGEST_API_KEY) {
    return res.status(401).json({ success: false, error: 'Non autorisé' });
  }
  next();
};

const fs = require('fs');
const path = require('path');
const FALLBACK_FILE = path.join(__dirname, 'fallback-predictions.json');

async function saveExpertPublication(body) {
  const publication = normalizeExpertPublication(body);
  try {
    const result = await pool.query(
      `INSERT INTO expert_predictions
        (source_name, source_url, match_id, home_team, away_team, market, choice, published_at, confidence, odds, analysis)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       ON CONFLICT (source_name, match_id, home_team, away_team, market, published_at)
       DO UPDATE SET source_url = EXCLUDED.source_url, confidence = EXCLUDED.confidence,
         odds = EXCLUDED.odds, analysis = EXCLUDED.analysis, received_at = CURRENT_TIMESTAMP
       RETURNING id`,
      [
        publication.sourceName, publication.sourceUrl, publication.matchId, publication.homeTeam,
        publication.awayTeam, publication.market, publication.choice, publication.publishedAt,
        publication.confidence, publication.odds, publication.analysis,
      ],
    );
    return { ...publication, id: String(result.rows[0].id) };
  } catch (err) {
    console.warn('[Fallback] Base de données injoignable, écriture dans fallback-predictions.json');
    let data = [];
    if (fs.existsSync(FALLBACK_FILE)) {
      data = JSON.parse(fs.readFileSync(FALLBACK_FILE, 'utf8'));
    }
    data.push(publication);
    fs.writeFileSync(FALLBACK_FILE, JSON.stringify(data, null, 2));
    return { ...publication, id: 'fallback-' + Date.now() };
  }
}

app.get('/api/expert-predictions', async (_req, res) => {
  try {
    let dbPredictions = [];
    try {
      const result = await pool.query(
        `SELECT id::text AS id, source_name AS "sourceName", source_url AS "sourceUrl",
          match_id AS "matchId", home_team AS "homeTeam", away_team AS "awayTeam",
          market, choice, published_at AS "publishedAt",
          confidence::float8 AS confidence, odds::float8 AS odds, analysis
         FROM expert_predictions
         ORDER BY published_at DESC LIMIT 1000`
      );
      dbPredictions = result.rows;
    } catch (e) {
      console.warn('[Fallback] Lecture BDD impossible');
    }

    let filePredictions = [];
    if (fs.existsSync(FALLBACK_FILE)) {
      filePredictions = JSON.parse(fs.readFileSync(FALLBACK_FILE, 'utf8'));
    }

    const all = [...dbPredictions, ...filePredictions];
    const unique = Array.from(new Map(all.map(item => [`${item.homeTeam}-${item.awayTeam}-${item.publishedAt}`, item])).values());

    res.json({ predictions: unique });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Impossible de charger les publications.' });
  }
});

app.post('/api/expert-predictions/ingest', authMiddleware, async (req, res) => {
  try {
    const data = Array.isArray(req.body) ? req.body : [req.body];
    const results = await Promise.all(data.map(item => saveExpertPublication({
      sourceName: 'TipsAudit',
      sourceUrl: 'https://tipsaudit.com/',
      homeTeam: item.homeTeam,
      awayTeam: item.awayTeam,
      market: 'Prédiction IA',
      choice: item.prediction,
      publishedAt: item.date,
      confidence: item.probHome,
      analysis: `Ligue: ${item.league} | Score: ${item.exactScore}`
    })));
    res.status(201).json({ success: true, count: results.length });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});


app.post('/api/expert-predictions', async (req, res) => {
  try {
    const publication = await saveExpertPublication(req.body);
    res.status(201).json({ success: true, publication });
  } catch (err) {
    const isValidationError = err instanceof Error && (
      err.message.startsWith('Champs requis') ||
      err.message.startsWith('sourceUrl') ||
      err.message.startsWith('publishedAt') ||
      err.message.startsWith('confidence') ||
      err.message.startsWith('odds')
    );
    if (!isValidationError) console.error('[Expert predictions] Save failed:', err);
    res.status(isValidationError ? 400 : 500).json({
      success: false,
      error: isValidationError ? err.message : 'Impossible d’enregistrer la publication expert.',
    });
  }
});

// Health check endpoint
app.get('/api/health', async (req, res) => {
  try {
    const dbResult = await pool.query('SELECT NOW()');
    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      databaseTime: dbResult.rows[0].now,
    });
  } catch (err) {
    res.status(500).json({
      status: 'error',
      message: 'Database connection failed',
      error: err.message,
    });
  }
});

// Get matches for today or upcoming
app.get('/api/matches', async (req, res) => {
  try {
    const { date } = req.query;
    let query = 'SELECT * FROM matches';
    let params = [];

    if (date) {
      query += ' WHERE date_event = $1';
      params.push(date);
    }

    query += ' ORDER BY date_event ASC, str_time ASC LIMIT 50';

    const result = await pool.query(query, params);
    res.json({
      success: true,
      count: result.rows.length,
      matches: result.rows,
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Upsert match (for n8n webhook sync)
app.post('/api/matches', async (req, res) => {
  try {
    const { idEvent, competitionId, homeTeam, awayTeam, dateEvent, strTime, status, homeScore, awayScore, sourceName, sourceUrl, verified } = req.body;

    const query = `
      INSERT INTO matches (id_event, competition_id, home_team, away_team, date_event, str_time, status, home_score, away_score, source_name, source_url, verified, updated_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, CURRENT_TIMESTAMP)
      ON CONFLICT (id_event) DO UPDATE SET
        status = EXCLUDED.status,
        home_score = EXCLUDED.home_score,
        away_score = EXCLUDED.away_score,
        verified = EXCLUDED.verified,
        updated_at = CURRENT_TIMESTAMP
      RETURNING *;
    `;

    const values = [idEvent, competitionId || 'general', homeTeam, awayTeam, dateEvent, strTime, status || 'Not Started', homeScore || null, awayScore || null, sourceName || 'n8n-sync', sourceUrl || '', verified || false];

    const result = await pool.query(query, values);
    res.json({ success: true, match: result.rows[0] });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Webhook pour la collecte automatique des publications d'experts n8n
app.post('/api/webhooks/n8n-expert-publication', async (req, res) => {
  try {
    const publication = await saveExpertPublication(req.body);
    console.log(`[n8n Webhook] Publication de ${publication.sourceName} reçue pour ${publication.homeTeam} vs ${publication.awayTeam}`);
    res.status(201).json({ success: true, publication });
  } catch (err) {
    const isValidationError = err instanceof Error && (
      err.message.startsWith('Champs requis') ||
      err.message.startsWith('sourceUrl') ||
      err.message.startsWith('publishedAt') ||
      err.message.startsWith('confidence') ||
      err.message.startsWith('odds')
    );
    if (!isValidationError) console.error('[n8n Webhook Error]', err);
    res.status(isValidationError ? 400 : 500).json({ success: false, error: err.message });
  }
});

// Get team stats
app.get('/api/stats/:teamName', async (req, res) => {
  try {
    const { teamName } = req.params;
    const result = await pool.query('SELECT * FROM team_stats WHERE LOWER(team_name) = LOWER($1)', [teamName]);
    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Team stats not found' });
    }
    res.json({ success: true, stats: result.rows[0] });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.listen(port, () => {
  console.log(`Fab's Foot Backend API running on port ${port}`);
});
