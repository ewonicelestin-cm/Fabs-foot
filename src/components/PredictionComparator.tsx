import React, { useEffect, useMemo, useState } from "react";
import { AnalyzedMatch } from "../types";
import { ExpertPredictionPublication, matchesExpertPublication, normalizePredictionOutcome } from "../services/expertPredictions";
import { ExternalLink, Scale, ShieldCheck } from "lucide-react";
import { getMatchStatusLabel } from "../services/matchStatus";

interface PredictionComparatorProps {
  matches: AnalyzedMatch[];
  expertPredictions: ExpertPredictionPublication[];
  error: string;
  onSelect: (item: AnalyzedMatch) => void;
  lastUpdated: string;
}

export const PredictionComparator: React.FC<PredictionComparatorProps> = ({
  matches,
  expertPredictions,
  error,
  onSelect,
  lastUpdated,
}) => {
  const [selectedMatchId, setSelectedMatchId] = useState(matches[0]?.match.idEvent || "");

  useEffect(() => {
    if (!matches.some((item) => item.match.idEvent === selectedMatchId)) {
      setSelectedMatchId(matches[0]?.match.idEvent || "");
    }
  }, [matches, selectedMatchId]);

  const currentMatch = matches.find((item) => item.match.idEvent === selectedMatchId);
  const matchPublications = useMemo(() => currentMatch
    ? expertPredictions.filter((publication) => matchesExpertPublication(publication, currentMatch.match))
    : [], [currentMatch, expertPredictions]);
  const aiOutcome = currentMatch
    ? normalizePredictionOutcome(currentMatch.prediction.winner, currentMatch.match.strHomeTeam, currentMatch.match.strAwayTeam)
    : null;
  const expertOutcomes = matchPublications
    .map((publication) => normalizePredictionOutcome(publication.choice, publication.homeTeam, publication.awayTeam))
    .filter((outcome): outcome is string => outcome !== null);
  const distinctSources = new Set(matchPublications.map((publication) => publication.sourceName)).size;
  const consensusCount = aiOutcome
    ? expertOutcomes.filter((outcome) => outcome === aiOutcome).length
    : 0;
  const expertChoiceCounts = expertOutcomes.reduce<Record<string, number>>((counts, outcome) => {
    counts[outcome] = (counts[outcome] || 0) + 1;
    return counts;
  }, {});
  const expertMajority = Object.entries(expertChoiceCounts).sort((a, b) => b[1] - a[1])[0];
  const aiAnalysis = currentMatch?.analysis;
  const diversification = currentMatch?.prediction.diversification;

  return (
    <div className="rubric-view">
      <div className="rubric-view-header">
        <h2><Scale size={24} /> Comparateur IA et experts</h2>
        <p>Chaque match dispose d’une analyse Fab’s Foot unique, confrontée aux pronostics publiés et collectés par n8n.</p>
      </div>

      <div className="source-transparency" role="note">
        <ShieldCheck size={19} />
        <span>
          Les publications expertes doivent provenir du flux n8n avec leur source et leur URL d’origine.
          Aucune sélection ou cote ne sera supposée lorsqu’une publication manque.
          Analyse IA mise à jour : {lastUpdated || "date indisponible"}.
        </span>
      </div>

      {error && <div className="error" role="alert">{error}</div>}

      {matches.length > 0 && (
        <div className="prediction-match-select">
          <label htmlFor="prediction-match">Match à analyser</label>
          <select
            id="prediction-match"
            value={currentMatch?.match.idEvent || ""}
            onChange={(event) => setSelectedMatchId(event.target.value)}
          >
            {matches.map((item) => (
              <option key={item.match.idEvent} value={item.match.idEvent}>
                {item.match.strHomeTeam} vs {item.match.strAwayTeam} ({item.match.strLeague || item.competition.label})
              </option>
            ))}
          </select>
        </div>
      )}

      {currentMatch ? (
        <>
          <article className="expert-source-card ai-source-card">
            <div className="expert-source-heading">
              <span className="status-badge">FAB’S FOOT · IA</span>
              <span className="expert-updated">{currentMatch.match.strTime || "Horaire à confirmer"}</span>
            </div>
            <h3>{currentMatch.match.strHomeTeam} <span>vs</span> {currentMatch.match.strAwayTeam}</h3>
            <p className="expert-competition">
              {currentMatch.match.strLeague || currentMatch.competition.label} · {getMatchStatusLabel(currentMatch.match)}
            </p>
            <div className="ai-pick">
              <span>{currentMatch.prediction.dataBasis === "verified" ? "Pronostic IA · historique vérifié" : "Pronostic IA · estimation avec données limitées"}</span>
              <strong>{currentMatch.prediction.winner}</strong>
              <span>{currentMatch.prediction.confidence}% estimés · score indicatif {currentMatch.prediction.score}</span>
            </div>
            <div className="probability-row" aria-label="Probabilités IA">
              {[
                ["Domicile", currentMatch.prediction.probabilities.home],
                ["Nul", currentMatch.prediction.probabilities.draw],
                ["Extérieur", currentMatch.prediction.probabilities.away],
              ].map(([label, probability]) => (
                <div key={label} className="probability-item"><span>{label}</span><strong>{probability}%</strong></div>
              ))}
            </div>
            {aiAnalysis && (
              <section className="ai-analysis" style={{ marginTop: 16 }}>
                <div className="expert-source-heading">
                  <span className="status-badge">ANALYSE UNIQUE · {aiAnalysis.signature}</span>
                  <span className="expert-updated">
                    {aiAnalysis.dataBasis === "verified"
                      ? "Historique vérifié"
                      : aiAnalysis.dataBasis === "partial"
                        ? "Historique partiel"
                        : "Données limitées"}
                  </span>
                </div>
                <p style={{ fontWeight: 600, marginTop: 10 }}>{aiAnalysis.headline}</p>
                <div className="probability-row" aria-label="Facteurs d’analyse">
                  {aiAnalysis.factors.map((factor) => (
                    <div key={factor.label} className="probability-item">
                      <span>{factor.label}</span>
                      <strong>{factor.value}</strong>
                    </div>
                  ))}
                </div>
                {aiAnalysis.narrative.map((paragraph, index) => (
                  <p key={index} style={{ color: "var(--text-muted)" }}>{paragraph}</p>
                ))}
                {aiAnalysis.particularity && (
                  <p className="expert-alignment differs">Particularité conservée : {aiAnalysis.particularity}</p>
                )}
                {diversification && (
                  <p className={`expert-alignment ${diversification.adjusted ? "agrees" : "differs"}`}>
                    {diversification.adjusted ? "Choix diversifié" : "Choix conservé"} : {diversification.reason}
                  </p>
                )}
              </section>
            )}
            <button className="details" onClick={() => onSelect(currentMatch)}>Voir l’analyse IA détaillée</button>
          </article>

          <section className="expert-comparison">
            {matchPublications.length ? matchPublications.map((publication) => {
              const expertOutcome = normalizePredictionOutcome(publication.choice, publication.homeTeam, publication.awayTeam);
              return (
                <article className="expert-source-card external-source-card" key={publication.id}>
                  <div className="expert-source-heading">
                    <span className="source-type">{publication.market}</span>
                    <ExternalLink size={17} aria-hidden="true" />
                  </div>
                  <h3>{publication.sourceName}</h3>
                  <p className="expert-updated">Publié le {publication.publishedAt}</p>
                  <div className="ai-pick">
                    <span>Pronostic publié</span>
                    <strong>{publication.choice}</strong>
                    {publication.confidence !== undefined && <span>Confiance publiée : {publication.confidence}%</span>}
                    {publication.odds !== undefined && <span>Cote publiée : {publication.odds}</span>}
                  </div>
                  <p className={`expert-alignment ${expertOutcome && aiOutcome === expertOutcome ? "agrees" : "differs"}`}>
                    {expertOutcome
                      ? aiOutcome === expertOutcome ? "Convergence sur le 1N2" : "Divergence avec l’IA sur le 1N2"
                      : "Marché différent du 1N2 : comparaison de choix non applicable"}
                  </p>
                  {publication.analysis && <p>{publication.analysis}</p>}
                  <a href={publication.sourceUrl} target="_blank" rel="noopener noreferrer">
                    Vérifier la publication originale <ExternalLink size={14} />
                  </a>
                </article>
              );
            }) : (
              <div className="message">
                {import.meta.env.VITE_EXPERT_PREDICTIONS_API_URL
                  ? "Aucun pronostic expert reçu pour ce match. Les liens externes ne sont pas présentés comme des recommandations."
                  : "API des publications non configurée. Définissez VITE_EXPERT_PREDICTIONS_API_URL pour intégrer les publications enregistrées par n8n."}
              </div>
            )}
          </section>

          {distinctSources >= 2 && (
            <div className="source-transparency" role="status">
              {expertMajority && consensusCount > 0
                ? `${consensusCount} source(s) experte(s) sur ${distinctSources} convergent avec le choix IA.`
                : `Les ${distinctSources} sources expertes n’ont pas de majorité concordant avec l’IA.`}
              {expertMajority && ` Choix majoritaire des experts : ${expertMajority[0]} (${expertMajority[1]} publication(s)).`}
            </div>
          )}
          <p className="source-disclaimer">
            La convergence n’est pas une garantie de résultat. Vérifiez la date, le marché et la publication d’origine ;
            les pronostics restent incertains.
          </p>
        </>
      ) : (
        <div className="message">Aucun match n’est disponible pour l’instant.</div>
      )}
    </div>
  );
};
