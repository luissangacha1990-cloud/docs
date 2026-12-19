import type { AuditLogEntry } from "@/lib/types";

const ENTITY: Record<string, string> = {
  organizations: "la organización",
  memberships: "un miembro",
  brands: "la marca",
  brand_profiles: "el perfil editorial",
  social_accounts: "una cuenta social",
  media_assets: "un archivo multimedia",
  publications: "una publicación",
  publication_targets: "un destino de publicación",
  revenue_records: "un ingreso",
  expense_records: "un gasto",
};

const VERB: Record<AuditLogEntry["action"], string> = {
  insert: "Se creó",
  update: "Se actualizó",
  delete: "Se eliminó",
};

/** Convierte una entrada de auditoría en una frase legible. */
export function describeActivity(entry: AuditLogEntry): { text: string; dot: string } {
  const entity = ENTITY[entry.entity_type] ?? entry.entity_type;
  const c = entry.changes ?? {};
  const name = typeof c.name === "string" ? ` «${c.name}»` : typeof c.title === "string" ? ` «${c.title}»` : "";

  if (entry.entity_type === "organizations" && entry.action === "update" && "automations_paused" in c) {
    const change = c.automations_paused as { new?: boolean };
    return change?.new
      ? { text: "Se activó el interruptor de emergencia", dot: "bg-danger" }
      : { text: "Se reanudaron las automatizaciones", dot: "bg-success" };
  }
  if (entry.entity_type === "publication_targets" && entry.action === "update" && "status" in c) {
    const s = (c.status as { new?: string })?.new;
    if (s === "failed") return { text: "Una publicación falló", dot: "bg-danger" };
    if (s === "published") return { text: "Una publicación se completó", dot: "bg-success" };
    if (s === "scheduled") return { text: "Se programó una publicación", dot: "bg-primary" };
  }
  const fields = entry.action === "update" ? Object.keys(c) : [];
  const detail = fields.length ? ` (${fields.slice(0, 3).join(", ")}${fields.length > 3 ? "…" : ""})` : "";
  return {
    text: `${VERB[entry.action]} ${entity}${name}${detail}`,
    dot: entry.action === "delete" ? "bg-warning" : entry.action === "insert" ? "bg-success" : "bg-primary",
  };
}
