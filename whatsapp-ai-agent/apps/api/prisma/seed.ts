/**
 * Datos de DEMOSTRACIÓN. Todo lo creado aquí está marcado como DEMO y debe reemplazarse
 * por el catálogo, precios y políticas reales de la empresa antes de producción.
 */
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { randomBytes } from 'crypto';

const prisma = new PrismaClient();

const SONG_AGENT_INSTRUCTIONS = `Vendemos canciones personalizadas por encargo (letra y música originales a partir de la historia del cliente).

Tu objetivo: entender para quién y para qué es la canción, ayudar a elegir el paquete del catálogo y registrar el pedido con un brief completo.

Proceso:
1. Saluda con calidez y pregunta para quién es la canción y la ocasión.
2. Presenta los paquetes del catálogo (usa search_products) con su precio y plazo exactos.
3. Recoge el brief, de forma conversacional y sin interrogatorios: nombre de la persona, ocasión, género musical, emoción, idioma, historia y anécdotas, nombres o frases obligatorias, preferencia de voz y fecha en que la necesita.
4. Si la fecha que pide es menor que el plazo del paquete, dilo con honestidad; no prometas urgencias que no estén en el catálogo.
5. Muestra un resumen (paquete, precio, datos clave) y pide confirmación. Con un "sí" explícito, usa create_song_order.
6. Da el código de pedido y explica el siguiente paso de pago según la base de conocimiento (search_knowledge_base "formas de pago"). Un asesor verifica el pago; tú no confirmas pagos.

Tono: cercano, alegre y profesional. Celebra la ocasión sin exagerar.`;

async function main() {
  const plans = [
    { code: 'STARTER', name: 'Starter', maxWhatsAppNumbers: 1, maxUsers: 2, maxConversationsMo: 500, maxAiTokensMo: 5_000_000, features: ['inbox', 'agent'] },
    { code: 'PRO', name: 'Pro', maxWhatsAppNumbers: 1, maxUsers: 5, maxConversationsMo: 2_000, maxAiTokensMo: 20_000_000, features: ['inbox', 'agent', 'crm', 'rag', 'automations', 'memory', 'analytics_advanced'] },
    { code: 'BUSINESS', name: 'Business', maxWhatsAppNumbers: 3, maxUsers: 20, maxConversationsMo: 10_000, maxAiTokensMo: 100_000_000, features: ['inbox', 'agent', 'crm', 'rag', 'automations', 'memory', 'analytics_advanced', 'teams', 'integrations'] },
    { code: 'ENTERPRISE', name: 'Enterprise', maxWhatsAppNumbers: 50, maxUsers: 500, maxConversationsMo: 1_000_000, maxAiTokensMo: 2_000_000_000, features: ['inbox', 'agent', 'crm', 'rag', 'automations', 'memory', 'analytics_advanced', 'teams', 'integrations', 'multi_agent', 'priority_support'] },
  ];
  for (const p of plans) {
    // priceCents queda null: el precio comercial lo define el negocio, no el seed.
    await prisma.plan.upsert({ where: { code: p.code }, create: p, update: p });
  }
  const pro = await prisma.plan.findUniqueOrThrow({ where: { code: 'PRO' } });

  const tenant = await prisma.tenant.upsert({
    where: { slug: 'demo-canciones' },
    create: { name: 'Estudio de Canciones (DEMO)', slug: 'demo-canciones', planId: pro.id, timezone: 'America/Guayaquil' },
    update: {},
  });

  const email = process.env.SEED_OWNER_EMAIL ?? 'owner@demo.local';
  const password = process.env.SEED_OWNER_PASSWORD ?? randomBytes(9).toString('base64url');
  const existing = await prisma.user.findUnique({ where: { email } });
  const user =
    existing ??
    (await prisma.user.create({
      data: { email, name: 'Propietario Demo', passwordHash: await argon2.hash(password, { type: argon2.argon2id }) },
    }));
  await prisma.membership.upsert({
    where: { userId_tenantId: { userId: user.id, tenantId: tenant.id } },
    create: { userId: user.id, tenantId: tenant.id, role: 'OWNER' },
    update: {},
  });

  const demoProducts = [
    { sku: 'DEMO-BASICA', name: '[DEMO] Canción Básica', description: 'Canción personalizada de 1 estrofa y coro, voz y guitarra. DATO DE EJEMPLO: reemplazar.', priceCents: 1000, deliveryDays: 5 },
    { sku: 'DEMO-COMPLETA', name: '[DEMO] Canción Completa', description: 'Canción personalizada completa (2 estrofas, coro, puente) con producción musical. DATO DE EJEMPLO: reemplazar.', priceCents: 2000, deliveryDays: 7 },
  ];
  for (const p of demoProducts) {
    await prisma.product.upsert({
      where: { tenantId_sku: { tenantId: tenant.id, sku: p.sku } },
      create: { ...p, tenantId: tenant.id, currency: 'USD', attributes: { demo: true } },
      update: {},
    });
  }

  const allTools = [
    'search_products', 'get_product_details', 'check_inventory', 'calculate_price', 'create_song_order', 'get_order_status',
    'create_lead', 'update_lead', 'get_customer_history', 'remember_customer_fact', 'generate_followup_task',
    'check_availability', 'schedule_appointment', 'cancel_appointment', 'search_knowledge_base',
    'create_support_ticket', 'register_complaint', 'transfer_to_human',
  ];
  const agent = await prisma.agentProfile.findFirst({ where: { tenantId: tenant.id, isDefault: true } });
  if (!agent) {
    await prisma.agentProfile.create({
      data: { tenantId: tenant.id, name: 'Asistente de pedidos de canciones', isDefault: true, instructions: SONG_AGENT_INSTRUCTIONS, enabledTools: allTools, effort: 'low' },
    });
  }

  const hasDoc = await prisma.knowledgeDocument.findFirst({ where: { tenantId: tenant.id } });
  if (!hasDoc) {
    const doc = await prisma.knowledgeDocument.create({ data: { tenantId: tenant.id, title: '[DEMO] Preguntas frecuentes', mimeType: 'text/plain', contentHash: 'seed', status: 'INDEXED' } });
    const faqs = [
      'Formas de pago (DEMO, reemplazar): transferencia bancaria. Los datos bancarios los envía un asesor después de registrar el pedido. El pedido entra en producción cuando el pago es verificado por el equipo.',
      'Revisiones (DEMO, reemplazar): cada canción incluye una ronda de ajustes de letra antes de la grabación final.',
      'Entrega (DEMO, reemplazar): la canción se entrega por WhatsApp en formato MP3. El plazo cuenta desde la verificación del pago.',
    ];
    for (let i = 0; i < faqs.length; i++) {
      await prisma.knowledgeChunk.create({ data: { tenantId: tenant.id, documentId: doc.id, idx: i, content: faqs[i] } });
    }
  }

  const welcome = await prisma.automation.findFirst({ where: { tenantId: tenant.id, name: 'Aviso fuera de horario (DEMO)' } });
  if (!welcome) {
    await prisma.automation.create({
      data: {
        tenantId: tenant.id,
        name: 'Aviso fuera de horario (DEMO)',
        trigger: 'conversation.created',
        conditions: { outsideActiveHours: true },
        activeHours: { from: '09:00', to: '18:00', days: [1, 2, 3, 4, 5] },
        actions: [{ type: 'add_tag', tag: 'fuera_de_horario' }],
        active: true,
        maxRunsPerContact: 1,
      },
    });
  }

  console.log(`Tenant demo: ${tenant.id}`);
  if (!existing) console.log(`Usuario propietario: ${email} / contraseña: ${password}  (cámbiala)`);
  else console.log(`Usuario propietario ya existía: ${email}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
