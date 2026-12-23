import { NormalizedPrediction } from "./types";

const CACHE_KEY = "fabs_foot_prediction_cache_v1";
const CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes

type CachePayload = {
  timestamp: number;
  predictions: NormalizedPrediction[];
};

export class PredictionCache {
  public static save(predictions: NormalizedPrediction[]): void {
    try {
      const payload: CachePayload = {
        timestamp: Date.now(),
        predictions: predictions.slice(0, 100), // Max 100 entries
      };
      localStorage.setItem(CACHE_KEY, JSON.stringify(payload));
    } catch (err) {
      console.warn("[PredictionCache] Save error:", err);
    }
  }

  public static load(): NormalizedPrediction[] | null {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;

      const payload: CachePayload = JSON.parse(raw);
      if (Date.now() - payload.timestamp > CACHE_TTL_MS) {
        // Stale cache
        return null;
      }

      return payload.predictions;
    } catch (err) {
      console.warn("[PredictionCache] Load error:", err);
      return null;
    }
  }

  public static clear(): void {
    try {
      localStorage.removeItem(CACHE_KEY);
    } catch (err) {
      console.warn("[PredictionCache] Clear error:", err);
    }
  }
}
