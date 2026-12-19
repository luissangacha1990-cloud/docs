import "server-only";
import { z } from "zod";

export const totpCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, "Introduce los 6 dígitos de tu app de autenticación");

/** El QR de Supabase llega como SVG; según la versión, con o sin prefijo data:. */
export function qrDataUri(qr: string): string {
  return qr.startsWith("data:") ? qr : `data:image/svg+xml;utf-8,${encodeURIComponent(qr)}`;
}

export function describeMfaError(error: { code?: string; message: string }): string {
  switch (error.code) {
    case "mfa_verification_failed":
    case "mfa_challenge_expired":
      return "Código incorrecto o caducado. Espera al siguiente y vuelve a intentarlo.";
    case "mfa_totp_enroll_not_enabled":
    case "mfa_totp_verify_not_enabled":
      return "La verificación en dos pasos (TOTP) está desactivada en Supabase (Authentication → Multi-Factor).";
    case "insufficient_aal":
      return "Confirma primero tu segundo factor.";
    case "too_many_enrolled_mfa_factors":
      return "Has alcanzado el máximo de factores permitidos.";
    default:
      return "No se pudo completar la verificación. Inténtalo de nuevo.";
  }
}
