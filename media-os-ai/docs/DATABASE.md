# Base de datos

PostgreSQL (Supabase, versión 17 en la configuración local). Migraciones en `supabase/migrations/`:

| Archivo | Contenido |
| --- | --- |
| `20261219000100_schema.sql` | Esquema `app` (funciones internas) y las 21 tablas, índices, restricciones y `updated_at` automático |
| `20261219000200_security.sql` | Privilegios explícitos, RLS y políticas, reglas de negocio en triggers |
| `20261219000300_functions.sql` | Perfil automático de usuario, auditoría, `create_organization`, `create_brand`, `dashboard_metrics` |
| `20261220000100_media_library.sql` | Fase 2: cola `media_jobs`, cuota de almacenamiento, protección de `media_assets`, bucket privado `media` y políticas de Storage, RPC de la biblioteca |
| `20261221000100_signup_allowlist.sql` | Registro cerrado: sólo los emails de `app.signup_allowlist` pueden crear cuenta |
| `20261222000100_ai_editorial.sql` | Fase 3: presupuesto de IA por organización, tareas `pack`/`shorts`, inserción con RLS, `ai_usage` y avisos al 80 %/100 % |
| `20261224000100_distribution.sql` | Fase 4: transiciones en SQL, estado agregado, RPC de cuentas sociales y de publicación |
| `20261223000100_mfa.sql` | MFA: `app.mfa_satisfied()` exige `aal2` a quien tiene un factor verificado, dentro de `is_member`/`has_role` |

## Tablas

| Tabla | Propósito |
| --- | --- |
| `organizations` | Empresa/tenant. Zona horaria (por defecto `America/Guayaquil`), nivel de autonomía (`assisted` por defecto), interruptor de emergencia, plan |
| `users` | Perfil público ligado a `auth.users` (se crea solo al registrar el usuario) |
| `memberships` | Usuario ↔ organización con rol: `owner`, `administrator`, `editor`, `approver`, `analyst` |
| `brands` | Marcas (estado `active` / `pending_setup` / `archived`, público `general` / `kids`, idiomas, colores) |
| `brand_profiles` | Identidad editorial para la IA: tono, público, estilo, temáticas, palabras clave, restricciones, CTA, hashtags, plantillas |
| `social_accounts` | Cuentas conectadas por marca y plataforma (sin secretos) |
| `social_account_credentials` | Tokens OAuth **cifrados**. Sin acceso para usuarios: sólo el backend |
| `media_assets` | Archivos (video, imagen, audio, miniatura, subtítulo): ruta en Storage, checksum SHA-256 (duplicados), duración, resolución, metadatos técnicos (`metadata.probe`), vista previa (`poster_path`), origen (`source_asset_id`) y error |
| `media_variants` | Versiones generadas con FFmpeg (formatos 16:9, 9:16, 1:1, 4:5, compresión, conversión, subtítulos) |
| `media_jobs` | Cola de procesamiento del worker: tipo, parámetros, estado, intentos, progreso, resultado |
| `publications` | Pieza editorial (un contenido) y su estado de aprobación |
| `publication_targets` | Una fila por plataforma/cuenta: textos propios, programación, estado, id y URL externos, clave de idempotencia |
| `publication_jobs` | Cola de trabajos del motor (reintentos, bloqueo, idempotencia) |
| `publication_logs` | Registro de cada intento y respuesta de la plataforma |
| `editorial_calendar` | Entradas de planificación (ideas, huecos, notas, hitos). Las publicaciones programadas salen de `publication_targets.scheduled_at` |
| `ai_generations` | Cada llamada a IA: proveedor, modelo, tarea, tokens y costo |
| `analytics_snapshots` | Métricas capturadas de las APIs (JSON flexible por plataforma), con fecha de captura |
| `revenue_records` / `expense_records` | Ingresos y gastos, con `certainty` = `confirmed` / `estimated` |
| `automation_runs` | Espejo de las ejecuciones de n8n |
| `notifications` | Avisos para un usuario o para toda la organización |
| `audit_logs` | Auditoría de cambios (sólo inserción, inmutable) |

Todas tienen clave primaria, `created_at` y (si son editables) `updated_at` mantenido por trigger.

## Aislamiento multiempresa

- Toda tabla de negocio tiene `organization_id`.
- Las relaciones usan **claves foráneas compuestas** `(x_id, organization_id) → x(id, organization_id)`.
  Es imposible, incluso para el backend, asociar una publicación de la organización B a una marca de la A.
- RLS filtra cada fila por membresía activa (`app.is_member`) y rol (`app.has_role`).

## Reglas de negocio en la base de datos

| Regla | Implementación |
| --- | --- |
| Siempre queda un propietario activo | trigger `memberships_last_owner` |
| Sólo owner/administrator/approver aprueban o programan | trigger `*_approval` |
| `publishing` / `published` sólo los asigna el motor | trigger `*_approval` |
| `approved_by` / `approved_at` automáticos | trigger `publications_approval` |
| El usuario no cambia `plan` ni `slug` de la organización | trigger `organizations_guard` |
| Interruptor de emergencia registra quién y cuándo | trigger `organizations_guard` |
| Zona horaria válida (IANA) | trigger `*_timezone` |
| Un trabajo de publicación activo por destino | índice único parcial `publication_jobs_one_active_publish` |
| No duplicar el mismo destino en una publicación | `unique nulls not distinct (publication_id, platform, social_account_id)` |
| No registrar dos veces la misma publicación externa | índice único `(platform, external_id)` |
| Auditoría inmutable | trigger `audit_logs_immutable` |
| Archivos nuevos sólo mediante `register_media_upload`; los datos técnicos sólo los escribe el sistema | trigger `media_assets_guard` |
| Estados de archivo permitidos al usuario: confirmar subida, archivar, restaurar | trigger `media_assets_guard` |
| Al confirmar la subida se encola el análisis técnico | trigger `media_assets_enqueue_probe` |
| No repetir el mismo trabajo (tipo + parámetros) mientras está en curso | índice único parcial `media_jobs_one_active` |
| Cuota de almacenamiento por organización (`organizations.storage_quota_bytes`, 1 GB por defecto) | `register_media_upload` (error `53400`) y worker |
| Storage: subir sólo a rutas registradas y pendientes de tu organización; borrar sólo owner/administrator | políticas `media_objects_*` |

## Funciones RPC

| Función | Uso |
| --- | --- |
| `create_organization(p_name, p_slug, p_timezone)` | Onboarding: crea la organización, la membresía de propietario y las 6 marcas con su perfil. En la etapa privada, una organización por usuario |
| `create_brand(p_org, p_name, p_slug, p_category, p_audience, p_languages)` | Crea marca + perfil en una transacción (respeta RLS) |
| `dashboard_metrics(p_org)` | Indicadores del dashboard (respeta RLS: devuelve ceros si no eres miembro). "Videos disponibles" cuenta sólo los listos |
| `register_media_upload(p_org, p_brand, p_kind, p_filename, p_mime, p_size, p_safe_name)` | Registra una subida pendiente (comprueba rol y cuota) y devuelve `asset_id` y `storage_path` |
| `reject_media_upload(p_asset, p_reason)` | Marca como fallida una subida pendiente que no superó la verificación del servidor |
| `connect_social_account(...)` / `disconnect_social_account(p_account)` | Alta (tokens ya cifrados) y baja de cuentas; sólo owner/administrator |
| `create_publication(p_org, p_brand, p_title, p_notes, p_source_asset, p_scheduled_at, p_targets)` | Publicación + destinos en una transacción (RLS) |
| `schedule_publication(p_publication, p_at)` | Programa o reprograma una publicación aprobada y crea los trabajos |
| `cancel_publication` · `retry_publication_target` · `mark_target_published` | Cancelar, reintentar un destino, registrar una publicación asistida |
| `ai_usage(p_org)` | Gasto de IA del mes en curso (zona horaria de la organización): presupuesto, gastado, nº de generaciones |
| `storage_usage(p_org)` | Uso de almacenamiento: cuota, bytes de originales y de versiones, por tipo y número de archivos |

## Marcas precargadas

| Posición | Marca | Estado | Notas |
| --- | --- | --- | --- |
| 1 | DOSSIER MAGNATE | active | Negro `#0A0A0A`, dorado mate `#C9A646`, blanco · ES/EN |
| 2 | TUKI STUDIO AI | active | `audience = kids` · restricciones de contenido infantil · ES/EN |
| 3 | SOUND LEGACY | active | Música personalizada · ES/EN |
| 4–6 | Marca 4, Marca 5, Marca 6 | pending_setup | Sin nombre definitivo hasta que lo autorices |

Los textos de perfil son un punto de partida editable desde **Marcas → (marca)**.

## Aplicar migraciones

```bash
# Con Supabase CLI enlazado a tu proyecto
npx supabase link --project-ref <ref>
npx supabase db push
```
Alternativa: pegar los archivos, en orden, en el SQL Editor del panel de Supabase.

## Pruebas

`pnpm test:db` crea un PostgreSQL temporal, carga un stub mínimo de Supabase
(`tests/database/supabase-stub.sql`: roles `anon`/`authenticated`/`service_role`, `auth.users`,
`auth.uid()`, tablas de Storage y los privilegios por defecto amplios que trae Supabase), aplica las
migraciones y ejecuta las pruebas de aislamiento, roles, aprobación, secretos, auditoría, idempotencia,
biblioteca y Storage (`tests/database`), además de las del worker con FFmpeg real (`tests/worker`).
Para usar otro servidor desechable: `TEST_DATABASE_URL=postgresql://… pnpm test:db`.

## Copias de seguridad

Ver [DEPLOYMENT.md](DEPLOYMENT.md#copias-de-seguridad).
