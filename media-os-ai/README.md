# MEDIA OS AI — Broadcast Control Center

Plataforma privada para gestionar, programar, producir y distribuir contenido
multimedia de varias marcas en YouTube, Instagram, Facebook y TikTok.

> **Estado: Fase 2 — Biblioteca multimedia y Video Studio (v0.2).** Funcionan:
> inicio de sesión, organización con las 6 marcas, dashboard, marcas y perfil
> editorial, configuración, y la **biblioteca multimedia** (subida segura con
> progreso, búsqueda y filtros, vista previa, metadatos, duplicados, cuota,
> archivo) con el **Video Studio** procesado en segundo plano por un worker con
> FFmpeg (versiones 16:9 / 9:16 / 1:1 / 4:5 sin deformar, clips, miniaturas,
> audio, compresión, conversión, subtítulos). El resto de módulos aparece en el
> menú marcado como **pendiente** con su fase.
> Plan completo: [docs/ROADMAP.md](docs/ROADMAP.md).

## Stack

| Capa | Tecnología |
| --- | --- |
| Web | Next.js 16 (App Router, Cache Components), React 19, TypeScript, Tailwind CSS 4 |
| Datos y auth | Supabase (PostgreSQL 17 + Auth), Row Level Security en todas las tablas |
| Dominio | `@media-os/core`: roles, estados de publicación, validaciones (Zod), fechas/zonas, reglas de archivos |
| Archivos | Supabase Storage (bucket privado, URLs firmadas) |
| Procesamiento | `apps/worker` + `@media-os/media-processing`: cola en PostgreSQL, FFmpeg/FFprobe |
| Pruebas | Vitest (unitarias y de base de datos contra PostgreSQL real), Playwright (interfaz) |
| Despliegue | Docker (Next.js standalone) en un VPS + Supabase gestionado |

## Estructura

```
media-os-ai/
├── apps/web/              Panel web (Next.js)
├── apps/worker/           Worker de procesamiento multimedia (cola media_jobs)
├── packages/core/         Dominio compartido (sin dependencias de framework)
├── packages/media-processing/  Operaciones FFmpeg/FFprobe (sin shell)
├── supabase/
│   ├── config.jsonc       Configuración local de Supabase CLI (registro desactivado)
│   └── migrations/        Migraciones SQL versionadas (esquema, RLS, funciones)
├── tests/database/        Pruebas de RLS, aislamiento, reglas de negocio y Storage
├── tests/worker/          Pruebas del worker (PostgreSQL + FFmpeg reales)
├── scripts/               test-db.sh, create-owner.mjs
├── infrastructure/docker/ Dockerfiles de producción (web y worker)
├── docs/                  Documentación (español)
├── docker-compose.yml
└── .env.example
```

Las carpetas `apps/api`, `integrations/*` y `automation/n8n` de la
especificación se crearán en las fases que las necesitan (4 y 5) para no
mantener código vacío. Ver [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Puesta en marcha (desarrollo)

> ¿Sin experiencia técnica? Sigue la guía paso a paso [`docs/INSTALACION-LOCAL.md`](docs/INSTALACION-LOCAL.md).
> Atajo: `pnpm install && pnpm setup:local && pnpm dev`.

Requisitos: Node.js 22+, pnpm 10, un proyecto de Supabase (gratuito sirve) y
FFmpeg para el worker.

```bash
pnpm install
cp .env.example apps/web/.env.local        # rellena las variables de Supabase
# Aplica supabase/migrations en tu proyecto (ver docs/DEPLOYMENT.md)
SUPABASE_URL=... SUPABASE_SECRET_KEY=... pnpm create-owner -- --email tu@email.com
pnpm dev                                    # http://localhost:3000
pnpm worker:build && DATABASE_URL=... SUPABASE_URL=... SUPABASE_SECRET_KEY=... pnpm worker:start
```

Al entrar por primera vez se pide el nombre de la organización y se crean
automáticamente DOSSIER MAGNATE, TUKI STUDIO AI, SOUND LEGACY y los espacios
Marca 4, 5 y 6.

## Comandos

| Comando | Qué hace |
| --- | --- |
| `pnpm dev` / `pnpm build` | Desarrollo / compilación de producción del panel |
| `pnpm lint` / `pnpm typecheck` | ESLint / comprobación de tipos en todos los paquetes |
| `pnpm test` | Pruebas unitarias del dominio y de las operaciones FFmpeg (requiere `ffmpeg`) |
| `pnpm test:db` | Pruebas de la base de datos y del worker (crea un PostgreSQL temporal; requiere `ffmpeg`) |
| `pnpm worker:build` / `pnpm worker:start` | Compila / arranca el worker de procesamiento |
| `pnpm test:e2e` | Pruebas de interfaz con Playwright (sin backend real; ejecutar `pnpm build` antes) |
| `pnpm create-owner` | Crea la cuenta del propietario en Supabase Auth |

## Documentación

- [Arquitectura](docs/ARCHITECTURE.md) · [Base de datos](docs/DATABASE.md) · [Seguridad](docs/SECURITY.md)
- [Despliegue](docs/DEPLOYMENT.md) · [API interna](docs/API.md) · [Integraciones](docs/INTEGRATIONS.md)
- [Costos](docs/COSTS.md) · [Hoja de ruta](docs/ROADMAP.md)
