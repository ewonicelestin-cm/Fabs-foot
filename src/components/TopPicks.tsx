import React from "react";
import { ArrowRight, ShieldCheck, Sparkles, Trophy } from "lucide-react";
import { AnalyzedMatch } from "../types";
import { TopPick } from "../services/topPicks";

interface TopPicksProps {
  picks: TopPick[];
  onSelect: (item: AnalyzedMatch) => void;
}

function formattedDate(dateEvent?: string): string {
  if (!dateEvent) return "Date à confirmer";
  const date = new Date(`${dateEvent}T12:00:00Z`);
  return Number.isNaN(date.getTime())
    ? dateEvent
    : date.toLocaleDateString("fr-FR", {
        weekday: "short",
        day: "numeric",
        month: "short",
        timeZone: "UTC",
      });
}

export const TopPicks: React.FC<TopPicksProps> = ({ picks, onSelect }) => (
  <section className="top-picks" aria-labelledby="top-picks-title">
    <div className="top-picks-heading">
      <div>
        <span className="top-picks-eyebrow"><Sparkles size={14} /> SÉLECTION DU JOUR</span>
        <h3 id="top-picks-title"><Trophy size={21} /> Les 4 pronos sûrs</h3>
        <p>Les meilleures sélections 1/2 selon les signaux IA et experts disponibles.</p>
      </div>
      <span className="top-picks-count">{picks.length}/4</span>
    </div>

    <div className="top-picks-disclaimer" role="note">
      <ShieldCheck size={17} />
      <span>
        Aucun pronostic n’est sûr ni garanti. Les cotes ne sont pas collectées : une value bookmaker ne peut pas être calculée.
      </span>
    </div>

    {picks.length === 0 ? (
      <div className="top-picks-empty">
        Pas assez de signaux vérifiés pour proposer une sélection fiable aujourd’hui.
      </div>
    ) : (
      <div className="top-picks-grid">
        {picks.map((pick, index) => {
          const { item } = pick;
          const isHomeWin = pick.selection === "Domicile";
          const selectedTeam = isHomeWin
            ? item.match.strHomeTeam
            : item.match.strAwayTeam;
          const aiProbabilityLabel = item.prediction.dataBasis === "verified"
            ? "Estimation IA · historique vérifié"
            : item.prediction.dataBasis === "partial"
              ? "Estimation IA indicative · historique partiel"
              : "Estimation IA indicative · sans historique";
          const expertAgreementLabel = pick.expertSources.length > 0
            ? pick.aiAgrees && item.prediction.dataBasis === "verified"
              ? "IA vérifiée + expert alignés"
              : pick.aiAgrees
                ? "Expert + IA de secours alignés"
                : "Choix expert · IA en désaccord"
            : "IA · statistiques vérifiées";

          return (
            <article className="top-pick-card" key={item.match.idEvent}>
              <div className="top-pick-card-heading">
                <span className="top-pick-number">{String(index + 1).padStart(2, "0")}</span>
                <span className={`top-pick-signal ${pick.aiAgrees && pick.expertSources.length ? "aligned" : ""}`}>
                  {expertAgreementLabel}
                </span>
              </div>
              <p className="top-pick-meta">
                {formattedDate(item.match.dateEvent)} · {item.match.strTime || "Horaire à confirmer"}
              </p>
              <h4>
                {item.match.strHomeTeam} <span>vs</span> {item.match.strAwayTeam}
              </h4>
              <p className="top-pick-league">
                {item.match.strLeague || item.competition.label}
              </p>
              <div className="top-pick-selection">
                <span>Issue retenue</span>
                <strong>Victoire {selectedTeam}</strong>
                <small>{pick.selection === "Domicile" ? "1 · Domicile" : "2 · Extérieur"}</small>
              </div>
              <div className="top-pick-evidence">
                <span>{aiProbabilityLabel}</span>
                <strong>{pick.aiProbability}% sur cette issue</strong>
                {pick.expertSources.length > 0 ? (
                  <span>
                    Expert{pick.expertSources.length > 1 ? "s" : ""} : {pick.expertSources.map((source) => source.name).join(", ")}
                  </span>
                ) : (
                  <span>Aucun pronostic expert publié pour ce match</span>
                )}
              </div>
              <div className="top-pick-actions">
                {pick.expertSources[0] && (
                  <a
                    href={pick.expertSources[0].url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Source experte
                  </a>
                )}
                <button className="details" onClick={() => onSelect(item)}>
                  Voir l’analyse <ArrowRight size={15} />
                </button>
              </div>
            </article>
          );
        })}
      </div>
    )}
  </section>
);
