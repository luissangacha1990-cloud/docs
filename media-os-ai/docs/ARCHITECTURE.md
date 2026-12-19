# Arquitectura

## Visión general

```
                         ┌───────────────────────────────┐
 Navegador (móvil/PC) ──▶│  apps/web — Next.js 16        │
                         │  · proxy.ts: refresca sesión  │
                         │  · Server Components / Actions│
                         │  · @media-os/core (dominio)   │
                         └──────────────┬────────────────┘
                                        │ sesión del usuario (JWT)
                                        ▼
                         ┌───────────────────────────────┐
                         │  Supabase                     │
                         │  · Auth (registro desactivado)│
                         │  · PostgreSQL + RLS  ◀── autoridad de permisos
                         │  · Storage (bucket privado)   │
                         └──────────────┬────────────────┘
                                        │ service_role (sólo backend)
             ┌──────────────────────────┼──────────────────────────┐
             ▼                          ▼                          ▼
   motor de publicación        apps/worker (Fase 2)        n8n (Fase 5)
   (Fase 4)                    cola media_jobs + FFmpeg    workflows auxiliares
                               en segundo plano            (el estado crítico vive
                                                           en PostgreSQL)
```

## Decisiones (y por qué)

| Decisión | Motivo |
| --- | --- |
| **Monorepo pnpm** con `apps/*` y `packages/*` | Un único lugar para tipos y reglas compartidas entre web, worker y pruebas. |
| **Sin `apps/api` separado en la Fase 1** | Las Server Actions y Route Handlers de Next.js cubren el CRUD con la sesión del usuario. Separar una API ahora duplicaría autenticación y despliegue sin beneficio. El worker (Fase 4) será un proceso independiente porque ejecuta trabajos largos. *Adaptación consciente de la estructura propuesta.* |
| **RLS como autoridad** | Aunque haya un error en la interfaz o en una acción, PostgreSQL impide leer o escribir datos de otra organización o sin el rol necesario. Las pruebas `tests/database` lo verifican. |
| **FK compuestas `(id, organization_id)`** | Hacen imposible enlazar filas de organizaciones distintas a nivel de base de datos (multiempresa desde el diseño). |
| **Estados como `text + CHECK`** | Más fáciles de evolucionar que los ENUM de PostgreSQL. La lista coincide con `@media-os/core`. |
| **Supabase CLI (`supabase/migrations`)** en lugar de `database/migrations` | Es la convención que entienden `supabase db push` y `supabase db reset`. |
| **Next.js 16 con Cache Components** | Configuración por defecto de la versión actual. El marco del panel se prerenderiza y lo que depende de la sesión se transmite tras `<Suspense>` (carga percibida más rápida). |
| **Variables públicas leídas en ejecución** | `src/lib/env.ts` usa acceso dinámico, así la misma imagen Docker sirve para cualquier entorno. |
| **Sin ORM** | supabase-js + SQL explícito: menos dependencias, y las reglas críticas están en la propia base de datos. |

## Flujo de una petición autenticada

1. `src/proxy.ts` valida el JWT con `auth.getClaims()` y refresca cookies. Sin sesión → `/login?next=…`.
2. La página renderiza el marco estático y, dentro de `<Suspense>`, llama a `requireSession()`
   (`src/lib/auth.ts`): usuario + membresía activa + organización + rol. Sin organización → `/onboarding`.
3. Las consultas usan el cliente de servidor con la sesión del usuario → RLS filtra.
4. Las mutaciones son Server Actions: validación Zod → comprobación de rol (UX) → escritura (RLS decide) →
   `revalidatePath`.

## Módulos y estado

| Módulo | Estado |
| --- | --- |
| Autenticación, roles, organizaciones | ✅ Fase 1 |
| Dashboard (indicadores reales + actividad) | ✅ Fase 1 |
| Marcas y perfil editorial | ✅ Fase 1 |
| Configuración, autonomía, interruptor de emergencia | ✅ Fase 1 (se guarda; el motor lo aplicará en la Fase 4) |
| Esquema de datos de todos los módulos | ✅ Fase 1 (tablas creadas, sin interfaz aún) |
| Biblioteca multimedia, Video Studio | ✅ Fase 2 |
| IA editorial, control de costos, MFA, CSP | ✅ Fase 3 (IA real pendiente de tu clave) |
| OAuth, YouTube, motor de publicación, calendario | ✅ Fase 4 (YouTube real pendiente de tu proyecto de Google) |
| n8n, alertas, reportes | Fase 5 |
| Analytics, Revenue Center | Fase 6 |
| SaaS multiempresa | Fase 7 |

## Biblioteca multimedia y procesamiento (Fase 2)

```
Navegador ──1. requestUpload (Server Action)──▶ valida extensión/tamaño, register_media_upload (RLS + cuota),
                                                createSignedUploadUrl  ──▶ URL firmada
          ──2. PUT directo a Storage (con progreso; el archivo no pasa por el servidor web)
          ──3. completeUpload ──▶ comprueba tamaño y firma binaria (primeros 4 KB) → estado "uploaded"
                                   └─ trigger SQL encola el trabajo "probe"
apps/worker ──▶ reclama media_jobs (FOR UPDATE SKIP LOCKED) → descarga a /work → FFprobe/FFmpeg →
                sube el resultado → actualiza media_assets / media_variants → notificación si falla
```

- **Paquetes:** `packages/media-processing` (constructores de argumentos puros + ejecución con `spawn` sin shell,
  probados con FFmpeg real) y `apps/worker` (cola, almacenamiento y lógica de cada trabajo).
- **Tipos de trabajo:** `probe` (checksum, metadatos, validación del contenedor, duplicados), `poster`,
  `variant`, `compress`, `convert`, `subtitles` (producen `media_variants`) y `thumbnail`, `extract_audio`,
  `clip` (producen archivos nuevos con `source_asset_id`, que se analizan igual que una subida).
- **Sin deformar:** se escala conservando la proporción y después se recorta al centro (`fill`) o se completa
  con el propio video desenfocado (`fit`); siempre `setsar=1`. H.264/AAC/yuv420p/faststart.
- **Fiabilidad:** reintentos (30 s, 2 min, 8 min) sólo para errores transitorios; archivos inválidos o
  parámetros incorrectos fallan sin reintento. Trabajos `running` con bloqueo de más de 3 h vuelven a la cola.
  Índice único para no repetir el mismo trabajo en curso. El worker termina el trabajo actual antes de parar.
- **Por qué PostgreSQL y no Redis/BullMQ:** con el volumen de una operación privada la cola en PostgreSQL es
  suficiente, transaccional y no añade servicios.

## Motor de publicación (Fase 4)

Flujo: **Crear publicación** (borrador con un destino por red) → enviar a revisión → aprobar (owner,
administrator o approver; un editor no puede autoaprobarse) → programar (`schedule_publication` crea un
trabajo por destino) → el worker publica a la hora indicada → estado agregado y notificación.
Instagram, Facebook y TikTok pasan a «Requiere acción manual» con archivo y textos listos; el usuario
publica desde la app oficial y lo marca como publicado con el enlace.

- Cada `publication_target` (una plataforma/cuenta) tiene su estado independiente.
- El worker reclama trabajos con `SELECT … FOR UPDATE SKIP LOCKED` sobre `publication_jobs`
  (`status = 'queued' AND run_at <= now()`), respetando `organizations.automations_paused`.
- Idempotencia: `publication_targets.idempotency_key` único + índice que impide dos trabajos de publicación
  activos para el mismo destino + `(platform, external_id)` único. Un destino `published` nunca se reintenta.
- Reintentos con espera progresiva (`retryDelayMs`), máximo `max_attempts`. Tokens caducados → estado
  `manual_action_required` y alerta.
- Recuperación tras reinicio: un trabajo `running` abandonado **no** vuelve a la cola (la subida pudo
  completarse): pasa a «Requiere acción manual». Lo mismo si el registro muestra una subida empezada y no
  terminada.
- `PUBLISH_MODE=simulate` (defecto) usa un adaptador que no contacta con ninguna red.
- Redis/BullMQ sólo si el volumen lo justifica; PostgreSQL basta para el uso privado inicial.
