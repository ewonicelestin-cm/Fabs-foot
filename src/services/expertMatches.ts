import type { ExpertPredictionData } from "../types";

const EMPTY: ExpertPredictionData = {
  windowDays: 0,
  updatedAt: null,
  sources: [],
  fixtures: [],
};

export async function getExpertPredictionData(): Promise<ExpertPredictionData> {
  try {
    const res = await fetch("/data/expert-predictions.json", { cache: "no-cache" });
    if (!res.ok) return EMPTY;
    const data = (await res.json()) as ExpertPredictionData;
    if (!Array.isArray(data.fixtures) || !Array.isArray(data.sources)) return EMPTY;
    return data;
  } catch {
    return EMPTY;
  }
}
