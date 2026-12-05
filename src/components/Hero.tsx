import React from "react";
import { AnalyzedMatch } from "../types";
import { getCurrentGmtPlusOneDateKey } from "../services/api";
import { TrendingUp, Trophy } from "lucide-react";

interface HeroProps {
  matches: AnalyzedMatch[];
  averagePotential: number;
  featuredMatch: AnalyzedMatch | undefined;
}

export const Hero: React.FC<HeroProps> = ({
  matches,
  averagePotential,
  featuredMatch,
}) => {
  const [year, month, day] = getCurrentGmtPlusOneDateKey().split("-").map(Number);
  const todayDate = new Date(Date.UTC(year, month - 1, day, 12)).toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

  return (
    <section className="hero">
      <div className="hero-glow" />

      <div className="hero-content">
        <div>
          <span className="badge">🤖 ANALYSE IA · {todayDate}</span>

          <h2>
            FAB-FOOT,
            <br />
            l'analyse intelligente.
          </h2>

          <p>
            Forme récente, buts marqués, buts encaissés et avantage domicile.
          </p>
        </div>

        <div className="hero-metrics">
          <div className="metric-pill">
            <Trophy size={16} />
            <span>Matchs à venir · 5 jours</span>
            <strong>{matches.length}</strong>
          </div>

          {matches.length > 0 && (
            <div className="metric-pill primary">
              <TrendingUp size={16} />
              <span>Potentiel moyen</span>
              <strong>{averagePotential}</strong>
            </div>
          )}

          {featuredMatch && (
            <div className="metric-pill">
              <span>Match phare</span>
              <strong>
                {featuredMatch.match.strHomeTeam
                  .split(" ")
                  .slice(0, 2)
                  .join(" ")}
                <small> vs </small>
                {featuredMatch.match.strAwayTeam
                  .split(" ")
                  .slice(0, 2)
                  .join(" ")}
              </strong>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
