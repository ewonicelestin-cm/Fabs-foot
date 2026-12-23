import { SourceAuditRecord } from "./types";

export type RegisteredSource = {
  id: string;
  name: string;
  url: string;
  sourceUrl?: string;
  enabled: boolean;
};

export class SourceRegistry {
  private sources: Map<string, RegisteredSource> = new Map();

  constructor() {
    const n8nEndpoint = import.meta.env.VITE_EXPERT_PREDICTIONS_API_URL || "";
    this.register({
      id: "n8n-expert-predictions",
      name: "Publications vérifiées des experts via n8n",
      url: n8nEndpoint,
      sourceUrl: n8nEndpoint,
      enabled: Boolean(n8nEndpoint),
    });
  }

  public register(source: RegisteredSource): void {
    this.sources.set(source.id, source);
  }

  public getSources(): RegisteredSource[] {
    return Array.from(this.sources.values()).filter(s => s.enabled);
  }

  public getSource(id: string): RegisteredSource | undefined {
    return this.sources.get(id);
  }
}

export const sourceRegistry = new SourceRegistry();
