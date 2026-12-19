import type { Platform } from "@media-os/core";
import { uploadVideo, YouTubeError, type FetchLike, type YouTubePrivacy } from "./youtube";

/** Lo que el worker entrega a un adaptador para publicar un destino. */
export interface PublishRequest {
  platform: Platform;
  title: string;
  description: string;
  hashtags: string[];
  language: string | null;
  madeForKids: boolean;
  settings: Record<string, unknown>;
  file: { path: string; sizeBytes: number; mimeType: string };
  accessToken: string | null;
  onSessionCreated?: (sessionUrl: string) => Promise<void> | void;
}

export interface PublishResult {
  externalId: string;
  externalUrl: string | null;
  simulated: boolean;
  details: Record<string, unknown>;
}

export class PublishError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
    /** true si requiere intervención (reconectar cuenta, revisar cuota, publicar a mano). */
    readonly needsManualAction = false,
  ) {
    super(message);
    this.name = "PublishError";
  }
}

export interface PublisherAdapter {
  readonly platform: Platform;
  readonly mode: "live" | "simulated" | "assisted";
  publish(req: PublishRequest): Promise<PublishResult>;
}

/**
 * Adaptador simulado: no contacta con ninguna red. Se usa en pruebas y siempre que
 * PUBLISH_MODE no sea `live`, para no publicar contenido real por accidente.
 */
export class SimulatedPublisher implements PublisherAdapter {
  readonly mode = "simulated" as const;
  constructor(readonly platform: Platform) {}

  async publish(req: PublishRequest): Promise<PublishResult> {
    return {
      externalId: `simulated-${req.platform}-${Date.now().toString(36)}`,
      externalUrl: null,
      simulated: true,
      details: { note: "Publicación SIMULADA: no se envió nada a la plataforma", bytes: req.file.sizeBytes },
    };
  }
}

/**
 * Plataformas sin publicación automática todavía (Instagram, Facebook, TikTok requieren
 * revisiones de app). El destino queda en «Requiere acción manual» con el paquete listo.
 */
export class AssistedPublisher implements PublisherAdapter {
  readonly mode = "assisted" as const;
  constructor(readonly platform: Platform) {}

  async publish(): Promise<PublishResult> {
    throw new PublishError(
      "Publicación asistida: descarga el archivo, copia los textos y publícalo desde la app oficial. Luego márcalo como publicado.",
      false,
      true,
    );
  }
}

const PRIVACY: readonly YouTubePrivacy[] = ["private", "unlisted", "public"];

export class YouTubePublisher implements PublisherAdapter {
  readonly platform = "youtube" as const;
  readonly mode = "live" as const;
  constructor(private readonly fetchImpl: FetchLike = fetch) {}

  async publish(req: PublishRequest): Promise<PublishResult> {
    if (!req.accessToken) throw new PublishError("La cuenta de YouTube no tiene credenciales: reconéctala", false, true);
    const privacy = PRIVACY.includes(req.settings.privacy as YouTubePrivacy) ? (req.settings.privacy as YouTubePrivacy) : "private";
    const description = [req.description, req.hashtags.map((h) => (h.startsWith("#") ? h : `#${h}`)).join(" ")]
      .filter(Boolean)
      .join("\n\n");
    try {
      const result = await uploadVideo(
        {
          accessToken: req.accessToken,
          filePath: req.file.path,
          sizeBytes: req.file.sizeBytes,
          mimeType: req.file.mimeType,
          onSessionCreated: req.onSessionCreated,
          metadata: {
            title: req.title,
            description,
            tags: req.hashtags,
            categoryId: typeof req.settings.category_id === "string" ? req.settings.category_id : "22",
            privacyStatus: privacy,
            madeForKids: req.madeForKids,
            defaultLanguage: req.language ?? undefined,
          },
        },
        this.fetchImpl,
      );
      return {
        externalId: result.videoId,
        externalUrl: result.url,
        simulated: false,
        details: { privacy_status: result.privacyStatus, upload_status: result.uploadStatus },
      };
    } catch (e) {
      if (e instanceof YouTubeError) {
        const manual = e.status === 401 || e.status === 403 || e.reason === "quotaExceeded" || e.reason === "uploadLimitExceeded";
        throw new PublishError(e.message, e.retryable && !manual, manual);
      }
      // Errores de red: reintentar.
      throw new PublishError(`Error de red con YouTube: ${(e as Error).message}`, true);
    }
  }
}

/** Elige el adaptador: sólo YouTube publica de verdad, y sólo con PUBLISH_MODE=live. */
export function adapterFor(platform: Platform, mode: "live" | "simulate", fetchImpl?: FetchLike): PublisherAdapter {
  if (platform !== "youtube") return mode === "live" ? new AssistedPublisher(platform) : new SimulatedPublisher(platform);
  return mode === "live" ? new YouTubePublisher(fetchImpl) : new SimulatedPublisher(platform);
}
