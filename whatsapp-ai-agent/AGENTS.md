# AGENTS.md — guía para agentes de código y colaboradores

## Mapa
- `apps/api` — NestJS. `src/main.ts` (HTTP), `src/worker.ts` (colas). Dominio en `src/modules/*`, utilidades en `src/common/*`. Prisma en `prisma/`.
- `apps/web` — Next.js (app router). Páginas en `src/app/(panel)/*`, cliente HTTP en `src/lib/api.ts`.
- Documentación en la raíz. Estado real del proyecto: `PROGRESS.md`.

## Comandos
```bash
cd apps/api
npm run typecheck          # tsc sin emitir
npm test                   # SIEMPRE así (runInBand): las suites comparten la BD waa_test y Redis db 1
npm run dev / dev:worker
cd apps/web && npm run build
```
Las pruebas necesitan PostgreSQL (con pgvector) y Redis locales; ver `test/setup-env.ts`.

## Reglas del proyecto
1. **Multiempresa**: toda consulta filtra por `tenantId` tomado del `AuthContext` o del contexto de la herramienta. Nunca de la entrada del cliente o del modelo. Añade una prueba de aislamiento si creas un endpoint de lectura.
2. **Nada de datos inventados**: precios, stock, plazos y políticas salen de la BD o de la base de conocimiento. Las herramientas devuelven errores honestos.
3. **Herramientas nuevas**: créalas con `defineTool` en `src/modules/tools/*.tools.ts`, esquema Zod con `.describe()`, `mutates`/`requiresConfirmation` cuando corresponda, y regístralas en `tool.registry.ts`. Se habilitan por agente (`AgentProfile.enabledTools`).
4. **Puertos**: el código de dominio depende de `LlmClient`, `WhatsAppGateway`, `EmbeddingsProvider`, `TranscriptionProvider`; las pruebas usan dobles (`test/harness.ts`). No llames a SDKs externos desde servicios de dominio.
5. **Caché de prompts**: no metas datos variables (fechas, nombres) en el prompt de sistema; van en `buildTurnContext` (mensaje `system` al final). El orden de herramientas es estable (ordenadas por nombre).
6. **Secretos**: nunca en el repo, en logs ni en respuestas de la API. Credenciales de Meta solo vía `WhatsAppAccountsService`.
7. **Auditoría**: acciones críticas → `AuditService.record` (nunca lanza).
8. **Idioma**: textos para clientes y panel en español; código e identificadores en inglés.
9. No declares algo como funcional sin prueba; actualiza `PROGRESS.md` y `CHANGELOG.md`.
