/** Estados de publicación (sección 21). Cada plataforma tiene su propio estado. */
export const PUBLICATION_STATUSES = [
  "draft",
  "processing",
  "pending_review",
  "approved",
  "scheduled",
  "publishing",
  "published",
  "failed",
  "cancelled",
  "manual_action_required",
] as const;
export type PublicationStatus = (typeof PUBLICATION_STATUSES)[number];

export const PUBLICATION_STATUS_LABELS: Record<PublicationStatus, string> = {
  draft: "Borrador",
  processing: "Procesando",
  pending_review: "Pendiente de revisión",
  approved: "Aprobada",
  scheduled: "Programada",
  publishing: "Publicando",
  published: "Publicada",
  failed: "Fallida",
  cancelled: "Cancelada",
  manual_action_required: "Requiere acción manual",
};

/** Transiciones permitidas. Los estados terminales no admiten salida. */
const TRANSITIONS: Record<PublicationStatus, readonly PublicationStatus[]> = {
  draft: ["processing", "pending_review", "cancelled"],
  processing: ["draft", "pending_review", "failed", "cancelled"],
  pending_review: ["draft", "approved", "cancelled"],
  approved: ["scheduled", "publishing", "draft", "cancelled"],
  scheduled: ["publishing", "approved", "cancelled", "manual_action_required"],
  publishing: ["published", "failed", "manual_action_required"],
  published: [],
  failed: ["scheduled", "publishing", "cancelled", "manual_action_required"],
  cancelled: [],
  manual_action_required: ["scheduled", "published", "cancelled"],
};

export function canTransition(from: PublicationStatus, to: PublicationStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export function assertTransition(from: PublicationStatus, to: PublicationStatus): void {
  if (!canTransition(from, to)) {
    throw new Error(`Transición no permitida: ${from} → ${to}`);
  }
}

export function isTerminal(status: PublicationStatus): boolean {
  return TRANSITIONS[status].length === 0;
}

/** Un destino ya publicado nunca se vuelve a publicar (evita duplicados). */
export function shouldAttemptPublish(status: PublicationStatus): boolean {
  return status === "scheduled" || status === "approved" || status === "failed";
}

/**
 * Espera progresiva para reintentos: base * 2^(intento-1), con tope, más un
 * jitter determinista opcional (0..1) para repartir reintentos.
 */
export function retryDelayMs(attempt: number, opts: { baseMs?: number; maxMs?: number; jitter?: number } = {}): number {
  const base = opts.baseMs ?? 60_000;
  const max = opts.maxMs ?? 60 * 60_000;
  const n = Math.max(1, Math.floor(attempt));
  const raw = Math.min(max, base * 2 ** (n - 1));
  const jitter = Math.min(1, Math.max(0, opts.jitter ?? 0));
  return Math.round(raw * (1 + jitter * 0.2));
}
