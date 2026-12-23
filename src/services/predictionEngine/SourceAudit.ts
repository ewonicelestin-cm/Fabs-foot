import { SourceAuditRecord } from "./types";

const AUDIT_KEY = "fabs_foot_source_audit_v1";

export class SourceAudit {
  public static record(record: SourceAuditRecord): void {
    try {
      const existing = SourceAudit.getAll();
      const filtered = existing.filter(r => r.sourceId !== record.sourceId);
      filtered.unshift(record);
      localStorage.setItem(AUDIT_KEY, JSON.stringify(filtered.slice(0, 20)));
    } catch (err) {
      console.warn("[SourceAudit] Record error:", err);
    }
  }

  public static getAll(): SourceAuditRecord[] {
    try {
      const raw = localStorage.getItem(AUDIT_KEY);
      if (!raw) return [];
      return JSON.parse(raw);
    } catch {
      return [];
    }
  }
}
