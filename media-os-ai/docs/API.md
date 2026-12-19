# API interna

No hay una API REST propia: el panel usa **Server Actions** y **funciones RPC** de PostgreSQL
a través de Supabase, siempre con la sesión del usuario (RLS aplicado). Esto evita exponer endpoints que
habría que proteger por separado.

## Rutas HTTP

| Método | Ruta | Descripción |
| --- | --- | --- |
| `POST` | `/auth/signout` | Cierra la sesión y redirige a `/login` (303) |
| `GET` | `/library/<id>/download[?variant=<id>]` | Comprueba sesión y permisos (RLS) y redirige (303) a una URL firmada de 5 min con nombre de descarga |

## Rutas de integración (Fase 4)

| Ruta | Rol | Descripción |
| --- | --- | --- |
| `GET /api/integrations/youtube/connect?brand=<uuid>` | owner, administrator | Inicia el OAuth de Google (PKCE + state) |
| `GET /api/integrations/youtube/callback` | sesión iniciada | Canjea el código, cifra tokens, `connect_social_account`; vuelve a `/distribution?yt=<resultado>` |

## Server Actions

| Acción | Archivo | Rol requerido | Entrada (FormData) |
| --- | --- | --- | --- |
| `signIn` | `app/login/actions.ts` | — | `email`, `password`, `next?` |
| `createOrganization` | `app/onboarding/actions.ts` | usuario autenticado sin organización | `name`, `slug`, `timezone` |
| `createBrand` | `app/(app)/brands/actions.ts` | owner, administrator | `name`, `slug`, `category?`, `audience`, `languages[]` |
| `updateBrand` | `app/(app)/brands/actions.ts` | owner, administrator | datos de marca + perfil editorial |
| `updateOrganization` | `app/(app)/settings/actions.ts` | owner, administrator | `name`, `timezone`, `autonomy_level` |
| `setAutomationsPaused` | `app/(app)/settings/actions.ts` | owner, administrator | `paused` (`true`/`false`) |
| `requestUpload` | `app/(app)/library/actions.ts` | owner, administrator, editor | `{ brandId, kind, filename, size }` → `{ assetId, signedUrl, mime, apiKey }` |
| `completeUpload` | `app/(app)/library/actions.ts` | owner, administrator, editor | `assetId` (verifica tamaño y firma) |
| `updateMetadata` | `app/(app)/library/actions.ts` | owner, administrator, editor | `title`, `description`, `tags` |
| `setArchived` | `app/(app)/library/actions.ts` | owner, administrator, editor | (ligada a `assetId` y `archived`) |
| `deleteAsset` | `app/(app)/library/actions.ts` | owner, administrator | `confirm=on` |
| `enqueueJob` | `app/(app)/library/actions.ts` | owner, administrator, editor | parámetros según el tipo (`mediaJobParamsSchemas`) |
| `generatePackAction` | `app/(app)/ai/actions.ts` | owner, administrator, editor | `brand_id`, `platform`, `language`, `context` |
| `translateAction` | `app/(app)/ai/actions.ts` | owner, administrator, editor | `brand_id`, `target` (`es`/`en`), `text` |
| `updateAiBudget` | `app/(app)/ai/actions.ts` | owner, administrator | `ai_monthly_budget_usd` (USD/mes) |
| `proposeShortsAction` | `app/(app)/ai/actions.ts` | owner, administrator, editor | (ligada a `assetId`) `subtitle_asset_id`, `max_segments` (1–10) |
| `verifyMfa` | `app/mfa/actions.ts` | usuario con factor TOTP | `code`, `next?` |
| `startTotpEnroll` / `confirmTotpEnroll` | `app/(app)/settings/security-actions.ts` | usuario autenticado | — / `factorId`, `code` |
| `createPublicationAction` | `app/(app)/publish/actions.ts` | owner, administrator, editor | `brand_id`, `source_asset_id`, `title`, `notes?`, `scheduled_local?`, `platforms[]`, `<red>_title/_description/_hashtags`, `youtube_account/_privacy/_category_id/_made_for_kids` |
| `setPublicationStatus` | `app/(app)/publish/actions.ts` | editor (revisión/borrador), approver (aprobar) | (ligada a `id`, `status`) |
| `schedulePublicationAction` | `app/(app)/publish/actions.ts` | owner, administrator, approver | `scheduled_local` o `when=now` |
| `cancelPublicationAction` / `retryTargetAction` / `markPublishedAction` | `app/(app)/publish/actions.ts` | según RPC | — / — / `url` |
| `disconnectAccountAction` | `app/(app)/distribution/actions.ts` | owner, administrator | (ligada a la cuenta) |
| `addCalendarEntry` / `deleteCalendarEntry` | `app/(app)/calendar/actions.ts` | owner, administrator, editor | `title`, `date`, `time?`, `kind`, `brand_id?` |
| `removeTotpFactor` | `app/(app)/settings/security-actions.ts` | usuario con sesión `aal2` | (ligada a `factorId`) |

Todas devuelven `FormState`:

```ts
interface FormState {
  ok: boolean;
  message?: string;                                   // mensaje general
  fieldErrors?: Record<string, string[] | undefined>; // errores por campo (Zod)
}
```

## RPC de PostgreSQL

Ver [DATABASE.md](DATABASE.md#funciones-rpc). Ejemplo desde el servidor:

```ts
const { data } = await supabase.rpc("dashboard_metrics", { p_org: organizationId });
```

## Próximas APIs (planificadas)

| Fase | Endpoint | Propósito |
| --- | --- | --- |
| 5 | `POST /api/webhooks/n8n` | Entrada de n8n con firma HMAC |

Se documentarán con su contrato exacto cuando se implementen.
