import { AnalyzedMatch, Prediction } from "../../types";

const OUTCOMES = ["Domicile", "Nul", "Extérieur"] as const;

/**
 * DIVERSIFICATION DES PRONOSTICS
 * Garantit que deux matchs ne publient pas le même pronostic principal (1N2).
 * Le choix naturel est conservé uniquement en cas de « particularité » :
 * conviction forte (confiance élevée / premium) ou absence d'alternative crédible.
 */

function probabilityOf(prediction: Prediction, outcome: string): number {
  if (outcome === "Domicile") return prediction.probabilities.home;
  if (outcome === "Nul") return prediction.probabilities.draw;
  return prediction.probabilities.away;
}

function rankedOutcomes(prediction: Prediction): { outcome: string; prob: number }[] {
  return OUTCOMES
    .map((outcome) => ({ outcome: outcome as string, prob: probabilityOf(prediction, outcome) }))
    .sort((a, b) => b.prob - a.prob);
}

function recommendationFor(confidence: number): string {
  if (confidence >= 65) return "Pronostic haute probabilité";
  if (confidence >= 55) return "Pronostic favorable";
  if (confidence >= 45) return "Pronostic modéré";
  return "Analyse complexe";
}

function applyOutcome(prediction: Prediction, outcome: string): void {
  const prob = probabilityOf(prediction, outcome);
  prediction.winner = outcome;
  prediction.confidence = prob;
  if (prob > 0) prediction.theoreticalOdds = Number((1 / (prob / 100)).toFixed(2));
  prediction.doubleChance = outcome === "Domicile" ? "1X" : outcome === "Extérieur" ? "X2" : "1X/X2";
  prediction.recommendation = recommendationFor(prob);
}

export function diversifyPredictions(items: AnalyzedMatch[]): void {
  const usage = new Map<string, number>();
  const ordered = [...items].sort(
    (a, b) => b.prediction.valueScore - a.prediction.valueScore
  );

  for (const item of ordered) {
    const prediction = item.prediction;
    const natural = prediction.winner;
    const naturalProb = probabilityOf(prediction, natural);
    const usageCount = usage.get(natural) ?? 0;

    if (usageCount === 0) {
      usage.set(natural, 1);
      continue;
    }

    const strongConviction = prediction.confidence >= 70 || prediction.isPremium;
    const alternative = rankedOutcomes(prediction).find((entry) => entry.outcome !== natural);
    const credible = Boolean(
      alternative &&
        alternative.prob >= 38 &&
        naturalProb - alternative.prob <= 12 &&
        (usage.get(alternative.outcome) ?? 0) === 0
    );

    if (!strongConviction && credible && alternative) {
      applyOutcome(prediction, alternative.outcome);
      prediction.diversification = {
        originalWinner: natural,
        adjusted: true,
        reason: `Choix « ${natural} » déjà attribué ; bascule vers « ${alternative.outcome} » (${alternative.prob}%) pour diversifier les pronostics.`,
      };
      if (item.analysis) item.analysis.particularity = undefined;
      usage.set(alternative.outcome, (usage.get(alternative.outcome) ?? 0) + 1);
      continue;
    }

    const reason = strongConviction
      ? `Choix « ${natural} » conservé : conviction élevée (${prediction.confidence}%) justifiant la convergence.`
      : `Choix « ${natural} » conservé : aucune alternative crédible pour ce match.`;
    prediction.diversification = { originalWinner: natural, adjusted: false, reason };
    if (item.analysis) item.analysis.particularity = reason;
    usage.set(natural, usageCount + 1);
  }
}
