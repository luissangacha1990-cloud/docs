# API interna

No hay una API REST propia: el panel usa **Server Actions** y **funciones RPC** de PostgreSQL
a través de Supabase, siempre con la sesión del usuario (RLS aplicado). Esto evita exponer endpoints que
habría que proteger por separado.

## Rutas HTTP

| Método | Ruta | Descripción |
| --- | --- | --- |
| `POST` | `/auth/signout` | Cierra la sesión y redirige a `/login` (303) |
| `GET` | `/library/<id>/download[?variant=<id>]` | Comprueba sesión y permisos (RLS) y redirige (303) a una URL firmada de 5 min con nombre de descarga |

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
| 4 | `GET /api/integrations/youtube/connect` · `/callback` | OAuth 2.0 de Google |
| 4 | Worker (proceso aparte) | Ejecución de `publication_jobs` |
| 5 | `POST /api/webhooks/n8n` | Entrada de n8n con firma HMAC |

Se documentarán con su contrato exacto cuando se implementen.
