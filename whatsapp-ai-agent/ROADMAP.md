# Roadmap

Prioridades ordenadas por impacto en el negocio de canciones y por riesgo.

## Fase 2 — Validación en vivo (bloqueante para producción)
- [ ] Prueba de extremo a extremo con número real de Meta y clave real de Anthropic (lista en DEPLOYMENT.md §6).
- [ ] Ajustar prompts del agente con conversaciones reales (evaluación con un set de casos).
- [x] CI (GitHub Actions): typecheck, build y pruebas con PostgreSQL/Redis; build del panel.
- [ ] CI: build de imágenes Docker y humo Playwright.

## Fase 3 — Ciclo completo del pedido
- [x] **Entrega de la canción por WhatsApp**: subir el archivo al pedido, enviarlo como audio o documento y marcar `DELIVERED` (almacenamiento en disco/volumen).
- [x] Avisos al cliente en cambios de estado (pagado, en producción, cancelado) dentro de la ventana de 24 h.
- [ ] Avisos fuera de la ventana mediante plantillas aprobadas; textos de aviso editables por empresa.
- [ ] Revisiones de la canción (rondas incluidas según política) y encuesta de satisfacción.
- [ ] Integración opcional con pasarela de pago (Payphone, Kushki, Stripe…) con webhooks verificados; hoy el pago lo valida una persona.
- [ ] Adaptador S3 compatible del puerto `FileStorage` (necesario para varios servidores) y uso para media entrante y archivos de conocimiento.

## Fase 4 — Automatización y crecimiento
- [ ] Automatizaciones programadas (seguimientos, recordatorios de pago, reactivación) con plantillas y consentimiento.
- [ ] Gestión y sincronización de plantillas de Meta desde el panel.
- [ ] Atribución de ventas al agente basada en evidencia (pedido creado por herramienta + pago verificado).
- [ ] Filtros de analítica por agente/canal/producto, exportación CSV.

## Fase 5 — SaaS completo
- [ ] Registro de empresas, invitaciones de equipo, gestión de roles desde el panel.
- [ ] Panel de superadmin (empresas, planes, consumo).
- [ ] Facturación de planes (precios configurables; ninguno inventado).
- [ ] Secciones pendientes del panel: calendario de citas, equipo, integraciones, seguridad (sesiones, 2FA), facturación, múltiples agentes.
- [ ] Rate limiting por tenant; cuotas de mensajes salientes.

## Seguridad y operación
- [ ] Refresh token en cookie httpOnly vía BFF; CSP estricta en el panel; 2FA.
- [ ] Job de retención de datos configurable por empresa.
- [ ] OpenTelemetry (trazas webhook → cola → IA → envío) y métricas Prometheus.
- [ ] Panel de la cola de mensajes muertos con reintento manual.
- [ ] Opción de base de datos por tenant para clientes enterprise.
