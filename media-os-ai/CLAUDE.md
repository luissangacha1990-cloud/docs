# CLAUDE.md — guía para agentes que trabajan en MEDIA OS AI

## Reglas del propietario (no negociables)
- Documentación para el propietario: **en español**. Código e identificadores: inglés.
- No inventar endpoints, permisos ni capacidades de APIs: verificar la documentación oficial vigente.
- No mostrar datos ficticios como reales. Datos de demostración, sólo si se etiquetan claramente.
- No crear botones que no funcionen sin marcarlos como pendientes (ver `ComingSoon` y `phase` en `nav-items.ts`).
- No publicar contenido real en pruebas: usar adaptadores simulados.
- No activar servicios de pago ni acciones destructivas o externas sin autorización explícita.
- Secretos sólo en variables de entorno del servidor; nunca con prefijo `NEXT_PUBLIC_`, nunca en Git.

## Arquitectura en una frase
Next.js (servidor) habla con Supabase usando la sesión del usuario; **PostgreSQL con RLS es la
autoridad de permisos**. La matriz `can()` de `@media-os/core` sólo decide qué mostrar en la UI.

## Convenciones
- Migraciones nuevas: `supabase/migrations/<YYYYMMDDHHMMSS>_<nombre>.sql`. Nunca editar una ya aplicada en producción.
- Toda tabla de negocio: `organization_id`, RLS activado, privilegios explícitos, FK compuestas `(id, organization_id)`.
- Fechas en `timestamptz` (UTC). Conversión a la zona de la organización con `zonedLocalToUtc` / `formatInZone`.
- Estados de publicación y transiciones: `packages/core/src/publication-status.ts` (debe coincidir con los CHECK de SQL).
- Next.js 16 con Cache Components: todo lo que lea cookies/sesión va dentro de `<Suspense>`;
  `createSupabaseServerClient()` llama a `cookies()` e `io()` antes de usar supabase-js.
- Auth: `src/proxy.ts` (antes "middleware") refresca la sesión; las páginas usan `requireSession()` de `src/lib/auth.ts`.
- Server Actions devuelven `FormState`; validar con los esquemas Zod de `@media-os/core`.
- Esta versión de Next.js trae su documentación en `apps/web/node_modules/next/dist/docs/`: consultarla antes de usar APIs nuevas.

## Verificación obligatoria antes de dar algo por terminado
```bash
pnpm typecheck && pnpm lint && pnpm test && pnpm test:db && pnpm build && pnpm test:e2e
```
(`test:e2e` con un Chromium ya instalado: `PW_CHROMIUM_PATH=/ruta/chrome pnpm test:e2e`)
