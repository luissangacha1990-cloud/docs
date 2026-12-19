import { z } from "zod";

export const BRAND_STATUSES = ["active", "pending_setup", "archived"] as const;
export type BrandStatus = (typeof BRAND_STATUSES)[number];
export const BRAND_STATUS_LABELS: Record<BrandStatus, string> = {
  active: "Activa",
  pending_setup: "Pendiente de configurar",
  archived: "Archivada",
};

export const AUDIENCES = ["general", "kids"] as const;
export type Audience = (typeof AUDIENCES)[number];
export const AUDIENCE_LABELS: Record<Audience, string> = {
  general: "Público general",
  kids: "Infantil (dirigido a niños)",
};

export const LANGUAGES = ["es", "en"] as const;
export type Language = (typeof LANGUAGES)[number];
export const LANGUAGE_LABELS: Record<Language, string> = { es: "Español", en: "Inglés" };

export const PLATFORMS = ["youtube", "instagram", "facebook", "tiktok"] as const;
export type Platform = (typeof PLATFORMS)[number];
export const PLATFORM_LABELS: Record<Platform, string> = {
  youtube: "YouTube",
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok",
};

const slugRegex = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const hexColor = z
  .string()
  .trim()
  .regex(/^#[0-9A-Fa-f]{6}$/, "Usa un color hexadecimal, por ejemplo #D4AF37");

/** Convierte un texto libre en una lista (separada por comas o saltos de línea). */
export function parseList(input: string | null | undefined, maxItems = 30, maxLength = 120): string[] {
  if (!input) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of input.split(/[\n,]/)) {
    const item = raw.trim().slice(0, maxLength);
    const key = item.toLocaleLowerCase("es");
    if (item && !seen.has(key)) {
      seen.add(key);
      out.push(item);
    }
    if (out.length >= maxItems) break;
  }
  return out;
}

export function slugify(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
}

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Máximo ${max} caracteres`)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional()
    .transform((v) => v ?? null);

const optionalColor = z
  .union([z.literal(""), hexColor])
  .nullable()
  .optional()
  .transform((v) => (v ? v.toUpperCase() : null));

export const brandSlugSchema = z
  .string()
  .trim()
  .min(2, "Mínimo 2 caracteres")
  .max(60, "Máximo 60 caracteres")
  .regex(slugRegex, "Sólo minúsculas, números y guiones");

export const createBrandSchema = z.object({
  name: z.string().trim().min(1, "El nombre es obligatorio").max(80, "Máximo 80 caracteres"),
  slug: brandSlugSchema,
  category: optionalText(120),
  audience: z.enum(AUDIENCES).default("general"),
  languages: z.array(z.enum(LANGUAGES)).min(1, "Selecciona al menos un idioma").default(["es"]),
});
export type CreateBrandInput = z.infer<typeof createBrandSchema>;

export const updateBrandSchema = z.object({
  name: z.string().trim().min(1, "El nombre es obligatorio").max(80, "Máximo 80 caracteres"),
  category: optionalText(120),
  description: optionalText(2000),
  status: z.enum(BRAND_STATUSES),
  audience: z.enum(AUDIENCES),
  languages: z.array(z.enum(LANGUAGES)).min(1, "Selecciona al menos un idioma"),
  primary_color: optionalColor,
  secondary_color: optionalColor,
  accent_color: optionalColor,
});
export type UpdateBrandInput = z.infer<typeof updateBrandSchema>;

const list = z
  .string()
  .optional()
  .transform((v) => parseList(v));

export const brandProfileSchema = z.object({
  tone_of_voice: optionalText(1000),
  target_audience: optionalText(1000),
  editorial_style: optionalText(2000),
  visual_identity: optionalText(1000),
  topics: list,
  keywords: list,
  restrictions: list,
  default_ctas: list,
  default_hashtags: z
    .string()
    .optional()
    .transform((v) => parseList(v).map((tag) => (tag.startsWith("#") ? tag : `#${tag}`).replace(/\s+/g, ""))),
});
export type BrandProfileInput = z.infer<typeof brandProfileSchema>;

/** Una marca está "lista" para producir cuando tiene la identidad mínima definida. */
export function brandSetupGaps(brand: {
  category: string | null;
  primary_color: string | null;
}, profile: { tone_of_voice: string | null; target_audience: string | null } | null): string[] {
  const gaps: string[] = [];
  if (!brand.category) gaps.push("Categoría");
  if (!brand.primary_color) gaps.push("Color principal");
  if (!profile?.tone_of_voice) gaps.push("Tono de voz");
  if (!profile?.target_audience) gaps.push("Público objetivo");
  return gaps;
}
