import React from "react";
import { AnalyzedMatch } from "../types";
import { ShieldCheck, Zap, Info } from "lucide-react";

interface SafePronoCardProps {
  matches: AnalyzedMatch[];
  onSelect: (item: AnalyzedMatch) => void;
}

export const SafePronoCard: React.FC<SafePronoCardProps> = ({ matches, onSelect }) => {
  // Sort matches by highest certitude (valueScore + confidence) and select top 4
  const safePicks = [...matches]
    .sort((a, b) => (b.prediction.valueScore + b.prediction.confidence) - (a.prediction.valueScore + a.prediction.confidence))
    .slice(0, 4);

  if (safePicks.length === 0) return null;

  // Calculate average certitude score across the 4 safe picks
  const averageCertitude = Math.round(
    safePicks.reduce((acc, m) => acc + Math.max(m.prediction.confidence, m.prediction.valueScore), 0) / safePicks.length
  );

  // Calculate theoretical combined odds
  const combinedOdds = safePicks.reduce((acc, m) => {
    const singleProb = Math.max(0.60, (m.prediction.confidence || 70) / 100);
    return acc * (1 / singleProb);
  }, 1).toFixed(2);

  return (
    <section className="safe-prono-card-container" style={{ margin: "25px 0" }}>
      <div
        className="safe-prono-card"
        style={{
          background: "linear-gradient(135deg, rgba(16, 185, 129, 0.12) 0%, rgba(6, 78, 59, 0.35) 100%)",
          border: "2px solid #10b981",
          borderRadius: "18px",
          padding: "24px",
          boxShadow: "0 10px 30px rgba(16, 185, 129, 0.15)",
          position: "relative",
          overflow: "hidden"
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "15px",
            marginBottom: "20px",
            borderBottom: "1px solid rgba(16, 185, 129, 0.25)",
            paddingBottom: "15px"
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <div
              style={{
                background: "#10b981",
                color: "#000",
                padding: "10px",
                borderRadius: "12px",
                display: "flex",
                alignItems: "center",
                justifyContent: "center"
              }}
            >
              <ShieldCheck size={28} />
            </div>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <h3 style={{ fontSize: "20px", fontWeight: "800", color: "#ecfdf5", margin: 0 }}>
                  🛡️ LE PRONO SÛR (4 MATCHS MAX)
                </h3>
                <span
                  style={{
                    background: "#059669",
                    color: "#fff",
                    fontSize: "11px",
                    fontWeight: "bold",
                    padding: "3px 8px",
                    borderRadius: "20px",
                    textTransform: "uppercase"
                  }}
                >
                  Certitude Élevée
                </span>
              </div>
              <p style={{ margin: "4px 0 0 0", color: "#a7f3d0", fontSize: "13px" }}>
                Sélection des 4 matchs à plus haute certitude statistique calculée par Fab's Foot.
              </p>
            </div>
          </div>

          <div style={{ display: "flex", gap: "15px", alignItems: "center" }}>
            <div
              style={{
                background: "rgba(0, 0, 0, 0.4)",
                padding: "10px 16px",
                borderRadius: "12px",
                border: "1px solid rgba(16, 185, 129, 0.3)",
                textAlign: "center"
              }}
            >
              <span style={{ display: "block", fontSize: "11px", color: "#6ee7b7", textTransform: "uppercase", fontWeight: "600" }}>
                COTE THÉORIQUE IA
              </span>
              <strong style={{ fontSize: "20px", color: "#34d399" }}>@{combinedOdds}</strong>
            </div>

            <div
              style={{
                background: "rgba(0, 0, 0, 0.4)",
                padding: "10px 16px",
                borderRadius: "12px",
                border: "1px solid rgba(16, 185, 129, 0.3)",
                textAlign: "center"
              }}
            >
              <span style={{ display: "block", fontSize: "11px", color: "#6ee7b7", textTransform: "uppercase", fontWeight: "600" }}>
                INDICE CERTITUDE
              </span>
              <strong style={{ fontSize: "20px", color: "#10b981" }}>{averageCertitude}%</strong>
            </div>
          </div>
        </div>

        {/* List of the 4 Safe Picks */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))", gap: "15px" }}>
          {safePicks.map((pick, idx) => (
            <div
              key={pick.match.idEvent}
              onClick={() => onSelect(pick)}
              style={{
                background: "rgba(6, 78, 59, 0.45)",
                border: "1px solid rgba(16, 185, 129, 0.35)",
                borderRadius: "14px",
                padding: "16px",
                cursor: "pointer",
                transition: "transform 0.2s, border-color 0.2s",
                position: "relative"
              }}
              className="safe-pick-item"
            >
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "12px", color: "#a7f3d0", marginBottom: "8px" }}>
                <span style={{ fontWeight: "700", color: "#34d399" }}>SÉCURITÉ #{idx + 1}</span>
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "160px" }}>
                  {pick.match.strLeague || pick.competition.label}
                </span>
              </div>

              <div style={{ fontWeight: "700", color: "#fff", fontSize: "14px", marginBottom: "10px" }}>
                {pick.match.strHomeTeam} <span style={{ color: "#6ee7b7" }}>vs</span> {pick.match.strAwayTeam}
              </div>

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: "rgba(0,0,0,0.35)", padding: "8px 12px", borderRadius: "8px" }}>
                <div>
                  <small style={{ display: "block", fontSize: "10px", color: "#9ca3af" }}>CHOIX IA</small>
                  <strong style={{ color: "#34d399", fontSize: "13px" }}>
                    {pick.prediction.doubleChance ? `Double Chance ${pick.prediction.doubleChance}` : pick.prediction.winner}
                  </strong>
                </div>

                <div style={{ textAlign: "right" }}>
                  <small style={{ display: "block", fontSize: "10px", color: "#9ca3af" }}>CERTITUDE</small>
                  <strong style={{ color: "#10b981", fontSize: "14px" }}>
                    {Math.max(pick.prediction.confidence, pick.prediction.valueScore)}%
                  </strong>
                </div>
              </div>

              <div style={{ marginTop: "10px", display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "11px", color: "#a7f3d0" }}>
                <span>Score probable: <strong>{pick.prediction.score}</strong></span>
                <span style={{ display: "flex", alignItems: "center", gap: "4px", color: "#34d399" }}>
                  <Info size={12} /> Détails
                </span>
              </div>
            </div>
          ))}
        </div>

        <div style={{ marginTop: "20px", paddingTop: "15px", borderTop: "1px solid rgba(16, 185, 129, 0.2)", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
          <span style={{ fontSize: "12px", color: "#a7f3d0", display: "flex", alignItems: "center", gap: "6px" }}>
            <Zap size={14} color="#f59e0b" /> Sécurisation maximale : sélection des opportunités à risque minimal.
          </span>
          <span style={{ fontSize: "12px", fontWeight: "700", color: "#10b981" }}>
            Calcul Fab's Foot à partir des statistiques officielles
          </span>
        </div>
      </div>
    </section>
  );
};
