import type { AutonomyLevel, Audience, BrandStatus, Language, Role } from "@media-os/core";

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
