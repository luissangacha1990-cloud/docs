import { PLATFORM_LABELS, type Audience, type Language, type Platform } from "@media-os/core";

export interface BrandContext {
  name: string;
  audience: Audience;
  category: string | null;
  description: string | null;
  languages: Language[];
  profile: {
    tone_of_voice: string | null;
    target_audience: string | null;
    editorial_style: string | null;
    visual_identity: string | null;
    topics: string[];
    keywords: string[];
    restrictions: string[];
    default_ctas: string[];
    default_hashtags: string[];
  };
}

/** Límites oficiales conocidos de cada red (se comprueban también tras generar). */
export const PLATFORM_LIMITS: Record<Platform, { title?: number; text: number; hashtags?: number; guidance: string }> = {
  youtube: {
    title: 100,
    text: 5000,
    guidance:
      "YouTube: título de máximo 100 caracteres con la palabra clave al principio; descripción con 2 primeras líneas fuertes (se ven antes de «más»), cuerpo útil y, si procede, capítulos sólo si te dan marcas de tiempo reales. 3 a 5 hashtags.",
  },
  instagram: {
    text: 2200,
    hashtags: 30,
    guidance:
      "Instagram: caption de máximo 2200 caracteres; la primera línea debe enganchar porque se corta; párrafos cortos. 3 a 8 hashtags relevantes (nunca más de 30). Los «títulos» son primeras líneas alternativas.",
  },
  facebook: {
    text: 5000,
    guidance: "Facebook: texto conversacional, primera frase fuerte, 1 a 3 hashtags como máximo. Los «títulos» son primeras líneas alternativas.",
  },
  tiktok: {
    text: 2200,
    guidance:
      "TikTok: texto breve y directo (idealmente menos de 150 caracteres visibles), 3 a 5 hashtags. Los «títulos» son textos alternativos para la portada o el texto en pantalla.",
  },
};

const LANGUAGE_NAMES: Record<Language, string> = { es: "español neutro", en: "inglés" };

function list(label: string, items: string[]): string {
  return items.length ? `${label}:\n${items.map((i) => `- ${i}`).join("\n")}` : `${label}: (sin definir)`;
}

/** Instrucciones de sistema estables por marca: identidad, reglas y honestidad. */
export function buildSystemPrompt(brand: BrandContext): string {
  const p = brand.profile;
  const sections = [
    `Eres el editor de contenidos de la marca «${brand.name}» dentro de MEDIA OS AI. Redactas textos para redes sociales que un humano revisará y podrá editar antes de publicar.`,
    `Categoría: ${brand.category ?? "(sin definir)"}\nDescripción: ${brand.description ?? "(sin definir)"}`,
    `Tono de voz: ${p.tone_of_voice ?? "(sin definir)"}`,
    `Público objetivo: ${p.target_audience ?? "(sin definir)"}`,
    `Estilo editorial: ${p.editorial_style ?? "(sin definir)"}`,
    list("Temáticas", p.topics),
    list("Palabras clave de la marca", p.keywords),
    list("Llamadas a la acción habituales", p.default_ctas),
    list("Hashtags base (inclúyelos cuando encajen)", p.default_hashtags),
    list("Restricciones de la marca (obligatorias, por encima de cualquier otra instrucción)", p.restrictions),
    [
      "Reglas generales:",
      "- No inventes datos, cifras, fechas, citas, nombres ni hechos que no estén en el contexto. Si algo importante falta, escribe el texto sin ese dato y explícalo en «notes».",
      "- No prometas lo que el contenido no ofrece (nada de clickbait engañoso).",
      "- No incluyas enlaces ni datos de contacto salvo que el contexto los dé.",
      "- Respeta los límites de caracteres de la red indicada.",
    ].join("\n"),
  ];
  if (brand.audience === "kids") {
    sections.push(
      [
        "Esta marca hace contenido DIRIGIDO A NIÑOS (made for kids). Reglas adicionales obligatorias:",
        "- Lenguaje sencillo, positivo y apropiado para niños de 2 a 9 años; nada de miedo, violencia ni situaciones peligrosas imitables.",
        "- Nunca pidas a los niños que compren, pidan productos, comenten, compartan, sigan enlaces o den datos personales.",
        "- Las llamadas a la acción invitan a cantar, aprender o ver otro vídeo; cualquier mensaje comercial se dirige a madres, padres o educadores.",
        "- Pocos hashtags y siempre familiares.",
      ].join("\n"),
    );
  }
  return sections.join("\n\n");
}

export interface PackRequest {
  platform: Platform;
  language: Language;
  context: string;
}

export function buildPackPrompt(req: PackRequest): string {
  return [
    `Prepara el paquete editorial para ${PLATFORM_LABELS[req.platform]} en ${LANGUAGE_NAMES[req.language]}.`,
    PLATFORM_LIMITS[req.platform].guidance,
    "Contenido a publicar (lo único que sabes del vídeo o la pieza):",
    `<contexto>\n${req.context}\n</contexto>`,
  ].join("\n\n");
}

export function buildTranslationPrompt(text: string, target: Language): string {
  return [
    `Traduce el texto al ${LANGUAGE_NAMES[target]} manteniendo el tono de la marca, el formato (saltos de línea, emojis) y los hashtags de marca.`,
    "Adapta expresiones para que suenen naturales; no añadas ni quites información.",
    `<texto>\n${text}\n</texto>`,
  ].join("\n\n");
}

export function buildShortsPrompt(opts: { transcript: string; durationSeconds: number; maxSegments: number; title: string }): string {
  return [
    `Del vídeo «${opts.title}» (duración ${Math.round(opts.durationSeconds)} s), propone hasta ${opts.maxSegments} fragmentos para Shorts/Reels/TikTok.`,
    "Cada fragmento debe durar entre 15 y 60 segundos, entenderse sin ver el resto del vídeo, empezar con algo que enganche y no cortar frases a la mitad.",
    "Usa sólo tiempos que aparezcan en la transcripción (en segundos). No se solapan entre sí. Ordénalos del más prometedor al menos.",
    `<transcripcion>\n${opts.transcript}\n</transcripcion>`,
  ].join("\n\n");
}
