import { z } from "zod";

export const DEFAULT_TIMEZONE = "America/Guayaquil";

export const AUTONOMY_LEVELS = ["manual", "assisted", "automated"] as const;
export type AutonomyLevel = (typeof AUTONOMY_LEVELS)[number];
export const AUTONOMY_LABELS: Record<AutonomyLevel, { title: string; description: string }> = {
  manual: { title: "Nivel 1 · Manual", description: "Tú controlas cada paso. La IA no prepara nada por su cuenta." },
  assisted: { title: "Nivel 2 · Asistido", description: "La IA prepara el contenido y tú lo apruebas antes de publicar." },
  automated: {
    title: "Nivel 3 · Automatizado",
    description: "El sistema ejecuta publicaciones previamente autorizadas sin intervención.",
  },
};

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export const timezoneSchema = z
  .string()
  .trim()
  .refine(isValidTimeZone, "Zona horaria no válida (usa el formato IANA, p. ej. America/Guayaquil)");

export const createOrganizationSchema = z.object({
  name: z.string().trim().min(2, "Mínimo 2 caracteres").max(120, "Máximo 120 caracteres"),
  slug: z
    .string()
    .trim()
    .min(2, "Mínimo 2 caracteres")
    .max(60, "Máximo 60 caracteres")
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Sólo minúsculas, números y guiones"),
  timezone: timezoneSchema.default(DEFAULT_TIMEZONE),
});

export const updateOrganizationSchema = z.object({
  name: z.string().trim().min(2, "Mínimo 2 caracteres").max(120, "Máximo 120 caracteres"),
  timezone: timezoneSchema,
  autonomy_level: z.enum(AUTONOMY_LEVELS),
});

/** Presupuesto mensual de IA (USD). 0 desactiva la IA para la organización. */
export const updateAiBudgetSchema = z.object({
  ai_monthly_budget_usd: z.coerce
    .number({ error: "Introduce un número" })
    .min(0, "No puede ser negativo")
    .max(100000, "Máximo 100 000 USD")
    .transform((v) => Math.round(v * 100) / 100),
});
