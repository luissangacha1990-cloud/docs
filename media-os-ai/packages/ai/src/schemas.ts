import { z } from "zod";

/** Paquete editorial para una red: todo editable antes de publicar. */
export const packSchema = z.object({
  titles: z.array(z.string()).describe("3 a 5 opciones de título, de mejor a peor"),
  description: z.string().describe("Descripción o caption completo para la red indicada"),
  hashtags: z.array(z.string()).describe("Hashtags con #, sin repetir"),
  hook: z.string().describe("Frase de gancho para los primeros segundos"),
  cta: z.string().describe("Una llamada a la acción coherente con la marca"),
  seo_keywords: z.array(z.string()).describe("Palabras clave de búsqueda"),
  notes: z.string().describe("Advertencias para el revisor humano: datos que verificar, información que faltó, riesgos. Vacío si no hay."),
});
export type Pack = z.infer<typeof packSchema>;

export const translationSchema = z.object({
  text: z.string().describe("Texto traducido"),
  notes: z.string().describe("Términos dudosos o que no deben traducirse. Vacío si no hay."),
});
export type Translation = z.infer<typeof translationSchema>;

export const shortsSchema = z.object({
  segments: z.array(
    z.object({
      start_seconds: z.number().describe("Inicio en segundos, tomado de la transcripción"),
      end_seconds: z.number().describe("Final en segundos, tomado de la transcripción"),
      title: z.string().describe("Título corto para el Short/Reel"),
      hook: z.string().describe("Por qué engancha en los primeros 2 segundos"),
      reason: z.string().describe("Por qué el fragmento se entiende por sí solo"),
    }),
  ),
  notes: z.string().describe("Advertencias para el revisor humano. Vacío si no hay."),
});
export type Shorts = z.infer<typeof shortsSchema>;
export type ShortSegment = Shorts["segments"][number];
