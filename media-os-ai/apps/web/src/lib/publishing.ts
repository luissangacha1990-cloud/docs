import "server-only";
import { googleOAuthFromEnv, TokenCipher, type GoogleOAuthConfig } from "@media-os/publishing";

/** Cifrado de tokens (null si falta o no es válida TOKEN_ENCRYPTION_KEY). Sólo servidor. */
export function getTokenCipher(): TokenCipher | null {
  try {
    return process.env.TOKEN_ENCRYPTION_KEY ? TokenCipher.fromEnv() : null;
  } catch {
    return null;
  }
}

/** Credenciales OAuth de Google (null si falta GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET o APP_URL). */
export function getGoogleOAuth(): GoogleOAuthConfig | null {
  return googleOAuthFromEnv(process.env);
}

export interface PublishingSetup {
  google: boolean;
  cipher: boolean;
  cipherInvalid: boolean;
  redirectUri: string | null;
}

export function publishingSetup(): PublishingSetup {
  const google = getGoogleOAuth();
  return {
    google: google !== null,
    cipher: getTokenCipher() !== null,
    cipherInvalid: Boolean(process.env.TOKEN_ENCRYPTION_KEY) && getTokenCipher() === null,
    redirectUri: google?.redirectUri ?? null,
  };
}
