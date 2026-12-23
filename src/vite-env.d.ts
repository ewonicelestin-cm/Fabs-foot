/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly BASE_URL: string;
  readonly VITE_N8N_API_URL?: string;
  readonly VITE_MATCH_SNAPSHOT_URL?: string;
  readonly VITE_EXPERT_PREDICTIONS_API_URL?: string;
  readonly VITE_EXPERT_SITES?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
