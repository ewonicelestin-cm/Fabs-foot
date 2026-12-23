import { NormalizedPrediction } from "./types";

export type ConsensusResult = {
  matchKey: string;
  participatingSourcesCount: number;
  matchingPredictionsCount: number;
  consensusPercentage: number;
  divergences: string[];
  majorityChoice: string;
  market: string;
  confidenceScore: number;
  hasSufficientData: boolean;
  traceability: {
    sourceName: string;
    sourceUrl: string;
    choice: string;
    publishedAt: string;
    collectedAt: string;
  }[];
};

export class PredictionConsensus {
  public static evaluateConsensus(predictions: NormalizedPrediction[]): ConsensusResult[] {
    const matchGroups = new Map<string, NormalizedPrediction[]>();
    for (const p of predictions) {
      const groupKey = `${p.matchKey}::${p.market.trim().toLowerCase()}`;
      const list = matchGroups.get(groupKey) || [];
      list.push(p);
      matchGroups.set(groupKey, list);
    }

    const results: ConsensusResult[] = [];

    for (const [, rawPredictions] of matchGroups.entries()) {
      const bySource = new Map<string, NormalizedPrediction>();
      for (const prediction of rawPredictions) {
        bySource.set(prediction.sourceName, prediction);
      }
      const preds = Array.from(bySource.values());
      const sourcesCount = preds.length;
      const hasSufficientData = sourcesCount >= 2;

      if (!hasSufficientData) continue;

      const choiceCounts = new Map<string, number>();
      for (const p of preds) {
        const key = normalizeChoice(p.choice, p.homeTeam, p.awayTeam);
        choiceCounts.set(key, (choiceCounts.get(key) || 0) + 1);
      }

      let majorityChoice = preds[0].choice;
      let maxCount = 0;
      for (const [choice, count] of choiceCounts.entries()) {
        if (count > maxCount) {
          maxCount = count;
          majorityChoice = choice;
        }
      }

      const consensusPercentage = Math.round((maxCount / sourcesCount) * 100);
      const divergences: string[] = [];
      for (const [choice, count] of choiceCounts.entries()) {
        if (choice !== majorityChoice) {
          divergences.push(`${choice} (${count} source${count > 1 ? "s" : ""})`);
        }
      }

      const traceability = preds.map(p => ({
        sourceName: p.sourceName,
        sourceUrl: p.sourceUrl,
        choice: p.choice,
        publishedAt: p.publishedAt,
        collectedAt: p.collectedAt,
      }));

      const confidenceScore = consensusPercentage;

      results.push({
        matchKey: preds[0].matchKey,
        participatingSourcesCount: sourcesCount,
        matchingPredictionsCount: maxCount,
        consensusPercentage,
        divergences,
        majorityChoice,
        market: preds[0].market || "1N2",
        confidenceScore,
        hasSufficientData,
        traceability,
      });
    }

    function normalizeChoice(choice: string, homeTeam: string, awayTeam: string): string {
      const normalize = (value: string) =>
        value.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
      const value = normalize(choice);
      const home = normalize(homeTeam);
      const away = normalize(awayTeam);
      if (["1", "domicile", "home", "victoire domicile"].includes(value) || value === home) return "Domicile";
      if (["x", "nul", "draw", "match nul"].includes(value)) return "Nul";
      if (["2", "exterieur", "away", "victoire exterieur"].includes(value) || value === away) return "Extérieur";
      return choice.trim();
    }

    return results;
  }
}
