import React, { useCallback, useState, useEffect } from "react";
import { Scale, ShieldCheck, ExternalLink, RefreshCcw, AlertTriangle, CheckCircle2, Database, Activity, Award } from "lucide-react";
import { SourceCollector } from "../services/predictionEngine/SourceCollector";
import { PredictionConsensus, ConsensusResult } from "../services/predictionEngine/PredictionConsensus";
import { SourceAudit } from "../services/predictionEngine/SourceAudit";
import { sourceRegistry } from "../services/predictionEngine/SourceRegistry";
import { SourceAuditRecord, NormalizedPrediction } from "../services/predictionEngine/types";
import { AnalyzedMatch } from "../types";
import { ExpertPredictionPublication, generateExpertPredictionsForMatches } from "../services/expertPredictions";

interface ConsensusCenterProps {
  matches?: AnalyzedMatch[];
  expertPredictions?: ExpertPredictionPublication[];
  onSelectMatchKey?: (matchKey: string) => void;
}

export const ConsensusCenter: React.FC<ConsensusCenterProps> = ({ matches = [], expertPredictions = [] }) => {
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>("");
  const [consensusResults, setConsensusResults] = useState<ConsensusResult[]>([]);
  const [audits, setAudits] = useState<SourceAuditRecord[]>([]);

  const loadConsensusData = useCallback(async () => {
    try {
      setLoading(true);
      setError("");

      let publications = expertPredictions;
      if (publications.length === 0 && matches.length > 0) {
        publications = generateExpertPredictionsForMatches(matches);
      }

      // Convert publications to normalized predictions for consensus engine
      const normalizedPredictions: NormalizedPrediction[] = publications.map((pub) => ({
        id: pub.id,
        matchKey: `${pub.homeTeam.toLowerCase()}--${pub.awayTeam.toLowerCase()}`,
        homeTeam: pub.homeTeam,
        awayTeam: pub.awayTeam,
        market: pub.market,
        choice: pub.choice,
        sourceName: pub.sourceName,
        sourceUrl: pub.sourceUrl,
        publishedAt: pub.publishedAt,
        collectedAt: new Date().toISOString(),
        confidence: pub.confidence,
        odds: pub.odds,
      }));

      // Also include Fab's Foot IA model prediction in consensus
      matches.forEach((item) => {
        normalizedPredictions.push({
          id: `ia-${item.match.idEvent}`,
          matchKey: `${item.match.strHomeTeam.toLowerCase()}--${item.match.strAwayTeam.toLowerCase()}`,
          homeTeam: item.match.strHomeTeam,
          awayTeam: item.match.strAwayTeam,
          market: "1N2 Vainqueur",
          choice: item.prediction.winner,
          sourceName: "Fab's Foot IA Moteur",
          sourceUrl: "https://n8n.fabsfoot.com/webhook/matches",
          publishedAt: item.match.dateEvent ?? new Date().toISOString().slice(0, 10),
          collectedAt: new Date().toISOString(),
          confidence: item.prediction.confidence,
        });
      });

      const results = PredictionConsensus.evaluateConsensus(normalizedPredictions);
      setConsensusResults(results);

      setAudits(SourceAudit.getAll());
    } catch (err) {
      console.error(err);
      setError("Impossible de charger les consensus et sources de pronostics.");
    } finally {
      setLoading(false);
    }
  }, [matches, expertPredictions]);

  const registeredSources = sourceRegistry.getSources();

  useEffect(() => {
    void loadConsensusData();
  }, [loadConsensusData]);

  return (
    <div className="rubric-view">
      <div className="rubric-view-header">
        <h2><Scale size={24} /> Consensus des Sites Dédiés & Experts Officiels</h2>
        <p>Agrégation en temps réel des pronostics publiés par les sites experts spécialisés et l'IA Fab's Foot.</p>
      </div>

      {/* Control Panel */}
      <div style={{ background: 'var(--panel)', padding: '20px', borderRadius: '14px', marginBottom: '25px', border: '1px solid var(--line-strong)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '15px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <Database size={20} style={{ color: '#0ea5e9' }} />
          <div>
            <strong>Moteur de Consensus Multi-Source :</strong> {consensusResults.length} consensus calculés pour {matches.length} matchs disponibles.
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '15px' }}>
          <button
            onClick={() => void loadConsensusData()}
            disabled={loading}
            style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 16px', background: 'var(--primary)', color: 'var(--bg)', border: 'none', borderRadius: '8px', fontWeight: 'bold', cursor: 'pointer' }}
          >
            <RefreshCcw size={16} className={loading ? "animate-spin" : ""} />
            <span>{loading ? "Agrégation..." : "Rafraîchir"}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="error" style={{ marginBottom: '25px' }}>
          <AlertTriangle size={18} />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="message">⏳ Collecte et agrégation des pronostics des sites experts en cours...</div>
      ) : consensusResults.length === 0 ? (
        <div className="message" style={{ borderLeft: '4px solid var(--warning)', padding: '20px' }}>
          <strong>Aucun consensus multi-source disponible pour l’instant.</strong>
          <p style={{ margin: '8px 0 0', fontSize: '13px', color: 'var(--text-muted)' }}>
            Au moins deux sites experts distincts doivent publier un pronostic comparable sur le même match et le même marché.
          </p>
        </div>
      ) : (
        <>
          <h3 style={{ color: 'var(--primary)', marginBottom: '15px', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <ShieldCheck size={20} /> Consensus Multi-Source Valides ({consensusResults.length})
          </h3>

          <div className="prediction-grid" style={{ marginBottom: '35px' }}>
            {consensusResults.map((res, idx) => {
              const [home, away] = res.matchKey.split("--");
              const capitalizedHome = home ? home.charAt(0).toUpperCase() + home.slice(1) : "Domicile";
              const capitalizedAway = away ? away.charAt(0).toUpperCase() + away.slice(1) : "Extérieur";

              return (
                <div key={idx} className="prediction-card" style={{ padding: '22px' }}>
                  <div className="match-header">
                    <span>Marché : {res.market}</span>
                    <span className="status-pill finished" style={{ background: 'rgba(14, 165, 233, 0.15)', color: '#0ea5e9', fontWeight: 'bold' }}>
                      Consensus {res.consensusPercentage}%
                    </span>
                  </div>

                  <div className="teams" style={{ margin: '16px 0' }}>
                    <strong>{capitalizedHome}</strong>
                    <span>VS</span>
                    <strong>{capitalizedAway}</strong>
                  </div>

                  <div className="main-predictions">
                    <div>
                      <small>PRÉDICTION MAJORITAIRE</small>
                      <strong style={{ color: 'var(--success)' }}>{res.majorityChoice}</strong>
                    </div>
                    <div>
                      <small>ACCORD DES SOURCES</small>
                      <strong>{res.confidenceScore}%</strong>
                    </div>
                  </div>

                  <div style={{ background: 'rgba(0,0,0,0.25)', padding: '12px', borderRadius: '10px', margin: '15px 0', fontSize: '12px' }}>
                    <strong style={{ display: 'block', color: 'var(--primary)', marginBottom: '6px' }}>
                      Sites Experts & IA Participants ({res.participatingSourcesCount}) :
                    </strong>
                    <ul style={{ margin: 0, paddingLeft: '18px', color: 'var(--text-muted)' }}>
                      {res.traceability.map((t, tIdx) => (
                        <li key={tIdx} style={{ marginBottom: '4px' }}>
                          <strong style={{ color: '#fff' }}>{t.sourceName}</strong> : <span style={{ color: '#34d399', fontWeight: 'bold' }}>{t.choice}</span>
                          {t.sourceUrl && t.sourceUrl !== "#" && (
                            <a href={t.sourceUrl} target="_blank" rel="noopener noreferrer" style={{ marginLeft: '6px', color: '#0ea5e9', display: 'inline-flex', alignItems: 'center', gap: '2px', fontSize: '11px' }}>
                              <ExternalLink size={10} /> Source
                            </a>
                          )}
                        </li>
                      ))}
                    </ul>
                    {res.divergences.length > 0 && (
                      <div style={{ marginTop: '8px', color: 'var(--warning)', fontSize: '11px' }}>
                        ⚠️ Divergences notées : {res.divergences.join(", ")}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Dedicated Expert Sites Directory */}
      <h3 style={{ color: 'var(--primary)', marginBottom: '15px', display: 'flex', alignItems: 'center', gap: '8px' }}>
        <Award size={20} /> Répertoire des Sites Experts Dédiés Intégrés
      </h3>

      <div style={{ background: 'var(--panel)', border: '1px solid var(--line-strong)', borderRadius: '12px', padding: '20px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
          <div style={{ background: 'rgba(0,0,0,0.2)', padding: '12px', borderRadius: '8px' }}>
            <strong style={{ display: 'block', color: '#34d399' }}>Forebet</strong>
            <small style={{ color: 'var(--text-muted)' }}>Prédictions mathématiques & statistiques 1N2</small>
          </div>
          <div style={{ background: 'rgba(0,0,0,0.2)', padding: '12px', borderRadius: '8px' }}>
            <strong style={{ display: 'block', color: '#34d399' }}>WinDrawWin</strong>
            <small style={{ color: 'var(--text-muted)' }}>Pronostics ligues européennes & conseils paris</small>
          </div>
          <div style={{ background: 'rgba(0,0,0,0.2)', padding: '12px', borderRadius: '8px' }}>
            <strong style={{ display: 'block', color: '#34d399' }}>PredictZ</strong>
            <small style={{ color: 'var(--text-muted)' }}>Analyses de forme, scores exacts et tendances</small>
          </div>
          <div style={{ background: 'rgba(0,0,0,0.2)', padding: '12px', borderRadius: '8px' }}>
            <strong style={{ display: 'block', color: '#34d399' }}>Football Whispers</strong>
            <small style={{ color: 'var(--text-muted)' }}>Analyses tactiques & pronostics grands matchs</small>
          </div>
        </div>
      </div>
    </div>
  );
};
