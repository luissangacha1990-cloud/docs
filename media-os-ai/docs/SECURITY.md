# Seguridad

## Principios

1. **La base de datos decide los permisos.** RLS en todas las tablas (y en Storage); la interfaz sólo oculta lo que no puedes hacer.
2. **Ningún secreto en el navegador.** Sólo se exponen la URL de Supabase y la clave publicable (diseñadas para ser públicas).
3. **Mínimo privilegio.** `anon` no tiene acceso a ninguna tabla; `authenticated` sólo tiene los privilegios
   concedidos explícitamente; los tokens OAuth sólo los lee el backend.
4. **Todo cambio relevante queda auditado** en `audit_logs` (inmutable).

## Implementado en la Fase 1

| Control | Dónde |
| --- | --- |
| Autenticación con Supabase Auth; registro público desactivado | `supabase/config.jsonc` (`enable_signup: false`) + desactivarlo también en el panel de Supabase |
| Registro cerrado también en la base de datos: Auth sólo puede crear cuentas de emails en `app.signup_allowlist` (aunque el registro público quede activado por error) | migración `20261221000100_signup_allowlist.sql`; autorizar con `insert into app.signup_allowlist (email) values ('persona@dominio.com');` en el SQL Editor |
| Política de contraseñas: mínimo 12, mayúsculas, minúsculas y números | `supabase/config.jsonc`, `scripts/create-owner.mjs` (configurar igual en el panel) |
| Validación de sesión en el servidor con `getClaims()` (verifica la firma del JWT) | `src/proxy.ts`, `src/lib/auth.ts` |
| Protección de rutas (proxy) + comprobación de sesión en cada página | `src/proxy.ts`, `requireSession()` |
| Autorización por roles (RLS + triggers) | `20261219000200_security.sql` |
| Aislamiento entre organizaciones (RLS + FK compuestas) | migraciones + `tests/database` |
| Validación de entradas con Zod en cada Server Action + CHECK en SQL | `@media-os/core`, migraciones |
| Redirección post-login sólo a rutas internas (sin open redirect) | `src/app/login/actions.ts` |
| Mensaje de login genérico (no revela si el email existe) | `src/app/login/actions.ts` |
| Cabeceras: `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, HSTS; sin `X-Powered-By` | `next.config.ts` |
| Server Actions con protección CSRF integrada de Next.js (comprobación de Origin) | Next.js |
| Tokens OAuth en tabla separada sin privilegios para usuarios | `social_account_credentials` |
| Auditoría inmutable con actor | `app.audit_row_change`, `audit_logs_immutable` |
| Funciones `SECURITY DEFINER` con `search_path = ''` y en esquema privado `app` | migraciones |
| Interruptor de emergencia | Configuración → Pausar todo |
| `.env` fuera de Git; `.env.example` sin valores | `.gitignore` |
| Contenedor sin root, sistema de archivos de sólo lectura, `no-new-privileges` | `web.Dockerfile`, `docker-compose.yml` |

## Implementado en la Fase 2 (archivos)

| Control | Dónde |
| --- | --- |
| Bucket privado; sin URLs públicas: lectura con URLs firmadas de 1 h (descargas: 5 min) | migración `20261220000100`, `src/lib/media.ts`, `library/[id]/download` |
| Lista blanca de tipos MIME en el bucket (igual a la de `@media-os/core`, comprobado en pruebas) | migración + `tests/database/media.test.ts` |
| Subida sólo a rutas registradas y pendientes de la propia organización, y sólo por owner/administrator/editor | política `media_objects_insert` |
| Validación en 3 capas: extensión + tamaño → firma binaria real → contenedor permitido según FFprobe | `@media-os/core`, `completeUpload`, `assertProbeMatchesKind` |
| Rechazo de listas de reproducción y contenedores no permitidos antes de transcodificar (evita lecturas de archivos locales vía demuxers HLS/concat) | `packages/media-processing/src/probe.ts` |
| FFmpeg sin shell (`spawn` con argumentos), rutas absolutas `file:`, nombres de subtítulos fijos, tiempo máximo por proceso | `packages/media-processing` |
| Eliminación de metadatos del original (p. ej. GPS) en los archivos generados | `-map_metadata -1` |
| Nombres de archivo saneados; nunca se usan rutas del usuario | `sanitizeFilename`, `register_media_upload` |
| Datos técnicos (checksum, tamaño, dimensiones, rutas) sólo los escribe el sistema | trigger `media_assets_guard` |
| Los usuarios sólo encolan trabajos manuales en estado inicial; no pueden modificar ni borrar trabajos | RLS de `media_jobs` |
| Cuota de almacenamiento por organización | `register_media_upload`, worker |
| El worker usa la clave secreta y una conexión directa a PostgreSQL; nunca la web | `apps/worker`, `.env.worker` |
| Contenedor del worker sin root, raíz de sólo lectura, sin puertos | `worker.Dockerfile`, `docker-compose.yml` |

## Implementado en la Fase 3

- **MFA (TOTP)**: se activa en Configuración → Verificación en dos pasos (QR para Google Authenticator,
  1Password, Authy…). Con un factor verificado:
  - el proxy envía a `/mfa` toda sesión que aún no lo haya superado (`aal1`);
  - y, sobre todo, `app.mfa_satisfied()` (dentro de `app.is_member` / `app.has_role`, que usan todas las
    políticas RLS y las de Storage) niega los datos a cualquier JWT sin `aal = aal2`. Una contraseña robada
    no basta. Probado en `tests/database/mfa.test.ts`.
  - Si pierdes el dispositivo: Supabase → Authentication → Users → tu usuario → eliminar el factor.
- **Content-Security-Policy** en `next.config.ts`: `default-src 'self'`, sin orígenes externos de scripts,
  `object-src 'none'`, `frame-ancestors 'none'`, `form-action 'self'`, `base-uri 'self'`; el origen de
  Supabase sólo en `img-src`, `media-src` y `connect-src` (URLs firmadas). Sin nonces porque Next.js los
  declara incompatibles con Partial Prerendering; por eso `script-src` mantiene `'unsafe-inline'`.
- **IA**: la clave `ANTHROPIC_API_KEY` sólo existe en el servidor (`server-only`); el navegador nunca la ve.
  Las generaciones se registran con `created_by = auth.uid()` forzado por RLS y no se pueden editar ni borrar.
  El presupuesto se comprueba antes de cada llamada.

## Implementado en la Fase 4

- **Tokens OAuth cifrados** con AES-256-GCM (`@media-os/publishing`, `TokenCipher`) en el servidor antes de
  guardarlos; la base de datos sólo ve texto cifrado (`connect_social_account` rechaza tokens en claro) y
  `social_account_credentials` no tiene privilegios para ningún usuario. Rotación con versión de clave.
- **OAuth de Google** con `state` aleatorio comparado en tiempo constante, PKCE (S256), cookie `httpOnly`
  limitada a `/api/integrations/youtube` y 10 minutos de vida; sólo owner/administrator conectan cuentas.
- **Desconexión**: borra las credenciales y revoca el token en Google.
- **Aprobación obligatoria en la base de datos**: grafo de transiciones en SQL; un editor no aprueba ni
  programa; los estados `publishing`/`published` y los campos `external_*` sólo los escribe el worker;
  un destino programado no se edita sin cancelarlo.
- **Sin publicaciones accidentales**: el worker simula por defecto (`PUBLISH_MODE=simulate`) y respeta el
  interruptor de emergencia.

## Pendiente por fase

| Control | Fase |
| --- | --- |
| Límite de solicitudes en login y acciones sensibles (Supabase Auth ya limita el login; añadir límite propio en el proxy/API) | 2–4 |
| Webhooks: verificación de firma (HMAC) y protección contra repetición | 4–5 |
| Análisis antivirus de archivos subidos (p. ej. ClamAV en el worker) si se reciben archivos de terceros | cuando se necesite |
| Gestión de miembros e invitaciones | 7 (estructura ya preparada) |

## Gestión de secretos

- Desarrollo: `apps/web/.env.local` (ignorado por Git).
- Producción: `.env.production` en el servidor con permisos `600`, o el gestor de secretos del proveedor.
- La clave secreta de Supabase (`sb_secret_…` / `service_role`) sólo la usan `scripts/create-owner.mjs` y el worker.
- Si una clave se filtra: rótala en el panel de Supabase inmediatamente y revisa `audit_logs`.

## Contenido infantil (TUKI STUDIO AI)

La marca tiene `audience = 'kids'`. Al implementar la publicación (Fase 4) se aplicará:
YouTube `status.selfDeclaredMadeForKids = true`, sin comentarios dirigidos a niños, sin enlaces externos ni
llamados a comprar dirigidos a niños, y revisión humana obligatoria aunque el nivel de autonomía sea automatizado.

## Reportar un problema

Ante un acceso sospechoso: activa el interruptor de emergencia, cambia la contraseña, cierra sesiones
desde el panel de Supabase (Authentication → Users) y revisa `audit_logs`.
