import React, { useEffect, useState } from "react";
import { AnalyzedMatch, ExpertDataSource } from "../types";
import { ExternalLink, Scale, ShieldCheck } from "lucide-react";
import { getMatchStatusLabel } from "../services/matchStatus";

interface PredictionComparatorProps {
  matches: AnalyzedMatch[];
  onSelect: (item: AnalyzedMatch) => void;
  lastUpdated: string;
  expertSources: ExpertDataSource[];
  expertUpdatedAt: string | null;
}

type ExpertPick = "" | "Domicile" | "Nul" | "Extérieur";

const AI_FALLBACK_VALUE = "__ai_fallback__";
const AUTO_SOURCE_VALUE = "__auto_source__";
type StoredExpertPick = ExpertPick | typeof AI_FALLBACK_VALUE;

const expertSourceLinks = [
  {
    id: "football-whispers",
    name: "Football Whispers",
    description: "Conseils et analyses publiés par leurs experts",
    url: "https://footballwhispers.com/blog/todays-betting-tips/",
  },
  {
    id: "footballpredictions",
    name: "FootballPredictions.NET",
    description: "Prédictions quotidiennes et analyses statistiques",
    url: "https://footballpredictions.net/",
  },
  {
    id: "forebet",
    name: "Forebet",
    description: "Prévisions statistiques par match et compétition",
    url: "https://www.forebet.com/en/football-tips-and-predictions-for-today",
  },
  {
    id: "predictz",
    name: "PredictZ",
    description: "Pronostics quotidiens par championnat",
    url: "https://www.predictz.com/predictions/",
  },
];

export const PredictionComparator: React.FC<PredictionComparatorProps> = ({
  matches,
  onSelect,
  lastUpdated,
  expertSources,
  expertUpdatedAt,
}) => {
  const [selectedMatchId, setSelectedMatchId] = useState(matches[0]?.match.idEvent || "");
  const [expertPicks, setExpertPicks] = useState<Record<string, Record<string, StoredExpertPick>>>(() => {
    try {
      const saved = localStorage.getItem("fabs_foot_expert_picks");
      return saved ? JSON.parse(saved) : {};
    } catch (error) {
      console.error("Impossible de lire les sélections d’experts enregistrées.", error);
      return {};
    }
  });

  useEffect(() => {
    if (!matches.some((item) => item.match.idEvent === selectedMatchId)) {
      setSelectedMatchId(matches[0]?.match.idEvent || "");
    }
  }, [matches, selectedMatchId]);

  useEffect(() => {
    try {
      localStorage.setItem("fabs_foot_expert_picks", JSON.stringify(expertPicks));
    } catch (error) {
      console.error("Impossible d’enregistrer les sélections d’experts.", error);
    }
  }, [expertPicks]);

  const currentMatch = matches.find((item) => item.match.idEvent === selectedMatchId);
  const hasVerifiedStats = currentMatch?.prediction.dataBasis === "verified";

  return (
    <div className="rubric-view">
      <div className="rubric-view-header">
        <h2><Scale size={24} /> Comparateur des sources de pronostics</h2>
        <p>Consultez l’analyse IA Fab’s Foot et les publications récentes de sites d’experts, sans cotes.</p>
      </div>

      <div className="source-transparency" role="note">
        <ShieldCheck size={19} />
        <span>
          Les matchs publiés par FootballPredictions.NET et ses pronostics 1N2 explicitement libellés sont actualisés
          automatiquement. Les autres sources restent en lien manuel si leur accès ou leur format ne permet pas une
          extraction fiable. Le secours IA n’est jamais attribué à un site ; vos choix manuels restent dans ce navigateur.
          Collecte experte : {expertUpdatedAt ? new Date(expertUpdatedAt).toLocaleString() : "indisponible"} ·
          Données officielles : {lastUpdated || "date indisponible"}.
        </span>
      </div>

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
          <section className="expert-comparison">
            <article className="expert-source-card ai-source-card">
              <div className="expert-source-heading">
                <span className="status-badge">FAB’S FOOT · IA</span>
                <span className="expert-updated">{currentMatch.match.strTime || "Horaire à confirmer"}</span>
              </div>
              <h3>{currentMatch.match.strHomeTeam} <span>vs</span> {currentMatch.match.strAwayTeam}</h3>
              <p className="expert-competition">
                {currentMatch.match.strLeague || currentMatch.competition.label} · {getMatchStatusLabel(currentMatch.match)}
              </p>
              {currentMatch.prediction.probabilities && (
                <>
                  <div className="ai-pick">
                    <span>{hasVerifiedStats ? "Pronostic IA · historique vérifié" : "Pronostic IA de secours · historique insuffisant"}</span>
                    <strong>{currentMatch.prediction.winner}</strong>
                    <span>{currentMatch.prediction.confidence}% estimation · Score indicatif {currentMatch.prediction.score}</span>
                  </div>
                  <div className="probability-row" aria-label="Probabilités IA">
                    {[
                      ["Domicile", currentMatch.prediction.probabilities.home],
                      ["Nul", currentMatch.prediction.probabilities.draw],
                      ["Extérieur", currentMatch.prediction.probabilities.away],
                    ].map(([label, probability]) => (
                      <div key={label} className="probability-item">
                        <span>{label}</span>
                        <strong>{probability}%</strong>
                      </div>
                    ))}
                  </div>
                  {currentMatch.prediction.metricProjections && (
                    <div className="ai-metric-summary">
                      <strong>Projections IA — données non live</strong>
                      <span>Tirs cadrés : {currentMatch.prediction.metricProjections.shotsOnTarget.home}–{currentMatch.prediction.metricProjections.shotsOnTarget.away} · total {currentMatch.prediction.metricProjections.shotsOnTarget.rangeMin}–{currentMatch.prediction.metricProjections.shotsOnTarget.rangeMax}</span>
                      <span>Corners : {currentMatch.prediction.metricProjections.corners.home}–{currentMatch.prediction.metricProjections.corners.away} · total {currentMatch.prediction.metricProjections.corners.rangeMin}–{currentMatch.prediction.metricProjections.corners.rangeMax}</span>
                    </div>
                  )}
                  <button className="details" onClick={() => onSelect(currentMatch)}>
                    Voir l’analyse IA détaillée
                  </button>
                </>
              )}
            </article>

            {expertSourceLinks.map((source) => {
              const savedPick = expertPicks[currentMatch.match.idEvent]?.[source.id];
              const automaticPick = currentMatch.match.expertPredictions?.find(
                (prediction) => prediction.sourceId === source.id,
              );
              const expertPick = savedPick
                ? savedPick === AI_FALLBACK_VALUE ? "" : savedPick
                : automaticPick?.selection ?? "";
              const selectedValue = savedPick ??
                (automaticPick ? AUTO_SOURCE_VALUE : AI_FALLBACK_VALUE);
              const sourceStatus = expertSources.find((item) => item.id === source.id);
              const sourceStatusLabel = sourceStatus?.status === "ok"
                ? "Collecte automatique active"
                : sourceStatus?.status === "manual_only"
                  ? "Consultation manuelle uniquement"
                  : sourceStatus?.status === "no_public_match_data"
                    ? "Aucune donnée publique exploitable"
                    : "Collecte indisponible";
              const comparisonPick = expertPick || currentMatch.prediction.winner;
              const agreesWithAi = comparisonPick === currentMatch.prediction.winner;
              return (
              <article className="expert-source-card external-source-card" key={source.name}>
                <div className="expert-source-heading">
                  <span className="source-type">SOURCE EXTERNE</span>
                  <ExternalLink size={17} aria-hidden="true" />
                </div>
                <h3>{source.name}</h3>
                <p>{source.description}</p>
                <p className="source-status">
                  {sourceStatusLabel}{sourceStatus?.detail ? ` · ${sourceStatus.detail}` : ""}
                </p>
                <p className="source-notice">
                  {savedPick && savedPick !== AI_FALLBACK_VALUE
                    ? "Sélection 1N2 saisie manuellement."
                    : savedPick === AI_FALLBACK_VALUE
                      ? `Estimation IA de secours : ${currentMatch.prediction.winner}. Ce n’est pas le pronostic du site.`
                      : automaticPick
                        ? `Pronostic 1N2 importé de la page éditeur : ${automaticPick.selection}.`
                        : `Aucun pronostic 1N2 vérifié pour ce match. Secours IA : ${currentMatch.prediction.winner}.`}
                </p>
                <label className="expert-pick-label">
                  Pronostic comparé
                  <select
                    value={selectedValue}
                    onChange={(event) => {
                      const pick = event.currentTarget.value;
                      if (pick === AUTO_SOURCE_VALUE) {
                        setExpertPicks((previous) => {
                          const nextMatchPicks = { ...previous[currentMatch.match.idEvent] };
                          delete nextMatchPicks[source.id];
                          return { ...previous, [currentMatch.match.idEvent]: nextMatchPicks };
                        });
                        return;
                      }
                      if (pick === AI_FALLBACK_VALUE) {
                        setExpertPicks((previous) => {
                          return {
                            ...previous,
                            [currentMatch.match.idEvent]: {
                              ...previous[currentMatch.match.idEvent],
                              [source.id]: AI_FALLBACK_VALUE,
                            },
                          };
                        });
                        return;
                      }
                      if (pick !== "Domicile" && pick !== "Nul" && pick !== "Extérieur") return;
                      setExpertPicks((previous) => ({
                        ...previous,
                        [currentMatch.match.idEvent]: {
                          ...previous[currentMatch.match.idEvent],
                          [source.id]: pick,
                        },
                      }));
                    }}
                  >
                    {automaticPick && (
                      <option value={AUTO_SOURCE_VALUE}>
                        Pronostic importé : {automaticPick.selection}
                      </option>
                    )}
                    <option value={AI_FALLBACK_VALUE}>Estimation IA de secours (pas le choix du site)</option>
                    <option value="Domicile">Victoire domicile</option>
                    <option value="Nul">Match nul</option>
                    <option value="Extérieur">Victoire extérieur</option>
                  </select>
                </label>
                <p className={`expert-alignment ${agreesWithAi ? "agrees" : "differs"}`}>
                  {expertPick
                    ? agreesWithAi
                      ? "Même choix que l’IA"
                      : "Choix différent de l’IA"
                    : "Aucun choix expert vérifié à comparer"}
                </p>
                <a href={automaticPick?.sourceUrl || source.url} target="_blank" rel="noopener noreferrer">
                  {automaticPick ? "Ouvrir la prédiction publiée" : "Consulter les pronostics du site"} <ExternalLink size={14} />
                </a>
              </article>
            );})}
          </section>
          <p className="source-disclaimer">
            Les cartes issues d’un site expert sont signalées comme non confirmées par l’organisateur officiel.
            Seuls les choix explicitement publiés sont attribués à leur source; les autres valeurs restent des estimations IA.
          </p>
        </>
      ) : (
        <div className="message">Aucun match n’est disponible pour l’instant.</div>
      )}
    </div>
  );
};
