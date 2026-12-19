/**
 * Utilidades de fecha. Regla: en la base de datos todo se guarda en UTC; la
 * conversión a la zona horaria de la organización ocurre sólo al mostrar o al
 * interpretar lo que escribe el usuario.
 */

function partsInZone(date: Date, timeZone: string) {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const map: Record<string, number> = {};
  for (const p of fmt.formatToParts(date)) {
    if (p.type !== "literal") map[p.type] = Number(p.value);
  }
  return map as { year: number; month: number; day: number; hour: number; minute: number; second: number };
}

/** Desfase (minutos) de una zona horaria respecto a UTC en un instante dado. */
export function zoneOffsetMinutes(date: Date, timeZone: string): number {
  const p = partsInZone(date, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - Math.floor(date.getTime() / 1000) * 1000) / 60_000);
}

/**
 * Convierte una fecha/hora "de pared" (p. ej. "2026-12-24T19:30" escrita por el
 * usuario en America/Guayaquil) al instante UTC correspondiente.
 */
export function zonedLocalToUtc(local: string, timeZone: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(local);
  if (!m) throw new Error(`Fecha local no válida: ${local}`);
  const [, y, mo, d, h, mi, s] = m;
  const guess = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s ?? 0));
  // Dos pasadas para resolver correctamente los cambios de horario (DST).
  let utc = guess - zoneOffsetMinutes(new Date(guess), timeZone) * 60_000;
  utc = guess - zoneOffsetMinutes(new Date(utc), timeZone) * 60_000;
  return new Date(utc);
}

export function formatInZone(
  date: Date | string,
  timeZone: string,
  opts: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" },
  locale = "es-EC",
): string {
  return new Intl.DateTimeFormat(locale, { timeZone, ...opts }).format(typeof date === "string" ? new Date(date) : date);
}
