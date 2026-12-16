import { normalize } from '../messaging/opt-out';

/**
 * Verifica que la confirmación citada por el modelo exista realmente en mensajes recientes
 * del cliente. Evita que el modelo "auto-confirme" acciones que el cliente no aprobó.
 */
export function isConfirmationGenuine(quote: string, recentCustomerTexts: string[]): boolean {
  const q = normalize(quote);
  if (q.length === 0) return false;
  return recentCustomerTexts.some((t) => {
    const n = normalize(t);
    return n.length > 0 && (n.includes(q) || (q.includes(n) && n.length >= 2));
  });
}
