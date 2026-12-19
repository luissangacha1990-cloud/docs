import type { z } from "zod";

/** Estado devuelto por las Server Actions a los formularios. */
export interface FormState {
  ok: boolean;
  message?: string;
  fieldErrors?: Record<string, string[] | undefined>;
}

export const initialFormState: FormState = { ok: false };

export function zodFieldErrors(error: z.ZodError): FormState["fieldErrors"] {
  const out: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "_");
    (out[key] ??= []).push(issue.message);
  }
  return out;
}

/** Traduce errores de PostgreSQL/PostgREST a mensajes comprensibles. */
export function friendlyDbError(error: { code?: string; message: string }): string {
  switch (error.code) {
    case "23505":
      return error.message.includes("slug") ? "Ese identificador ya está en uso." : "Ya existe un registro igual.";
    case "42501":
      return error.message.includes("row-level security")
        ? "Tu rol no tiene permiso para realizar esta acción."
        : error.message;
    case "23514":
    case "22023":
      return error.message;
    default:
      return "No se pudo guardar. Inténtalo de nuevo.";
  }
}
