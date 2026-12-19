import { describe, expect, it } from "vitest";
import {
  AiError,
  AnthropicProvider,
  buildSystemPrompt,
  checkPack,
  costUsd,
  DemoProvider,
  generatePack,
  parseSubtitles,
  proposeShorts,
  providerFromEnv,
  sanitizeSegments,
  transcriptForPrompt,
  type BrandContext,
} from "../src";

const brand: BrandContext = {
  name: "TUKI STUDIO AI",
  audience: "kids",
  category: "Entretenimiento infantil",
  description: "Canciones infantiles",
  languages: ["es", "en"],
  profile: {
    tone_of_voice: "Alegre",
    target_audience: "Niños de 2 a 9 años",
    editorial_style: null,
    visual_identity: null,
    topics: ["Canciones"],
    keywords: ["canciones infantiles"],
    restrictions: ["Sin enlaces externos"],
    default_ctas: ["¡Canta con nosotros!"],
    default_hashtags: ["#TukiStudioAI"],
  },
};

const SRT = `1
00:00:01,000 --> 00:00:04,500
Hola, <i>amigos</i>

2
00:00:05,000 --> 00:01:10,250
Hoy aprendemos los colores
`;

describe("costos", () => {
  it("calcula el costo con los precios oficiales", () => {
    const usage = { inputTokens: 1_000_000, outputTokens: 1_000_000, cacheReadTokens: 0, cacheWriteTokens: 0 };
    expect(costUsd("claude-opus-5-5", usage, "claude-opus-5-5")).toEqual({ usd: 24, approximate: false });
    expect(costUsd("claude-haiku-5-5", usage, "claude-opus-5-5").usd).toBeCloseTo(0.6);
    expect(costUsd("modelo-desconocido", usage, "claude-opus-5-5")).toEqual({ usd: 24, approximate: true });
  });
});

describe("subtítulos", () => {
  it("lee SRT y VTT sin etiquetas", () => {
    expect(parseSubtitles(SRT)).toEqual([
      { start: 1, end: 4.5, text: "Hola, amigos" },
      { start: 5, end: 70.25, text: "Hoy aprendemos los colores" },
    ]);
    const vtt = "WEBVTT\n\n00:02.000 --> 00:03.000 align:start\nHi\n";
    expect(parseSubtitles(vtt)).toEqual([{ start: 2, end: 3, text: "Hi" }]);
  });

  it("avisa si la transcripción es demasiado larga en vez de recortar en silencio", () => {
    const cues = parseSubtitles(SRT);
    expect(transcriptForPrompt(cues).truncated).toBe(false);
    expect(transcriptForPrompt(cues, 10).truncated).toBe(true);
  });
});

describe("prompts", () => {
  it("incluye las reglas infantiles y las restricciones de la marca", () => {
    const system = buildSystemPrompt(brand);
    expect(system).toContain("DIRIGIDO A NIÑOS");
    expect(system).toContain("Sin enlaces externos");
    expect(system).toContain("No inventes datos");
    expect(buildSystemPrompt({ ...brand, audience: "general" })).not.toContain("DIRIGIDO A NIÑOS");
  });
});

describe("comprobaciones", () => {
  it("normaliza hashtags y avisa de límites de la red", () => {
    const { pack, warnings } = checkPack(
      { titles: ["x".repeat(120)], description: "ok", hashtags: ["tuki", "#tuki", " #Canta Ya "], hook: "", cta: "", seo_keywords: [], notes: "" },
      "youtube",
    );
    expect(pack.hashtags).toEqual(["#tuki", "#CantaYa"]);
    expect(warnings[0]).toContain("100 caracteres");
  });

  it("descarta fragmentos fuera del vídeo, demasiado cortos o solapados", () => {
    const seg = (s: number, e: number) => ({ start_seconds: s, end_seconds: e, title: "", hook: "", reason: "" });
    const { segments, discarded } = sanitizeSegments([seg(0, 30), seg(10, 40), seg(50, 52), seg(60, 500), seg(100, 130)], 200, 5);
    expect(segments.map((s) => [s.start_seconds, s.end_seconds])).toEqual([
      [0, 30],
      [60, 200],
    ]);
    expect(discarded).toBe(3);
  });
});

describe("proveedores", () => {
  it("sin clave usa el proveedor de demostración y lo etiqueta", async () => {
    const provider = providerFromEnv({});
    expect(provider.name).toBe("demo");
    const result = await generatePack(provider, brand, { platform: "youtube", language: "es", context: "Canción de colores" });
    expect(result.demo).toBe(true);
    expect(result.costUsd).toBe(0);
    expect(result.output.titles[0]).toContain("[DEMO]");
  });

  it("con clave usa Anthropic con el modelo pedido o el predeterminado", () => {
    expect(providerFromEnv({ ANTHROPIC_API_KEY: "k" }).model).toBe("claude-opus-5-5");
    expect(providerFromEnv({ ANTHROPIC_API_KEY: "k", AI_MODEL: "claude-sonnet-5-5" }).model).toBe("claude-sonnet-5-5");
    expect(providerFromEnv({ ANTHROPIC_API_KEY: "k", AI_MODEL: "inventado" }).model).toBe("claude-opus-5-5");
  });

  it("la demo de Shorts exige subtítulos", async () => {
    await expect(proposeShorts(new DemoProvider(), brand, { cues: [], durationSeconds: 60, title: "x" })).rejects.toBeInstanceOf(AiError);
    const r = await proposeShorts(new DemoProvider(), brand, { cues: parseSubtitles(SRT), durationSeconds: 80, title: "x" });
    expect(r.output.segments).toHaveLength(1);
  });

  it("Anthropic: envía la petición correcta, lee la salida estructurada y calcula el costo", async () => {
    let body: Record<string, unknown> = {};
    let headers: Headers = new Headers();
    const fakeFetch = (async (_url: string, init: RequestInit) => {
      body = JSON.parse(String(init.body));
      headers = new Headers(init.headers);
      const output = { titles: ["Aprende los colores"], description: "Canta", hashtags: ["colores"], hook: "¡Hola!", cta: "¡Canta!", seo_keywords: [], notes: "" };
      return new Response(
        JSON.stringify({
          id: "msg_test",
          type: "message",
          role: "assistant",
          model: "claude-opus-5-5",
          content: [{ type: "text", text: JSON.stringify(output) }],
          stop_reason: "end_turn",
          stop_sequence: null,
          usage: { input_tokens: 1000, output_tokens: 500, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }) as unknown as typeof fetch;

    const provider = new AnthropicProvider("test-key", "claude-opus-5-5", fakeFetch);
    const result = await generatePack(provider, brand, { platform: "instagram", language: "es", context: "Colores" });
    expect(body.model).toBe("claude-opus-5-5");
    expect(body.fallbacks).toBe("default");
    expect(body.thinking).toEqual({ type: "adaptive" });
    expect((body.output_config as { effort: string }).effort).toBe("medium");
    expect(headers.get("anthropic-beta")).toContain("server-side-fallback-2026-07-01");
    expect(result.demo).toBe(false);
    expect(result.output.hashtags).toEqual(["#colores"]);
    expect(result.costUsd).toBeCloseTo((1000 * 4 + 500 * 20) / 1_000_000);
  });

  it("Anthropic: una negativa se informa como error con su costo", async () => {
    const fakeFetch = (async () =>
      new Response(
        JSON.stringify({
          id: "msg_r",
          type: "message",
          role: "assistant",
          model: "claude-opus-5-5",
          content: [],
          stop_reason: "refusal",
          stop_sequence: null,
          usage: { input_tokens: 10, output_tokens: 0 },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      )) as unknown as typeof fetch;
    const provider = new AnthropicProvider("k", "claude-opus-5-5", fakeFetch);
    await expect(generatePack(provider, brand, { platform: "tiktok", language: "es", context: "x" })).rejects.toMatchObject({ code: "refusal" });
  });

  it("Anthropic: una clave inválida da un error claro", async () => {
    const fakeFetch = (async () =>
      new Response(JSON.stringify({ type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } }), {
        status: 401,
        headers: { "content-type": "application/json" },
      })) as unknown as typeof fetch;
    const provider = new AnthropicProvider("k", "claude-opus-5-5", fakeFetch);
    await expect(generatePack(provider, brand, { platform: "tiktok", language: "es", context: "x" })).rejects.toMatchObject({ code: "auth" });
  });
});
