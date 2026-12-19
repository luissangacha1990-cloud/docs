# MEDIA OS AI — Broadcast Control Center

Plataforma privada para gestionar, programar, producir y distribuir contenido
multimedia de varias marcas en YouTube, Instagram, Facebook y TikTok.

> **Estado: Fase 1 — Fundamentos (v0.1).** Funcionan: inicio de sesión,
> creación de la organización con las 6 marcas iniciales, dashboard con datos
> reales, gestión completa de marcas y su perfil editorial, configuración
> (zona horaria, nivel de autonomía, interruptor de emergencia). El resto de
> módulos aparece en el menú marcado como **pendiente** con su fase.
> Plan completo: [docs/ROADMAP.md](docs/ROADMAP.md).

## Stack

| Capa | Tecnología |
| --- | --- |
| Web | Next.js 16 (App Router, Cache Components), React 19, TypeScript, Tailwind CSS 4 |
| Datos y auth | Supabase (PostgreSQL 17 + Auth), Row Level Security en todas las tablas |
| Dominio | `@media-os/core`: roles, estados de publicación, validaciones (Zod), fechas/zonas |
| Pruebas | Vitest (unitarias y de base de datos contra PostgreSQL real), Playwright (interfaz) |
| Despliegue | Docker (Next.js standalone) en un VPS + Supabase gestionado |

## Estructura

```
media-os-ai/
├── apps/web/              Panel web (Next.js)
├── packages/core/         Dominio compartido (sin dependencias de framework)
├── supabase/
│   ├── config.jsonc       Configuración local de Supabase CLI (registro desactivado)
│   └── migrations/        Migraciones SQL versionadas (esquema, RLS, funciones)
├── tests/database/        Pruebas de RLS, aislamiento y reglas de negocio
├── scripts/               test-db.sh, create-owner.mjs
├── infrastructure/docker/ Dockerfile de producción
├── docs/                  Documentación (español)
├── docker-compose.yml
└── .env.example
```

Las carpetas `apps/api`, `apps/worker`, `integrations/*` y `automation/n8n`
de la especificación se crearán en las fases que las necesitan (2, 4 y 5) para
no mantener código vacío. Ver [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Puesta en marcha (desarrollo)

Requisitos: Node.js 22+, pnpm 10, un proyecto de Supabase (gratuito sirve).

```bash
pnpm install
cp .env.example apps/web/.env.local        # rellena las variables de Supabase
# Aplica supabase/migrations en tu proyecto (ver docs/DEPLOYMENT.md)
SUPABASE_URL=... SUPABASE_SECRET_KEY=... pnpm create-owner -- --email tu@email.com
pnpm dev                                    # http://localhost:3000
```

Al entrar por primera vez se pide el nombre de la organización y se crean
automáticamente DOSSIER MAGNATE, TUKI STUDIO AI, SOUND LEGACY y los espacios
Marca 4, 5 y 6.

## Comandos

| Comando | Qué hace |
| --- | --- |
| `pnpm dev` / `pnpm build` | Desarrollo / compilación de producción del panel |
| `pnpm lint` / `pnpm typecheck` | ESLint / comprobación de tipos en todos los paquetes |
| `pnpm test` | Pruebas unitarias del dominio |
| `pnpm test:db` | Pruebas de seguridad de la base de datos (crea un PostgreSQL temporal) |
| `pnpm test:e2e` | Pruebas de interfaz con Playwright (sin backend real; ejecutar `pnpm build` antes) |
| `pnpm create-owner` | Crea la cuenta del propietario en Supabase Auth |

## Documentación

- [Arquitectura](docs/ARCHITECTURE.md) · [Base de datos](docs/DATABASE.md) · [Seguridad](docs/SECURITY.md)
- [Despliegue](docs/DEPLOYMENT.md) · [API interna](docs/API.md) · [Integraciones](docs/INTEGRATIONS.md)
- [Costos](docs/COSTS.md) · [Hoja de ruta](docs/ROADMAP.md)
