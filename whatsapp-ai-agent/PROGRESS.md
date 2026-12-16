# Progreso

Última actualización: 2026-12-16 · Versión 0.1.0

## Estado global
**MVP funcional verificado localmente. NO listo para producción** hasta completar la validación en vivo con Meta y Anthropic (no había credenciales en el entorno de desarrollo).

## Verificado (con evidencia)
| Qué | Cómo |
|---|---|
| Typecheck API y pruebas | `tsc --noEmit` limpio; `npm test`: **9 suites, 46 pruebas pasando** |
| Escenarios exigidos | Información y precio desde catálogo · compra con confirmación real (y rechazo de confirmación inventada) · traspaso a humano y pausa de IA · respuesta manual y devolución a IA · ráfaga de mensajes → una respuesta · instrucciones maliciosas → herramienta denegada · cliente que vuelve tras 5 días · nota de voz · imagen · STOP/consentimiento · estados sin regresión · ventana de 24 h · error reintentable de Meta · sin clave de IA → traspaso · aislamiento entre empresas (3) · webhook duplicado y concurrente · lock por conversación · reutilización de refresh token · automatización `order.created` |
| Flujo real con workers | API + worker contra un servidor Graph simulado local: webhook firmado aceptado, firma mala 401, challenge de verificación, `markRead` y envío con el payload y token correctos |
| Panel | `next build` OK (10 rutas); recorrido Playwright de todas las páginas, respuesta en bandeja y modo oscuro sin errores de consola |
| Docker | Imágenes construidas, stack completo levantado (postgres, redis, migrate, api, worker, web), `/health/ready` OK, CLI de alta y login correctos |
| Copias de seguridad | Volcado con `--clean` y restauración sobre la BD existente verificados (datos e índices) |

## No verificado (requiere credenciales o red)
- Llamadas reales a **Meta WhatsApp Cloud API** (envío, media, plantillas, webhooks reales).
- Llamadas reales a **Anthropic** (calidad de respuestas, caché, fallbacks). El formato de petición sigue la documentación del SDK pero no se ha ejecutado contra la API.
- **Voyage** (embeddings) y **ElevenLabs** (transcripción).
- Imagen Docker final de la API con el paquete `openssl` (el entorno de desarrollo bloqueaba apt; se verificó una variante equivalente).
- Certificados HTTPS de Caddy (requiere dominio real).

## Datos DEMO
El seed crea la empresa "Estudio de Canciones (DEMO)" con productos `[DEMO]`, FAQ y una automatización de ejemplo, claramente marcados. **No son precios ni políticas reales.** En producción usa la CLI `bootstrap` y carga tus datos.

## Siguiente
Ver ROADMAP.md: validación en vivo → CI → entrega de la canción por WhatsApp (S3) → notificaciones de estado.
