export type RawPredictionSourceItem = {
  id: string;
  sourceName: string;
  sourceUrl: string;
  matchTitle: string;
  homeTeam: string;
  awayTeam: string;
  market: string;
  choice: string;
  publishedAt: string;
  confidence?: number;
  odds?: number;
};

export type NormalizedPrediction = {
  id: string;
  matchKey: string;
  homeTeam: string;
  awayTeam: string;
  market: string;
  choice: string;
  sourceName: string;
  sourceUrl: string;
  publishedAt: string;
  collectedAt: string;
  confidence?: number;
  odds?: number;
};

export type SourceAuditRecord = {
  sourceId: string;
  sourceName: string;
  url: string;
  status: "ok" | "error" | "unavailable";
  responseTimeMs: number;
  predictionsCount: number;
  errorDetail?: string;
  lastCheckedAt: string;
};
