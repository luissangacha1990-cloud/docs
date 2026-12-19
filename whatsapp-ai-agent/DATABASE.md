# Base de datos

PostgreSQL 16 + extensión **pgvector**. Esquema: `apps/api/prisma/schema.prisma`. Migraciones: `apps/api/prisma/migrations`.

## Reglas
- **Toda** tabla de negocio tiene `tenantId` y toda consulta filtra por él (también las SQL crudas de búsqueda vectorial/léxica). Las pruebas `tenant isolation` lo verifican.
- Dinero en **centavos enteros** (`priceCents`, `totalCents`) con `currency`; coste de IA en micro-USD (`costMicroUsd`).
- Secretos de Meta cifrados (`accessTokenEnc`, `appSecretEnc`, AES-256-GCM). Refresh tokens guardados solo como hash SHA-256.
- Idempotencia: `WebhookEvent.dedupeKey` y `Message.waMessageId` únicos.

## Entidades
| Grupo | Modelos |
|---|---|
| SaaS | `Plan` (código, precio configurable —nulo por defecto—, límites, features), `Tenant`, `User`, `Membership` (rol por tenant), `RefreshToken` (familia para detectar reutilización) |
| WhatsApp | `WhatsAppAccount` (phoneNumberId único global), `WebhookEvent` (bitácora + estado + intentos) |
| Conversación | `Contact` (waId por tenant, `isSandbox` para el cliente ficticio del simulador, etapa, etiquetas, intereses, consentimiento, baja), `ContactMemory` (hechos clave/valor con origen), `Conversation` (OPEN/HANDOFF/CLOSED, `isSandbox`, `whatsappAccountId` nulo solo en el simulador, `aiPaused`, asignado, motivo de traspaso, `lastInboundAt` para la ventana de 24 h), `Message` (dirección, emisor CONTACT/AI/HUMAN/SYSTEM, tipo, estado, metadata con `waTimestamp`, media, transcripción) |
| IA | `AgentProfile` (instrucciones, modelo, effort, herramientas), `AiUsage` (tokens, caché, coste, latencia), `ToolExecution` (entrada, resultado, error, duración) |
| Negocio | `Product`, `Order` (código, brief JSON, estado DRAFT→PENDING_PAYMENT→PAID→IN_PRODUCTION→DELIVERED/CANCELLED, `customerConfirmedAt`, archivo entregable `deliverableKey/Name/Mime/Size`, `deliveredAt`), `Opportunity`, `Appointment`, `Ticket` (SUPPORT/COMPLAINT), `Task` |
| Conocimiento | `KnowledgeDocument`, `KnowledgeChunk` (`embedding vector(1024)`) |
| Automatización | `Automation`, `AutomationRun` |
| Cumplimiento | `AuditLog` (actor, acción, entidad, metadatos, IP) |

## Archivos
Los archivos entregables (canciones) **no** se guardan en la base: van al almacenamiento de archivos (`STORAGE_DIR`; en Docker el volumen `files` montado en `/app/storage`) con la clave `tenants/<tenantId>/orders/<orderId>/<aleatorio>-<nombre>`. La base guarda solo la clave y los metadatos. `deploy/backup.sh` copia ambos.

## Índices especiales (migración `search_indexes`)
- `KnowledgeChunk_embedding_idx`: HNSW `vector_cosine_ops`.
- `KnowledgeChunk_fts_idx`: GIN sobre `to_tsvector('simple', content)` (búsqueda léxica sin depender del idioma).

## Operación
```bash
npx prisma migrate deploy      # aplicar migraciones (producción: servicio "migrate" de docker compose)
npx prisma migrate dev --name x   # crear migración en desarrollo
npm run seed                   # datos DEMO (nunca en producción)
node dist/cli/bootstrap.js ... # alta de la primera empresa real (ver DEPLOYMENT.md)
```
Copias de seguridad: `deploy/backup.sh` / `deploy/restore.sh`.

## Retención
Hoy no hay borrado automático por antigüedad: los mensajes se conservan hasta que se elimina el contacto (`DELETE /contacts/:id` borra contacto, conversaciones, mensajes, memorias, pedidos y sus archivos entregables). Un job de retención configurable está en el ROADMAP.
