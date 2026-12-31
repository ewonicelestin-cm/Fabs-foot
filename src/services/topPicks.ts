import { AnalyzedMatch } from "../types";

type Outcome = "Domicile" | "Nul" | "Extérieur";

export type TopPick = {
  item: AnalyzedMatch;
  selection: Exclude<Outcome, "Nul">;
  aiProbability: number;
  aiAgrees: boolean;
  expertSources: { name: string; url: string }[];
  score: number;
};

function isOutcome(value: string): value is Outcome {
  return value === "Domicile" || value === "Nul" || value === "Extérieur";
}

function probabilityFor(item: AnalyzedMatch, outcome: Outcome): number {
  if (outcome === "Domicile") return item.prediction.probabilities.home;
  if (outcome === "Extérieur") return item.prediction.probabilities.away;
  return item.prediction.probabilities.draw;
}

export function getTopFourPicks(matches: AnalyzedMatch[]): TopPick[] {
  return matches
    .flatMap((item): TopPick[] => {
      const aiOutcome = isOutcome(item.prediction.winner)
        ? item.prediction.winner
        : null;
      const uniqueExpertPicks = Array.from(
        new Map(
          (item.match.expertPredictions ?? []).map((pick) => [pick.sourceId, pick]),
        ).values(),
      );

      if (!uniqueExpertPicks.length && (
        item.prediction.dataBasis !== "verified" ||
        item.prediction.confidence < 50
      )) {
        return [];
      }

      const votes = new Map<Outcome, number>();
      for (const pick of uniqueExpertPicks) {
        votes.set(pick.selection, (votes.get(pick.selection) ?? 0) + 1);
      }
      const expertOutcome = [...votes.entries()]
        .sort(([outcomeA, votesA], [outcomeB, votesB]) =>
          votesB - votesA ||
          Number(outcomeB === aiOutcome) - Number(outcomeA === aiOutcome) ||
          probabilityFor(item, outcomeB) - probabilityFor(item, outcomeA),
        )[0]?.[0];
      const selection = expertOutcome ?? aiOutcome;

      if (!selection || selection === "Nul") return [];

      const aiAgrees = selection === aiOutcome;
      const probability = probabilityFor(item, selection);
      const expertSources = uniqueExpertPicks
        .filter((pick) => pick.selection === selection)
        .map((pick) => ({ name: pick.sourceName, url: pick.sourceUrl }));
      const dataQualityBonus =
        item.prediction.dataBasis === "verified"
          ? 18
          : item.prediction.dataBasis === "partial"
            ? 7
            : 0;
      const score =
        probability * 0.45 +
        dataQualityBonus +
        Math.min(expertSources.length, 3) * 14 +
        (expertSources.length > 0 && aiAgrees ? 18 : 0) +
        (probability >= 60 ? 8 : 0);

      return [{
        item,
        selection,
        aiProbability: probability,
        aiAgrees,
        expertSources,
        score,
      }];
    })
    .sort((a, b) =>
      b.score - a.score ||
      b.aiProbability - a.aiProbability ||
      (a.item.match.dateEvent ?? "").localeCompare(b.item.match.dateEvent ?? ""),
    )
    .slice(0, 4);
}
