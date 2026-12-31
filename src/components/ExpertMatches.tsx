import React from "react";
import { ExternalLink, Globe2 } from "lucide-react";
import { ExpertDataSource, Match } from "../types";

interface ExpertMatchesProps {
  fixtures: Match[];
  sources: ExpertDataSource[];
  updatedAt: string | null;
}

function sourceStatusLabel(source: ExpertDataSource): string {
  if (source.status === "ok") return "Collecte active";
  if (source.status === "manual_only") return "Consultation manuelle";
  if (source.status === "no_public_match_data") return "Aucune donnée publique exploitable";
  return "Collecte indisponible";
}

function formatUpdatedAt(updatedAt: string | null): string {
  if (!updatedAt) return "Mise à jour indisponible";
  const timestamp = new Date(updatedAt);
  if (Number.isNaN(timestamp.getTime())) return "Date de mise à jour invalide";
  return `Actualisé le ${timestamp.toLocaleString("fr-FR")}`;
}

export const ExpertMatches: React.FC<ExpertMatchesProps> = ({
  fixtures,
  sources,
  updatedAt,
}) => {
  const orderedFixtures = [...fixtures].sort((left, right) =>
    `${left.dateEvent ?? "9999-99-99"} ${left.strTime ?? ""}`.localeCompare(
      `${right.dateEvent ?? "9999-99-99"} ${right.strTime ?? ""}`,
    ),
  );
  const competitionCount = new Set(
    orderedFixtures
      .map((fixture) => fixture.strLeague || fixture.strCompetition)
      .filter((competition): competition is string => Boolean(competition)),
  ).size;

  return (
    <div className="rubric-view">
    <div className="rubric-view-header">
      <h2><Globe2 size={24} /> Matchs publiés par les sites experts</h2>
      <p>
        Cette rubrique reprend uniquement les rencontres détectées dans les publications des sources
        de pronostics configurées. Aucun match du calendrier officiel ni pronostic IA n’est ajouté ici.
      </p>
    </div>

    <div className="expert-feed-summary" role="status">
      <strong>{fixtures.length} rencontre{fixtures.length === 1 ? "" : "s"} publiée{fixtures.length === 1 ? "" : "s"}</strong>
      <span>{competitionCount} compétition{competitionCount === 1 ? "" : "s"} représentée{competitionCount === 1 ? "" : "s"}</span>
      <span>{formatUpdatedAt(updatedAt)} · fenêtre des cinq prochains jours</span>
    </div>

    <section className="expert-source-list" aria-label="Sources de pronostics configurées">
      {sources.map((source) => (
        <article className="expert-source-status-card" key={source.id}>
          <div>
            <strong>{source.label}</strong>
            <span>{sourceStatusLabel(source)}</span>
          </div>
          <p>
            {source.matchCount} match{source.matchCount === 1 ? "" : "s"} recensé{source.matchCount === 1 ? "" : "s"} à la collecte ·{" "}
            {source.predictionCount} pronostic{source.predictionCount === 1 ? "" : "s"} 1N2 vérifié{source.predictionCount === 1 ? "" : "s"}
          </p>
          {source.detail && <small>{source.detail}</small>}
          <a href={source.url} target="_blank" rel="noopener noreferrer">
            Ouvrir le site <ExternalLink size={14} aria-hidden="true" />
          </a>
        </article>
      ))}
    </section>

    {fixtures.length === 0 ? (
      <div className="message" role="status">
        Aucun match publié par les sources expertes n’est disponible dans la fenêtre actuelle.
        Consultez les statuts des sources ci-dessus pour connaître la couverture.
      </div>
    ) : (
      <section className="prediction-grid expert-fixture-grid" aria-label="Matchs publiés par les experts">
        {orderedFixtures.map((fixture) => {
          const predictions = fixture.expertPredictions ?? [];
          return (
            <article className="expert-fixture-card" key={fixture.idEvent}>
              <div className="expert-fixture-meta">
                <span>{fixture.dateEvent || "Date à confirmer"}</span>
                <span>{fixture.strTime || "Horaire à confirmer"}</span>
              </div>
              <p className="expert-fixture-competition">
                {fixture.strLeague || fixture.strCompetition || "Compétition non précisée"}
              </p>
              <h3>{fixture.strHomeTeam} <span>vs</span> {fixture.strAwayTeam}</h3>
              <p className="expert-fixture-publisher">
                Publié par {fixture.sourceLabel || predictions.map((pick) => pick.sourceName).join(", ") || "une source experte"}
              </p>

              {predictions.length > 0 ? (
                <div className="expert-fixture-picks">
                  {predictions.map((pick) => (
                    <div className="expert-fixture-pick" key={pick.sourceId}>
                      <span>{pick.sourceName}</span>
                      <strong>{pick.selection}</strong>
                      <a href={pick.sourceUrl} target="_blank" rel="noopener noreferrer">
                        Voir le pronostic <ExternalLink size={13} aria-hidden="true" />
                      </a>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="expert-fixture-no-pick">
                  Rencontre publiée, mais aucun choix 1N2 n’a été vérifié sur la page source.
                </p>
              )}

              {fixture.sourceUrl && (
                <a className="expert-fixture-source-link" href={fixture.sourceUrl} target="_blank" rel="noopener noreferrer">
                  Consulter la publication d’origine <ExternalLink size={14} aria-hidden="true" />
                </a>
              )}
            </article>
          );
        })}
      </section>
    )}
    </div>
  );
};
