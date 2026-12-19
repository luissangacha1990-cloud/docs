# Integraciones sociales

> Estado (Fase 4): **YouTube implementado** (OAuth + subida con `videos.insert`), probado con respuestas
> simuladas: **todavía no se ha probado contra Google real** porque necesita tu proyecto de Google Cloud.
> Instagram, Facebook y TikTok funcionan en **publicación asistida**. Requisitos verificados en la
> documentación oficial (consulta del 19-12-2026); se volverán a comprobar antes de cada conector.

## Activar YouTube (pasos para el propietario)

1. En https://console.cloud.google.com crea un proyecto (p. ej. «MEDIA OS AI»).
2. «APIs y servicios» → «Biblioteca» → activa **YouTube Data API v3**.
3. «Pantalla de consentimiento de OAuth»: tipo *Externo*, añade tu email como **usuario de prueba**
   (mientras la app esté en modo prueba, sólo los usuarios de prueba pueden conectar y el refresh token
   caduca a los 7 días: habrá que reconectar; para evitarlo, publica la app y solicita la verificación).
4. «Credenciales» → «Crear credenciales» → «ID de cliente de OAuth» → *Aplicación web*. En
   «URI de redireccionamiento autorizados» pon `APP_URL/api/integrations/youtube/callback`
   (en local: `http://localhost:3000/api/integrations/youtube/callback`).
5. En el archivo de entorno **del servidor** (nunca en el chat ni en Git) añade `APP_URL`,
   `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` y `TOKEN_ENCRYPTION_KEY` (`openssl rand -base64 32`).
   El worker necesita las mismas `GOOGLE_*` y `TOKEN_ENCRYPTION_KEY`.
6. En la app: **Distribución** → «Conectar un canal de YouTube» → elige la marca y autoriza.
7. Prueba primero con `PUBLISH_MODE=simulate` (por defecto). Cuando quieras subir de verdad, pon
   `PUBLISH_MODE=live` en el worker y empieza con visibilidad **Privado**.

Detalles de la implementación:
- Scopes mínimos: `youtube.upload` y `youtube.readonly` (leer el canal). OAuth con PKCE y `state` en cookie
  `httpOnly`; `access_type=offline` para obtener el refresh token.
- Tokens cifrados con AES-256-GCM antes de llegar a la base de datos; la tabla de credenciales no es
  legible por ningún usuario. Al desconectar se borran y se revoca el acceso en Google.
- Subida reanudable en dos pasos (`uploadType=resumable`). Si el worker se interrumpe a mitad de una subida,
  **no la repite solo** (podría duplicar el video): queda en «Requiere acción manual» para que compruebes
  YouTube Studio y reintentes.
- La programación la hace el propio worker a la hora indicada (no se usa `status.publishAt`).
- Pendiente: miniatura personalizada (`thumbnails.set`), listas de reproducción y elegir canal cuando una
  cuenta de Google tiene varios (hoy se conecta el primero que devuelve la API).

Reglas: sólo APIs oficiales, OAuth, nada que evada restricciones o suplante usuarios. Si una plataforma
exige revisión/auditoría que aún no se tiene, el sistema usará **publicación asistida**: prepara el
archivo y los textos, y el propietario publica manualmente (estado `manual_action_required`).

## YouTube (prioridad del MVP)

- API: YouTube Data API v3 (`videos.insert`, `thumbnails.set`, `videos.update`) + YouTube Analytics API.
- Auth: OAuth 2.0 de Google con un proyecto en Google Cloud.
- **Cuota:** 10.000 unidades/día por proyecto por defecto; se reinicia a medianoche (hora del Pacífico).
  La calculadora oficial indica que `videos.insert` es de las operaciones más costosas (la página muestra
  1600 unidades, aunque otras páginas de referencia dan cifras distintas): **verificar en la consola de
  Google Cloud** antes de estimar cuántas subidas diarias caben.
- **Proyectos no verificados:** los videos subidos con proyectos creados después del 28-07-2020 que no
  han pasado la auditoría de cumplimiento quedan **restringidos a privado**. Para publicar públicamente
  hay que solicitar la auditoría (formulario *YouTube API Services – Audit and Quota Extension*).
- Programación: la API permite subir como `private` con `status.publishAt`; MEDIA OS AI programa desde el worker.
- Contenido infantil: `status.selfDeclaredMadeForKids` (obligatorio declararlo para TUKI STUDIO AI).
- Credenciales necesarias: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `APP_URL` (de la que sale la URI de redirección); pantalla
  de consentimiento OAuth (los scopes sensibles requieren verificación de Google).

Fuentes: [calculadora de cuota](https://developers.google.com/youtube/v3/determine_quota_cost) ·
[videos.insert](https://developers.google.com/youtube/v3/docs/videos/insert) ·
[auditorías de cuota y cumplimiento](https://developers.google.com/youtube/v3/guides/quota_and_compliance_audits)

## Instagram (Meta)

- API: Instagram Platform – Content Publishing (contenedores de medios + `media_publish`).
- Requiere cuenta **profesional** (Business o Creator) y el permiso `instagram_content_publish`
  (App Review de Meta para uso en producción).
- Los videos de feed se publican como **Reels**. Carruseles soportados (cuentan como una publicación).
- **Límites (doc. oficial actual):** 50 publicaciones por API en 24 h móviles por cuenta; 400 contenedores
  en 24 h. Consultable en `GET /<IG_ID>/content_publishing_limit`. (Fuentes antiguas citan 25 o 100.)
- El archivo debe estar en una URL pública accesible por Meta en el momento de publicar → URL firmada
  temporal desde Storage (Fase 2).

Fuentes: [Content Publishing](https://developers.facebook.com/docs/instagram-platform/content-publishing/) ·
[content_publishing_limit](https://developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/ig-user/content_publishing_limit)

## Facebook (Páginas)

- API: Graph API (videos y Reels de Página). Requiere una app de Meta, permisos de páginas
  (p. ej. `pages_manage_posts`, `pages_read_engagement`) y App Review.
- Se verificarán endpoints y permisos exactos al iniciar el conector.

## TikTok

- API: Content Posting API (Direct Post o subida a borradores para que el usuario publique desde la app).
- **Clientes no auditados:** sólo pueden publicar en cuentas **privadas** (`SELF_ONLY`), con un máximo de
  5 usuarios publicando en 24 h; las cuentas deben estar en privado al publicar.
- Para publicar públicamente hay que superar la **auditoría** de TikTok, que revisa la experiencia de
  publicación (entre otras cosas: mostrar al usuario la configuración de privacidad y su consentimiento).
- Existe además un límite diario de creadores activos por cliente según la estimación de uso del formulario.
- Mientras no haya auditoría: modo asistido (borrador / publicación manual).

Fuentes: [Direct Post](https://developers.tiktok.com/doc/content-posting-api-reference-direct-post) ·
[Content Sharing Guidelines](https://developers.tiktok.com/doc/content-sharing-guidelines) ·
[Get started](https://developers.tiktok.com/doc/content-posting-api-get-started)

## Matriz de viabilidad inicial

| Plataforma | Publicación automática pública | Requisito bloqueante | Plan |
| --- | --- | --- | --- |
| YouTube | Tras la auditoría de Google | Auditoría de cumplimiento (si no, videos privados) | MVP: conector completo; probar con videos privados |
| Instagram | Tras App Review | Cuenta profesional + `instagram_content_publish` | Fase 4+: preparar App Review |
| Facebook | Tras App Review | Permisos de página | Fase 4+ |
| TikTok | Tras auditoría | Auditoría de TikTok | Modo asistido hasta auditar |

## Arquitectura de conectores (diseño)

```ts
interface SocialConnector {
  platform: Platform;
  getAuthorizationUrl(state: string): string;
  exchangeCode(code: string): Promise<TokenSet>;
  refresh(tokens: TokenSet): Promise<TokenSet>;
  publish(target: PublicationTarget, media: SignedMedia): Promise<{ externalId: string; url?: string }>;
  getStatus(externalId: string): Promise<RemoteStatus>;
  revoke(tokens: TokenSet): Promise<void>;
}
```
Cada conector tendrá un **adaptador simulado** para las pruebas: nunca se publica contenido real al probar.
