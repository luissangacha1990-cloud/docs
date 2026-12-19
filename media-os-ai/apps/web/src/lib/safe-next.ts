/** Sólo se permiten redirecciones internas (evita open redirects). */
export function safeNext(next: string | undefined | null): string {
  if (next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\")) return next;
  return "/dashboard";
}
