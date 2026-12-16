/** Palabras clave de baja de comunicaciones comerciales (normalizadas, sin tildes). */
const OPT_OUT = ['stop', 'baja', 'darme de baja', 'no mas mensajes', 'no quiero recibir mensajes', 'unsubscribe', 'cancelar suscripcion'];
const OPT_IN = ['alta', 'start', 'quiero recibir novedades', 'acepto promociones'];

export function normalize(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '').trim();
}

export function detectConsentChange(text: string | null | undefined): 'opt_out' | 'opt_in' | null {
  if (!text) return null;
  const t = normalize(text);
  if (OPT_OUT.includes(t)) return 'opt_out';
  if (OPT_IN.includes(t)) return 'opt_in';
  return null;
}
