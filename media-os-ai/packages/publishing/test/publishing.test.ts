import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  adapterFor,
  buildAuthUrl,
  exchangeCode,
  pkcePair,
  PublishError,
  refreshAccessToken,
  sanitizeYouTubeMetadata,
  TokenCipher,
  uploadVideo,
  YouTubeError,
  YouTubePublisher,
} from "../src";

const key = () => randomBytes(32).toString("base64");
const cfg = { clientId: "cid.apps.googleusercontent.com", clientSecret: "secret", redirectUri: "https://app.test/api/integrations/youtube/callback" };

function fakeFetch(handler: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const calls: { url: string; init: RequestInit }[] = [];
  const impl = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    calls.push({ url, init });
    return handler(url, init);
  }) as typeof fetch;
  return { impl, calls };
}

describe("TokenCipher", () => {
  it("cifra y descifra, con IV distinto cada vez", () => {
    const c = new TokenCipher(key(), 1);
    const a = c.encrypt("ya29.token");
    const b = c.encrypt("ya29.token");
    expect(a).not.toBe(b);
    expect(a.startsWith("v1.")).toBe(true);
    expect(c.decrypt(a)).toBe("ya29.token");
  });

  it("detecta manipulación", () => {
    const c = new TokenCipher(key());
    const parts = c.encrypt("secreto").split(".");
    parts[3] = Buffer.from("otro").toString("base64url");
    expect(() => c.decrypt(parts.join("."))).toThrow();
  });

  it("lee tokens de claves anteriores tras rotar", () => {
    const k1 = key();
    const old = new TokenCipher(k1, 1).encrypt("antiguo");
    const rotated = TokenCipher.fromEnv({ TOKEN_ENCRYPTION_KEY: key(), TOKEN_ENCRYPTION_KEY_VERSION: "2", TOKEN_ENCRYPTION_KEYS_OLD: `1:${k1}` });
    expect(rotated.decrypt(old)).toBe("antiguo");
    expect(TokenCipher.versionOf(rotated.encrypt("nuevo"))).toBe(2);
  });

  it("rechaza claves de longitud incorrecta", () => {
    expect(() => new TokenCipher(Buffer.from("corta").toString("base64"))).toThrow(/32 bytes/);
    expect(() => TokenCipher.fromEnv({})).toThrow(/TOKEN_ENCRYPTION_KEY/);
  });
});

describe("OAuth de Google", () => {
  it("construye la URL con PKCE, acceso offline y los scopes mínimos", () => {
    const { verifier, challenge } = pkcePair();
    expect(verifier.length).toBeGreaterThanOrEqual(43);
    const url = new URL(buildAuthUrl(cfg, "estado123", challenge));
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(url.searchParams.get("access_type")).toBe("offline");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("state")).toBe("estado123");
    expect(url.searchParams.get("scope")).toBe(
      "https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly",
    );
  });

  it("intercambia el código y conserva el refresh token al renovar", async () => {
    const { impl, calls } = fakeFetch(() =>
      Response.json({ access_token: "a1", refresh_token: "r1", expires_in: 3599, scope: "s1 s2" }),
    );
    const t = await exchangeCode(cfg, "code", "verifier", impl);
    expect(t).toMatchObject({ accessToken: "a1", refreshToken: "r1", scopes: ["s1", "s2"] });
    const body = new URLSearchParams(String(calls[0]!.init.body));
    expect(body.get("code_verifier")).toBe("verifier");
    expect(body.get("grant_type")).toBe("authorization_code");

    const refresh = fakeFetch(() => Response.json({ access_token: "a2", expires_in: 3599 }));
    const r = await refreshAccessToken(cfg, "r1", refresh.impl);
    expect(r).toMatchObject({ accessToken: "a2", refreshToken: "r1" });
  });

  it("invalid_grant al renovar no se reintenta", async () => {
    const { impl } = fakeFetch(() => Response.json({ error: "invalid_grant", error_description: "Token has been revoked." }, { status: 400 }));
    await expect(refreshAccessToken(cfg, "r1", impl)).rejects.toMatchObject({ reason: "invalid_grant", retryable: false });
  });
});

describe("YouTube videos.insert", () => {
  it("respeta los límites de metadatos", () => {
    const m = sanitizeYouTubeMetadata({
      title: "<b>" + "x".repeat(150),
      description: "é".repeat(4000),
      tags: Array.from({ length: 100 }, (_, i) => `#etiqueta${i}`),
      categoryId: "22",
      privacyStatus: "private",
      madeForKids: false,
    });
    expect(m.title.length).toBe(100);
    expect(m.title).not.toMatch(/[<>]/);
    expect(Buffer.byteLength(m.description)).toBeLessThanOrEqual(5000);
    expect(m.tags.join(",").length).toBeLessThanOrEqual(500);
    expect(m.tags[0]).toBe("etiqueta0");
  });

  it("sube en dos pasos (reanudable) y devuelve el id", async () => {
    const dir = await mkdtemp(join(tmpdir(), "yt-"));
    const file = join(dir, "v.mp4");
    await writeFile(file, Buffer.alloc(1024, 1));
    const { impl, calls } = fakeFetch((url) => {
      if (url.includes("uploadType=resumable")) {
        return new Response(null, { status: 200, headers: { location: "https://upload.test/session/1" } });
      }
      return Response.json({ id: "abc123", status: { privacyStatus: "private", uploadStatus: "uploaded" } });
    });
    const sessions: string[] = [];
    const r = await uploadVideo(
      {
        accessToken: "tok",
        filePath: file,
        sizeBytes: 1024,
        mimeType: "video/mp4",
        onSessionCreated: (s) => void sessions.push(s),
        metadata: { title: "T", description: "D", tags: [], categoryId: "22", privacyStatus: "private", madeForKids: true },
      },
      impl,
    );
    expect(r).toMatchObject({ videoId: "abc123", url: "https://www.youtube.com/watch?v=abc123" });
    expect(sessions).toEqual(["https://upload.test/session/1"]);
    const first = JSON.parse(String(calls[0]!.init.body));
    expect(first.status).toEqual({ privacyStatus: "private", selfDeclaredMadeForKids: true });
    expect((calls[0]!.init.headers as Record<string, string>)["x-upload-content-length"]).toBe("1024");
    expect(calls[1]!.init.method).toBe("PUT");
  });

  it("clasifica errores: cuota agotada pide acción manual; 503 se reintenta", async () => {
    const quota = fakeFetch(() =>
      Response.json({ error: { message: "quota", errors: [{ reason: "quotaExceeded" }] } }, { status: 403 }),
    );
    const req = {
      platform: "youtube" as const,
      title: "t",
      description: "d",
      hashtags: [],
      language: "es",
      madeForKids: false,
      settings: { privacy: "public" },
      file: { path: "/nonexistent", sizeBytes: 1, mimeType: "video/mp4" },
      accessToken: "tok",
    };
    await expect(new YouTubePublisher(quota.impl).publish(req)).rejects.toMatchObject({ retryable: false, needsManualAction: true });
    const down = fakeFetch(() => new Response("down", { status: 503 }));
    await expect(new YouTubePublisher(down.impl).publish(req)).rejects.toMatchObject({ retryable: true });
    expect(new YouTubeError("x", 503, null, true).retryable).toBe(true);
  });
});

describe("adaptadores", () => {
  it("fuera de modo live nunca contacta con la red", async () => {
    const a = adapterFor("youtube", "simulate");
    expect(a.mode).toBe("simulated");
    const r = await a.publish({
      platform: "youtube",
      title: "t",
      description: "",
      hashtags: [],
      language: null,
      madeForKids: false,
      settings: {},
      file: { path: "/x", sizeBytes: 10, mimeType: "video/mp4" },
      accessToken: null,
    });
    expect(r.simulated).toBe(true);
    expect(r.externalId).toMatch(/^simulated-youtube-/);
  });

  it("Instagram/Facebook/TikTok en live quedan en publicación asistida", async () => {
    const a = adapterFor("instagram", "live");
    expect(a.mode).toBe("assisted");
    await expect(a.publish({} as never)).rejects.toBeInstanceOf(PublishError);
  });
});
