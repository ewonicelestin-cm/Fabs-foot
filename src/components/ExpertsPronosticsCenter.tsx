import React, { useMemo, useState } from "react";
import { AnalyzedMatch } from "../types";
import {
  DedicatedExpertSite,
  ExpertPredictionPublication,
  getDedicatedExpertSites,
  isDedicatedExpertPublication,
  matchesExpertPublication,
  normalizePredictionOutcome,
  publicationBelongsToSite,
} from "../services/expertPredictions";
import { Award, ExternalLink, ShieldCheck, Globe, CheckCircle2, Clock } from "lucide-react";

interface ExpertsPronosticsCenterProps {
  matches: AnalyzedMatch[];
  expertPredictions: ExpertPredictionPublication[];
  error: string;
  onSelect: (item: AnalyzedMatch) => void;
}

export const ExpertsPronosticsCenter: React.FC<ExpertsPronosticsCenterProps> = ({
  matches,
  expertPredictions,
  error,
  onSelect,
}) => {
  const [selectedExpert, setSelectedExpert] = useState("ALL");
  const [showUndedicated, setShowUndedicated] = useState(false);

  // Sites d'experts dédiés configurés (registre + VITE_EXPERT_SITES).
  const dedicatedSites = useMemo<DedicatedExpertSite[]>(() => getDedicatedExpertSites(), []);

  // Publications reçues, associées aux matchs affichés.
  const joined = useMemo(() => expertPredictions.flatMap((publication) => {
    const match = matches.find((item) => matchesExpertPublication(publication, item.match));
    return match ? [{ publication, match }] : [];
  }), [expertPredictions, matches]);

  // Publications rattachées à un site d'expert dédié.
  const dedicatedJoined = useMemo(
    () => joined.filter(({ publication }) => isDedicatedExpertPublication(publication)),
    [joined],
  );

  const displayed = showUndedicated ? joined : dedicatedJoined;

  const experts = Array.from(new Set(displayed.map(({ publication }) => publication.sourceName)));
  const filtered = selectedExpert === "ALL"
    ? displayed
    : displayed.filter(({ publication }) => publication.sourceName === selectedExpert);

  const siteActivity = dedicatedSites.map((site) => ({
    site,
    received: expertPredictions.filter((publication) => publicationBelongsToSite(publication, site)).length,
  }));

  const undedicatedCount = joined.length - dedicatedJoined.length;

  return (
    <div className="rubric-view">
      <div className="rubric-view-header">
        <h2><Award size={24} /> Pronostics des sites d’experts dédiés</h2>
        <p>Rubrique consacrée aux publications des sites d’experts dédiés, confrontées au pronostic IA du même match.</p>
      </div>

      <div className="source-transparency" role="note">
        <ShieldCheck size={19} />
        <span>
          Seules les publications reçues avec leur source et leur lien d’origine sont affichées. Seuls les sites d’experts
          dédiés configurés sont présentés par défaut. Aucun pronostic, nom d’expert, cote ou niveau de confiance n’est inventé.
        </span>
      </div>

      {error && <div className="error" role="alert">{error}</div>}

      <section className="expert-site-registry">
        <div className="expert-site-registry-header">
          <Globe size={18} />
          <strong>Sites d’experts dédiés ({dedicatedSites.length})</strong>
        </div>
        <ul className="expert-site-list">
          {siteActivity.map(({ site, received }) => (
            <li key={site.domain} className="expert-site-item">
              <div className="expert-site-info">
                <strong>{site.name}</strong>
                <a href={site.url} target="_blank" rel="noopener noreferrer">
                  {site.domain} <ExternalLink size={11} />
                </a>
              </div>
              <span className={`status-pill ${received > 0 ? "live" : "unknown"}`}>
                {received > 0 ? <CheckCircle2 size={12} /> : <Clock size={12} />}
                {received > 0 ? `${received} publication${received > 1 ? "s" : ""}` : "en attente"}
              </span>
            </li>
          ))}
        </ul>
      </section>

      {(joined.length > 0 || undedicatedCount > 0) && (
        <div className="expert-source-controls">
          {undedicatedCount > 0 && (
            <label className="expert-source-toggle">
              <input
                type="checkbox"
                checked={showUndedicated}
                onChange={(event) => setShowUndedicated(event.target.checked)}
              />
              Afficher aussi les sources non dédiées ({undedicatedCount})
            </label>
          )}
          {experts.length > 1 && (
            <label className="expert-pick-label">
              Filtrer par site dédié
              <select value={selectedExpert} onChange={(event) => setSelectedExpert(event.target.value)}>
                <option value="ALL">Tous les sites ({experts.length})</option>
                {experts.map((expert) => <option key={expert} value={expert}>{expert}</option>)}
              </select>
            </label>
          )}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="message">
          {error
            ? "Les publications des experts ne sont pas disponibles actuellement."
            : !import.meta.env.VITE_EXPERT_PREDICTIONS_API_URL
              ? "API des publications non configurée. Définissez VITE_EXPERT_PREDICTIONS_API_URL pour afficher les pronostics des sites d’experts dédiés."
              : "Aucune publication d’un site d’expert dédié n’a encore été reçue pour les matchs affichés."}
        </div>
      ) : (
        <section className="prediction-grid">
          {filtered.map(({ publication, match }) => {
            const expertOutcome = normalizePredictionOutcome(
              publication.choice,
              match.match.strHomeTeam,
              match.match.strAwayTeam,
            );
            const aiOutcome = normalizePredictionOutcome(
              match.prediction.winner,
              match.match.strHomeTeam,
              match.match.strAwayTeam,
            );
            const isDedicated = isDedicatedExpertPublication(publication);
            return (
              <article key={publication.id} className="prediction-card" style={{ padding: 22 }}>
                <div className="match-header">
                  <span>{publication.market} · publié le {publication.publishedAt}</span>
                  <span className={`status-pill ${isDedicated ? "upcoming" : "unknown"}`}>{publication.sourceName}</span>
                </div>
                {!isDedicated && (
                  <p className="expert-alignment differs">Source non dédiée — affichée à titre informatif.</p>
                )}
                <div className="competition-chip" style={{ marginTop: 12 }}>
                  <strong>{match.match.strLeague || match.competition.label}</strong>
                </div>
                <div className="teams" style={{ margin: "18px 0" }}>
                  <strong>{match.match.strHomeTeam}</strong><span>VS</span><strong>{match.match.strAwayTeam}</strong>
                </div>
                <div className="main-predictions">
                  <div><small>PUBLICATION EXPERT</small><strong>{publication.choice}</strong></div>
                  <div><small>PRONOSTIC FAB’S FOOT IA</small><strong>{match.prediction.winner}</strong></div>
                </div>
                {expertOutcome && aiOutcome && (
                  <p className={`expert-alignment ${expertOutcome === aiOutcome ? "agrees" : "differs"}`}>
                    {expertOutcome === aiOutcome ? "L’expert et l’IA convergent sur le 1N2." : "Divergence sur le 1N2 : comparer les analyses avant décision."}
                  </p>
                )}
                <p style={{ color: "var(--text-muted)" }}>
                  {publication.confidence !== undefined && `Confiance publiée : ${publication.confidence}%. `}
                  {publication.odds !== undefined && `Cote publiée : ${publication.odds}.`}
                  {!publication.confidence && !publication.odds && "Aucune cote ni confiance n’a été publiée par cette source."}
                </p>
                {publication.analysis && <p>{publication.analysis}</p>}
                <a href={publication.sourceUrl} target="_blank" rel="noopener noreferrer">
                  Publication originale <ExternalLink size={14} />
                </a>
                <button className="details" onClick={() => onSelect(match)} style={{ marginTop: 14 }}>
                  Voir l’analyse complète du match
                </button>
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
};
