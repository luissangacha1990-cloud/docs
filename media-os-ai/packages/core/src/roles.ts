/** Roles de la organización (sección 20 de la especificación). */
export const ROLES = ["owner", "administrator", "editor", "approver", "analyst"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  owner: "Propietario",
  administrator: "Administrador",
  editor: "Editor",
  approver: "Aprobador",
  analyst: "Analista",
};

/**
 * Acciones de la aplicación. La matriz replica las políticas RLS de la base de
 * datos: la interfaz la usa para mostrar u ocultar controles, pero la
 * autorización real siempre la aplica PostgreSQL.
 */
export type Action =
  | "organization.update"
  | "members.manage"
  | "brands.create"
  | "brands.update"
  | "brands.delete"
  | "media.upload"
  | "publications.edit"
  | "publications.approve"
  | "social.manage"
  | "finance.view"
  | "finance.edit"
  | "audit.view"
  | "analytics.view"
  | "ai.generate";

const MATRIX: Record<Action, readonly Role[]> = {
  "organization.update": ["owner", "administrator"],
  "members.manage": ["owner"],
  "brands.create": ["owner", "administrator"],
  "brands.update": ["owner", "administrator"],
  "brands.delete": ["owner"],
  "media.upload": ["owner", "administrator", "editor"],
  "publications.edit": ["owner", "administrator", "editor"],
  "publications.approve": ["owner", "administrator", "approver"],
  "social.manage": ["owner", "administrator"],
  "finance.view": ["owner", "administrator", "analyst"],
  "finance.edit": ["owner", "administrator"],
  "audit.view": ["owner", "administrator"],
  "analytics.view": ["owner", "administrator", "editor", "approver", "analyst"],
  "ai.generate": ["owner", "administrator", "editor"],
};

export function can(role: Role | null | undefined, action: Action): boolean {
  if (!role) return false;
  return MATRIX[action].includes(role);
}

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}
