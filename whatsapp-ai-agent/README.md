# WHATSAPP AI AGENT

Agente de inteligencia artificial para WhatsApp que atiende clientes, vende y **registra pedidos** (configurado inicialmente para un estudio de **canciones personalizadas**), con panel web, CRM, base de conocimiento, automatizaciones y supervisión humana. Diseñado como SaaS multiempresa.

- **Mensajería:** WhatsApp Business Platform **Cloud API oficial** de Meta (webhooks firmados). Nada de WhatsApp Web ni métodos no oficiales.
- **IA:** Anthropic API (Claude Opus 5.5 por defecto) con herramientas controladas por permisos.
- **Stack:** NestJS + TypeScript · Next.js + Tailwind · PostgreSQL + pgvector · Redis + BullMQ · Prisma · Docker.

> Estado: **MVP funcional verificado localmente** (62 pruebas automáticas + recorrido del panel con Playwright + stack Docker levantado). **No se ha probado aún con cuentas reales de Meta ni de Anthropic** porque no había credenciales: ver [PROGRESS.md](PROGRESS.md) y [ROADMAP.md](ROADMAP.md) antes de ir a producción.

## Qué hace hoy

| Área | Funciona |
|---|---|
| WhatsApp | Verificación de webhook, firma HMAC `X-Hub-Signature-256`, idempotencia, texto/imagen/documento/audio/botones, estados (enviado/entregado/leído/fallido), ventana de 24 h, plantillas, reintentos con backoff y cola de mensajes muertos |
| Agente IA | Bucle de herramientas con Claude, 18 herramientas con permisos por agente, confirmación verificada del cliente antes de crear pedidos/citas, traspaso a humano, contexto del cliente que vuelve, imágenes y PDF al modelo, agrupación de ráfagas de mensajes, un solo agente por conversación (lock en Redis) |
| Pedidos de canciones | Brief creativo (para quién, ocasión, género, historia, frases obligatorias, voz, fecha) → pedido "pendiente de pago" → una persona verifica el pago en el panel (con aviso opcional al cliente) → sube la canción y la **entrega por WhatsApp** como audio o documento |
| CRM | Contactos por empresa, pipeline de 8 etapas, intereses, etiquetas, notas, oportunidades, tickets, quejas, tareas, citas, consentimiento y baja (STOP/BAJA) |
| Conocimiento (RAG) | Subida de PDF/DOCX/TXT/MD/CSV/JSON, fragmentación, búsqueda vectorial (pgvector + Voyage) o léxica (PostgreSQL) si no hay clave de embeddings |
| Simulador | *Probar agente*: conversa con tu agente real desde el panel, sin WhatsApp; ves sus respuestas, las herramientas que usa y los pedidos de prueba, que no se mezclan con los reales |
| Supervisión humana | Bandeja de entrada, tomar conversación, respuesta manual (pausa a la IA), devolver a la IA, cerrar, motivo y resumen del traspaso |
| Automatizaciones | Disparadores por evento, condiciones de horario/zona horaria/texto, límites por contacto, historial |
| Panel | Dashboard con métricas reales, conversaciones, CRM, pedidos, productos, conocimiento, automatizaciones, configuración (números, agente, herramientas), modo claro/oscuro |
| SaaS | Multiempresa con aislamiento por `tenantId`, roles, planes y cuotas (conversaciones, tokens, números, usuarios), coste de IA por llamada |
| Seguridad | JWT + refresh rotatorio con detección de reutilización, argon2id, tokens de Meta cifrados AES-256-GCM, auditoría, rate limiting, Helmet |

## Inicio rápido (desarrollo local)

Requisitos: Node 22, PostgreSQL 16 con pgvector, Redis 7 (o Docker).

```bash
cd apps/api
cp ../../.env.example .env        # rellena DATABASE_URL, REDIS_URL, JWT_ACCESS_SECRET, ENCRYPTION_KEY
npm ci
npx prisma migrate deploy
SEED_OWNER_PASSWORD='UnaClaveSegura123' npm run seed   # datos DEMO (marcados como tales)
npm run dev            # API en http://localhost:3001 (Swagger: /docs)
npm run dev:worker     # en otra terminal: colas (entrada, IA, salida)

cd ../web
npm ci
NEXT_PUBLIC_API_URL=http://localhost:3001 npm run dev   # panel en http://localhost:3000
```

Con Docker: `cp .env.example .env` (rellena secretos) y `docker compose up --build`. Producción con HTTPS: [DEPLOYMENT.md](DEPLOYMENT.md).

## Lo que necesitas para ponerlo en marcha de verdad

1. **Clave de Anthropic** → `ANTHROPIC_API_KEY` (console.anthropic.com). Sin ella el sistema no inventa respuestas: pasa la conversación a una persona.
2. **App de Meta con WhatsApp** → Phone number ID, token permanente de System User y App secret. Se cargan en *Configuración → Conectar número*; el panel te da la URL del webhook y el verify token para pegarlos en Meta. Pasos detallados en [DEPLOYMENT.md](DEPLOYMENT.md#3-conectar-whatsapp-meta).
3. **Dominio con HTTPS** (Meta exige HTTPS para el webhook).
4. **Tu catálogo real** (paquetes de canción, precios, plazos) y tu **base de conocimiento** (formas de pago, revisiones, entregas). Los productos y textos del seed son **DEMO** y deben reemplazarse.
5. Opcional: `VOYAGE_API_KEY` (búsqueda semántica) y `ELEVENLABS_API_KEY` (transcribir notas de voz).

## Documentación

[ARCHITECTURE](ARCHITECTURE.md) · [DATABASE](DATABASE.md) · [API](API.md) · [SECURITY](SECURITY.md) · [DEPLOYMENT](DEPLOYMENT.md) · [ROADMAP](ROADMAP.md) · [CHANGELOG](CHANGELOG.md) · [AGENTS](AGENTS.md) · [PROGRESS](PROGRESS.md)

## Pruebas

```bash
cd apps/api && npm test          # unitarias + integración (requiere PostgreSQL y Redis locales; usa la BD waa_test y Redis db 1)
cd apps/web && node e2e/smoke.cjs ./screenshots   # humo del panel con Playwright (stack en marcha)
```
