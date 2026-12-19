import type { AutonomyLevel, Audience, BrandStatus, Language, MediaJobKind, MediaKind, MediaStatus, Role } from "@media-os/core";

/** Tipos de filas usadas por la interfaz (subconjunto del esquema SQL). */
export interface Organization {
  id: string;
  name: string;
  slug: string;
  timezone: string;
  default_locale: string;
  autonomy_level: AutonomyLevel;
  automations_paused: boolean;
  automations_paused_at: string | null;
  plan: string;
}

export interface Brand {
  id: string;
  organization_id: string;
  slug: string;
  name: string;
  category: string | null;
  description: string | null;
  status: BrandStatus;
  audience: Audience;
  languages: Language[];
  primary_color: string | null;
  secondary_color: string | null;
  accent_color: string | null;
  position: number;
  created_at: string;
  updated_at: string;
}

export interface BrandProfile {
  brand_id: string;
  organization_id: string;
  tone_of_voice: string | null;
  target_audience: string | null;
  editorial_style: string | null;
  visual_identity: string | null;
  topics: string[];
  keywords: string[];
  restrictions: string[];
  default_ctas: string[];
  default_hashtags: string[];
}

export interface DashboardMetrics {
  active_brands: number;
  pending_setup_brands: number;
  connected_accounts: number;
  videos_available: number;
  scheduled: number;
  published: number;
  failed: number;
  pending_review: number;
  generated_at: string;
}

export interface AuditLogEntry {
  id: number;
  actor_id: string | null;
  action: "insert" | "update" | "delete";
  entity_type: string;
  entity_id: string | null;
  changes: Record<string, unknown>;
  created_at: string;
}

export interface SessionContext {
  userId: string;
  email: string;
  fullName: string | null;
  role: Role;
  organization: Organization;
}

export interface MediaAsset {
  id: string;
  organization_id: string;
  brand_id: string;
  kind: MediaKind;
  status: MediaStatus;
  storage_bucket: string;
  storage_path: string;
  original_filename: string;
  mime_type: string;
  size_bytes: number;
  checksum_sha256: string | null;
  duration_seconds: number | null;
  width: number | null;
  height: number | null;
  title: string | null;
  description: string | null;
  tags: string[];
  metadata: {
    probe?: { format?: string; video_codec?: string | null; audio_codec?: string | null; fps?: number | null; has_audio?: boolean };
    duplicate_of?: string[];
  };
  poster_path: string | null;
  source_asset_id: string | null;
  error: string | null;
  uploaded_by: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface MediaVariant {
  id: string;
  asset_id: string;
  preset: string;
  aspect_ratio: string;
  status: "queued" | "processing" | "ready" | "failed";
  storage_path: string | null;
  mime_type: string | null;
  size_bytes: number | null;
  width: number | null;
  height: number | null;
  duration_seconds: number | null;
  error: string | null;
  updated_at: string;
}

export interface MediaJobRow {
  id: string;
  kind: MediaJobKind;
  params: Record<string, unknown>;
  status: "queued" | "running" | "succeeded" | "failed" | "cancelled";
  attempt: number;
  max_attempts: number;
  progress: number | null;
  result: Record<string, unknown> | null;
  error: string | null;
  run_at: string;
  created_at: string;
  finished_at: string | null;
}

export interface StorageUsage {
  quota_bytes: number;
  assets_bytes: number;
  variants_bytes: number;
  by_kind: Partial<Record<MediaKind, number>>;
  count: number;
}
