import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * Cifrado de tokens OAuth con AES-256-GCM (autenticado).
 * Formato: `v<versión>.<iv>.<tag>.<texto cifrado>` en base64url.
 * La clave (32 bytes en base64) vive sólo en variables de entorno del servidor.
 * Rotación: `TOKEN_ENCRYPTION_KEY` es la clave actual (versión `TOKEN_ENCRYPTION_KEY_VERSION`)
 * y `TOKEN_ENCRYPTION_KEYS_OLD` = "1:base64,2:base64" permite leer tokens antiguos.
 */
export class TokenCipher {
  private readonly keys = new Map<number, Buffer>();

  constructor(
    current: string,
    readonly currentVersion = 1,
    previous: Record<number, string> = {},
  ) {
    this.keys.set(currentVersion, TokenCipher.parseKey(current));
    for (const [v, k] of Object.entries(previous)) {
      const version = Number(v);
      if (version !== currentVersion) this.keys.set(version, TokenCipher.parseKey(k));
    }
  }

  static parseKey(base64: string): Buffer {
    const key = Buffer.from(base64.trim(), "base64");
    if (key.length !== 32) throw new Error("La clave de cifrado debe tener 32 bytes en base64 (openssl rand -base64 32)");
    return key;
  }

  static fromEnv(env: NodeJS.ProcessEnv = process.env): TokenCipher {
    const current = env.TOKEN_ENCRYPTION_KEY;
    if (!current) throw new Error("Falta TOKEN_ENCRYPTION_KEY en el servidor");
    const version = Number(env.TOKEN_ENCRYPTION_KEY_VERSION ?? 1);
    if (!Number.isInteger(version) || version < 1) throw new Error("TOKEN_ENCRYPTION_KEY_VERSION no es válido");
    const previous: Record<number, string> = {};
    for (const pair of (env.TOKEN_ENCRYPTION_KEYS_OLD ?? "").split(",").filter(Boolean)) {
      const idx = pair.indexOf(":");
      if (idx > 0) previous[Number(pair.slice(0, idx))] = pair.slice(idx + 1);
    }
    return new TokenCipher(current, version, previous);
  }

  encrypt(plaintext: string): string {
    const key = this.keys.get(this.currentVersion)!;
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    const ct = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
    const tag = cipher.getAuthTag();
    return [`v${this.currentVersion}`, iv.toString("base64url"), tag.toString("base64url"), ct.toString("base64url")].join(".");
  }

  decrypt(payload: string): string {
    const [v, iv, tag, ct] = payload.split(".");
    const version = Number(v?.slice(1));
    const key = this.keys.get(version);
    if (!v?.startsWith("v") || !iv || !tag || ct === undefined) throw new Error("Token cifrado con formato no válido");
    if (!key) throw new Error(`No hay clave para la versión ${version} del cifrado`);
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(ct, "base64url")), decipher.final()]).toString("utf8");
  }

  /** Versión de clave con la que se cifró un valor (para re-cifrar al rotar). */
  static versionOf(payload: string): number {
    return Number(payload.split(".")[0]?.slice(1));
  }
}
