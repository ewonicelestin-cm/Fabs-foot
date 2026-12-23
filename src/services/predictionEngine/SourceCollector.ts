import { sourceRegistry } from "./SourceRegistry";
import { SourceAudit } from "./SourceAudit";
import { NormalizedPrediction } from "./types";
import { fetchExpertPredictions } from "../expertPredictions";

export class SourceCollector {
  public static async collectAll(): Promise<NormalizedPrediction[]> {
    const source = sourceRegistry.getSource("n8n-expert-predictions");
    if (!source?.enabled) {
      if (source) {
        SourceAudit.record({
          sourceId: source.id,
          sourceName: source.name,
          url: source.url,
          status: "unavailable",
          responseTimeMs: 0,
          predictionsCount: 0,
          errorDetail: "VITE_EXPERT_PREDICTIONS_API_URL n'est pas configurée.",
          lastCheckedAt: new Date().toISOString(),
        });
      }
      return [];
    }

    const startTime = performance.now();
    try {
      const publications = await fetchExpertPredictions();
      const predictions: NormalizedPrediction[] = publications.map((item) => ({
        id: item.id,
        matchKey: `${item.homeTeam.toLowerCase()}--${item.awayTeam.toLowerCase()}`,
        homeTeam: item.homeTeam,
        awayTeam: item.awayTeam,
        market: item.market,
        choice: item.choice,
        sourceName: item.sourceName,
        sourceUrl: item.sourceUrl,
        publishedAt: item.publishedAt,
        collectedAt: new Date().toISOString(),
        confidence: item.confidence,
        odds: item.odds,
      }));

      SourceAudit.record({
        sourceId: source.id,
        sourceName: source.name,
        url: source.url,
        status: "ok",
        responseTimeMs: Math.round(performance.now() - startTime),
        predictionsCount: predictions.length,
        lastCheckedAt: new Date().toISOString(),
      });
      return predictions;
    } catch (err) {
      SourceAudit.record({
        sourceId: source.id,
        sourceName: source.name,
        url: source.url,
        status: "unavailable",
        responseTimeMs: Math.round(performance.now() - startTime),
        predictionsCount: 0,
        errorDetail: err instanceof Error ? err.message : String(err),
        lastCheckedAt: new Date().toISOString(),
      });
      throw err;
    }
  }
}
