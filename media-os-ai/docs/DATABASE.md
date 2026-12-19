# Base de datos

PostgreSQL (Supabase, versión 17 en la configuración local). Migraciones en `supabase/migrations/`:

| Archivo | Contenido |
| --- | --- |
| `20261219000100_schema.sql` | Esquema `app` (funciones internas) y las 21 tablas, índices, restricciones y `updated_at` automático |
| `20261219000200_security.sql` | Privilegios explícitos, RLS y políticas, reglas de negocio en triggers |
| `20261219000300_functions.sql` | Perfil automático de usuario, auditoría, `create_organization`, `create_brand`, `dashboard_metrics` |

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
| `media_assets` | Archivos (video, imagen, audio, miniatura, subtítulo) con checksum para detectar duplicados |
| `media_variants` | Versiones por formato (16:9, 9:16, 1:1, 4:5) generadas con FFmpeg |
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

## Funciones RPC

| Función | Uso |
| --- | --- |
| `create_organization(p_name, p_slug, p_timezone)` | Onboarding: crea la organización, la membresía de propietario y las 6 marcas con su perfil. En la etapa privada, una organización por usuario |
| `create_brand(p_org, p_name, p_slug, p_category, p_audience, p_languages)` | Crea marca + perfil en una transacción (respeta RLS) |
| `dashboard_metrics(p_org)` | Indicadores del dashboard (respeta RLS: devuelve ceros si no eres miembro) |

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
Alternativa: pegar los tres archivos, en orden, en el SQL Editor del panel de Supabase.

## Pruebas

`pnpm test:db` crea un PostgreSQL temporal, carga un stub mínimo de Supabase
(`tests/database/supabase-stub.sql`: roles `anon`/`authenticated`/`service_role`, `auth.users`,
`auth.uid()`, y los privilegios por defecto amplios que trae Supabase), aplica las migraciones y
ejecuta 27 pruebas de aislamiento, roles, aprobación, secretos, auditoría e idempotencia.
Para usar otro servidor desechable: `TEST_DATABASE_URL=postgresql://… pnpm test:db`.

## Copias de seguridad

Ver [DEPLOYMENT.md](DEPLOYMENT.md#copias-de-seguridad).
