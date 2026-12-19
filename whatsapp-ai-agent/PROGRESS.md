# Progreso

Última actualización: 2026-12-19 · Versión 0.3.0

## Estado global
**MVP funcional verificado localmente. NO listo para producción** hasta completar la validación en vivo con Meta y Anthropic (no había credenciales en el entorno de desarrollo).

## Verificado (con evidencia)
| Qué | Cómo |
|---|---|
| Typecheck API y pruebas | `tsc --noEmit` limpio; `npm test`: **12 suites, 62 pruebas pasando**; CI de GitHub Actions en verde (API: 56 pruebas con PostgreSQL+pgvector y Redis; panel: build) |
| Escenarios exigidos | Información y precio desde catálogo · compra con confirmación real (y rechazo de confirmación inventada) · traspaso a humano y pausa de IA · respuesta manual y devolución a IA · ráfaga de mensajes → una respuesta · instrucciones maliciosas → herramienta denegada · cliente que vuelve tras 5 días · nota de voz · imagen · STOP/consentimiento · estados sin regresión · ventana de 24 h · error reintentable de Meta · sin clave de IA → traspaso · aislamiento entre empresas (3) · webhook duplicado y concurrente · lock por conversación · reutilización de refresh token · automatización `order.created` · entrega de canción (audio/documento, sin pago → rechazo, ventana cerrada, reintento sin re-subir, aislamiento, reemplazo y supresión de archivos, fallo de BD sin huérfanos) · avisos de estado · sin reenvío si Meta ya aceptó · simulador (sin envío a WhatsApp, aislamiento, exclusión de métricas, reinicio, traspaso, sin clave, roles) |
| Flujo real con workers | API + worker contra un servidor Graph simulado local: webhook firmado aceptado, firma mala 401, challenge de verificación, `markRead` y envío con el payload y token correctos |
| Panel | `next build` OK (10 rutas); recorrido Playwright de todas las páginas, respuesta en bandeja y modo oscuro sin errores de consola |
| Docker | Imágenes construidas, stack completo levantado (postgres, redis, migrate, api, worker, web), `/health/ready` OK, CLI de alta y login correctos |
| Simulador en el navegador | Sin clave: aviso claro y traspaso sin respuestas inventadas. Con un servidor local que imita la forma de la API de Anthropic (solo prueba): mensaje → worker → herramienta `search_products` → respuesta en pantalla. **No es una prueba con Claude real** |
| Copias de seguridad | Volcado con `--clean` y restauración sobre la BD existente verificados (datos e índices); en Docker, copia y restauración de BD + archivos con el mismo hash SHA-256 |
| Entrega de canción | Navegador (Playwright) contra API y worker reales y un servidor Graph simulado: pago con aviso → subida del MP3 → entrega como audio; peticiones multipart `/media` y `/messages` con el formato documentado por Meta; volumen Docker escribible por el usuario sin privilegios |

## No verificado (requiere credenciales o red)
- Llamadas reales a **Meta WhatsApp Cloud API** (envío, media, plantillas, webhooks reales).
- Llamadas reales a **Anthropic** (calidad de respuestas, caché, fallbacks). El formato de petición sigue la documentación del SDK pero no se ha ejecutado contra la API. El entorno de desarrollo en la nube no permite guardar claves de Anthropic como secreto, así que esta prueba debe hacerse en tu servidor o tu computadora.
- **Voyage** (embeddings) y **ElevenLabs** (transcripción).
- Build completo de la imagen Docker final (la verificación usó una imagen derivada con el código nuevo; el entorno bloquea apt). Lo cubrirá el build de imágenes en CI (pendiente)
- Imagen Docker final de la API con el paquete `openssl` (el entorno de desarrollo bloqueaba apt; se verificó una variante equivalente).
- Certificados HTTPS de Caddy (requiere dominio real).

## Datos DEMO
El seed crea la empresa "Estudio de Canciones (DEMO)" con productos `[DEMO]`, FAQ y una automatización de ejemplo, claramente marcados. **No son precios ni políticas reales.** En producción usa la CLI `bootstrap` y carga tus datos.

## Siguiente
Ver ROADMAP.md: probar con Claude real en el simulador (en tu computadora o servidor) → validación con Meta → plantillas para avisos fuera de 24 h → adaptador S3 → automatizaciones programadas.
