import { createHash, randomBytes } from "node:crypto";
import { createReadStream } from "node:fs";
import { Readable } from "node:stream";

/**
 * Cliente mínimo de las APIs oficiales de Google para YouTube:
 *  - OAuth 2.0 para aplicaciones web (código de autorización + PKCE, acceso offline).
 *  - YouTube Data API v3: channels.list (mine=true) y videos.insert con subida reanudable.
 * Sin dependencias: `fetch` nativo, inyectable para las pruebas.
 */
export const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
export const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
export const GOOGLE_REVOKE_URL = "https://oauth2.googleapis.com/revoke";
export const YOUTUBE_API = "https://www.googleapis.com/youtube/v3";
export const YOUTUBE_UPLOAD_API = "https://www.googleapis.com/upload/youtube/v3";

export const YOUTUBE_SCOPES = [
  "https://www.googleapis.com/auth/youtube.upload",
  "https://www.googleapis.com/auth/youtube.readonly",
] as const;

export type FetchLike = typeof fetch;

export interface GoogleOAuthConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

export function googleOAuthFromEnv(env: NodeJS.ProcessEnv = process.env): GoogleOAuthConfig | null {
  const clientId = env.GOOGLE_CLIENT_ID;
  const clientSecret = env.GOOGLE_CLIENT_SECRET;
  const appUrl = env.APP_URL;
  if (!clientId || !clientSecret || !appUrl) return null;
  return { clientId, clientSecret, redirectUri: new URL("/api/integrations/youtube/callback", appUrl).toString() };
}

export class YouTubeError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly reason: string | null,
    /** true si tiene sentido reintentar más tarde (red, 5xx, límite temporal). */
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = "YouTubeError";
  }
}

/** Par PKCE (RFC 7636, método S256). */
export function pkcePair(): { verifier: string; challenge: string } {
  const verifier = randomBytes(48).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

export function buildAuthUrl(cfg: GoogleOAuthConfig, state: string, codeChallenge: string): string {
  const url = new URL(GOOGLE_AUTH_URL);
  url.search = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: cfg.redirectUri,
    response_type: "code",
    scope: YOUTUBE_SCOPES.join(" "),
    access_type: "offline",
    // consent: Google sólo entrega refresh_token en el primer consentimiento o si se fuerza.
    prompt: "consent select_account",
    include_granted_scopes: "true",
    state,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
  }).toString();
  return url.toString();
}

export interface GoogleTokens {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: Date;
  scopes: string[];
}

async function readError(res: Response): Promise<{ message: string; reason: string | null }> {
  const text = await res.text().catch(() => "");
  try {
    const json = JSON.parse(text) as {
      error?: string | { message?: string; errors?: { reason?: string }[] };
      error_description?: string;
    };
    if (typeof json.error === "string") return { message: json.error_description ?? json.error, reason: json.error };
    return {
      message: json.error?.message ?? (text.slice(0, 300) || res.statusText),
      reason: json.error?.errors?.[0]?.reason ?? null,
    };
  } catch {
    return { message: text.slice(0, 300) || res.statusText, reason: null };
  }
}

const RETRYABLE_REASONS = new Set(["rateLimitExceeded", "userRateLimitExceeded", "backendError", "internalError"]);

async function toError(res: Response, what: string): Promise<YouTubeError> {
  const { message, reason } = await readError(res);
  const retryable = res.status >= 500 || res.status === 429 || (reason !== null && RETRYABLE_REASONS.has(reason));
  return new YouTubeError(`${what}: ${message}`, res.status, reason, retryable);
}

function parseTokens(json: Record<string, unknown>, previousRefresh: string | null = null): GoogleTokens {
  const accessToken = json.access_token;
  if (typeof accessToken !== "string") throw new YouTubeError("Google no devolvió access_token", 502, null, true);
  const expiresIn = typeof json.expires_in === "number" ? json.expires_in : 3600;
  return {
    accessToken,
    refreshToken: typeof json.refresh_token === "string" ? json.refresh_token : previousRefresh,
    expiresAt: new Date(Date.now() + expiresIn * 1000),
    scopes: typeof json.scope === "string" ? json.scope.split(" ").filter(Boolean) : [],
  };
}

export async function exchangeCode(
  cfg: GoogleOAuthConfig,
  code: string,
  codeVerifier: string,
  fetchImpl: FetchLike = fetch,
): Promise<GoogleTokens> {
  const res = await fetchImpl(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      redirect_uri: cfg.redirectUri,
      grant_type: "authorization_code",
      code_verifier: codeVerifier,
    }),
  });
  if (!res.ok) throw await toError(res, "No se pudo completar la autorización con Google");
  return parseTokens((await res.json()) as Record<string, unknown>);
}

export async function refreshAccessToken(
  cfg: Pick<GoogleOAuthConfig, "clientId" | "clientSecret">,
  refreshToken: string,
  fetchImpl: FetchLike = fetch,
): Promise<GoogleTokens> {
  const res = await fetchImpl(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });
  if (!res.ok) {
    const err = await toError(res, "No se pudo renovar el acceso a YouTube");
    // invalid_grant = el usuario revocó el acceso o el token caducó: hay que reconectar.
    if (err.reason === "invalid_grant") throw new YouTubeError(err.message, 401, "invalid_grant", false);
    throw err;
  }
  return parseTokens((await res.json()) as Record<string, unknown>, refreshToken);
}

/** Revoca un token en Google (access o refresh). Un token ya inválido no es un error. */
export async function revokeToken(token: string, fetchImpl: FetchLike = fetch): Promise<void> {
  const res = await fetchImpl(GOOGLE_REVOKE_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ token }),
  });
  if (!res.ok && res.status !== 400) throw await toError(res, "No se pudo revocar el acceso en Google");
}

export interface YouTubeChannel {
  id: string;
  title: string;
  customUrl: string | null;
  thumbnailUrl: string | null;
}

export async function getMyChannels(accessToken: string, fetchImpl: FetchLike = fetch): Promise<YouTubeChannel[]> {
  const res = await fetchImpl(`${YOUTUBE_API}/channels?part=snippet&mine=true`, {
    headers: { authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) throw await toError(res, "No se pudo leer el canal de YouTube");
  const json = (await res.json()) as {
    items?: { id: string; snippet?: { title?: string; customUrl?: string; thumbnails?: { default?: { url?: string } } } }[];
  };
  return (json.items ?? []).map((c) => ({
    id: c.id,
    title: c.snippet?.title ?? c.id,
    customUrl: c.snippet?.customUrl ?? null,
    thumbnailUrl: c.snippet?.thumbnails?.default?.url ?? null,
  }));
}

export type YouTubePrivacy = "private" | "unlisted" | "public";

export interface YouTubeVideoMetadata {
  title: string;
  description: string;
  tags: string[];
  categoryId: string;
  privacyStatus: YouTubePrivacy;
  madeForKids: boolean;
  defaultLanguage?: string;
}

/**
 * Ajusta los metadatos a las reglas de videos.insert: título 1–100 caracteres,
 * descripción ≤ 5000 bytes, sin `<` ni `>`; etiquetas ≤ 500 caracteres en total.
 */
export function sanitizeYouTubeMetadata(meta: YouTubeVideoMetadata): YouTubeVideoMetadata {
  const strip = (s: string) => s.replace(/[<>]/g, "");
  const title = strip(meta.title).trim().slice(0, 100) || "Sin título";
  let description = strip(meta.description);
  while (Buffer.byteLength(description, "utf8") > 5000) description = description.slice(0, -1);
  const tags: string[] = [];
  let total = 0;
  for (const raw of meta.tags) {
    const tag = strip(raw).replace(/^#/, "").trim();
    if (!tag) continue;
    const cost = tag.length + (tag.includes(" ") ? 2 : 0) + (tags.length ? 1 : 0);
    if (total + cost > 500) break;
    tags.push(tag);
    total += cost;
  }
  return { ...meta, title, description, tags };
}

export interface UploadInput {
  accessToken: string;
  filePath: string;
  sizeBytes: number;
  mimeType: string;
  metadata: YouTubeVideoMetadata;
  /** Se llama con la URL de la sesión de subida en cuanto existe (para trazabilidad). */
  onSessionCreated?: (sessionUrl: string) => Promise<void> | void;
}

export interface UploadResult {
  videoId: string;
  url: string;
  privacyStatus: string | null;
  uploadStatus: string | null;
}

/** videos.insert con el protocolo de subida reanudable (part=snippet,status). */
export async function uploadVideo(input: UploadInput, fetchImpl: FetchLike = fetch): Promise<UploadResult> {
  const meta = sanitizeYouTubeMetadata(input.metadata);
  const init = await fetchImpl(`${YOUTUBE_UPLOAD_API}/videos?uploadType=resumable&part=snippet,status`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${input.accessToken}`,
      "content-type": "application/json; charset=UTF-8",
      "x-upload-content-length": String(input.sizeBytes),
      "x-upload-content-type": input.mimeType,
    },
    body: JSON.stringify({
      snippet: {
        title: meta.title,
        description: meta.description,
        tags: meta.tags,
        categoryId: meta.categoryId,
        ...(meta.defaultLanguage ? { defaultLanguage: meta.defaultLanguage } : {}),
      },
      status: { privacyStatus: meta.privacyStatus, selfDeclaredMadeForKids: meta.madeForKids },
    }),
  });
  if (!init.ok) throw await toError(init, "YouTube rechazó la subida");
  const sessionUrl = init.headers.get("location");
  if (!sessionUrl) throw new YouTubeError("YouTube no devolvió la URL de subida", 502, null, true);
  await input.onSessionCreated?.(sessionUrl);

  const body = Readable.toWeb(createReadStream(input.filePath)) as unknown as BodyInit;
  const put = await fetchImpl(sessionUrl, {
    method: "PUT",
    headers: { "content-length": String(input.sizeBytes), "content-type": input.mimeType },
    body,
    duplex: "half",
  } as RequestInit);
  if (!put.ok) throw await toError(put, "La subida del video a YouTube falló");
  const video = (await put.json()) as { id?: string; status?: { privacyStatus?: string; uploadStatus?: string } };
  if (!video.id) throw new YouTubeError("YouTube no devolvió el id del video", 502, null, false);
  return {
    videoId: video.id,
    url: `https://www.youtube.com/watch?v=${video.id}`,
    privacyStatus: video.status?.privacyStatus ?? null,
    uploadStatus: video.status?.uploadStatus ?? null,
  };
}
