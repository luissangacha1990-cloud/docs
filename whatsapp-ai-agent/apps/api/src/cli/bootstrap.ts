/**
 * Alta inicial en producción (sin datos de demostración):
 *   node dist/cli/bootstrap.js --tenant "Mi Estudio" --email yo@empresa.com --password '...' [--plan PRO] [--timezone America/Guayaquil]
 * Crea los planes (sin precio: lo define el negocio), la empresa, el propietario y un agente base.
 */
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';

const DEFAULT_TOOLS = [
  'search_products', 'get_product_details', 'check_inventory', 'calculate_price', 'create_song_order', 'get_order_status',
  'create_lead', 'update_lead', 'get_customer_history', 'remember_customer_fact', 'generate_followup_task',
  'check_availability', 'schedule_appointment', 'cancel_appointment', 'search_knowledge_base',
  'create_support_ticket', 'register_complaint', 'transfer_to_human',
];

export const PLANS = [
  { code: 'STARTER', name: 'Starter', maxWhatsAppNumbers: 1, maxUsers: 2, maxConversationsMo: 500, maxAiTokensMo: 5_000_000, features: ['inbox', 'agent'] },
  { code: 'PRO', name: 'Pro', maxWhatsAppNumbers: 1, maxUsers: 5, maxConversationsMo: 2_000, maxAiTokensMo: 20_000_000, features: ['inbox', 'agent', 'crm', 'rag', 'automations', 'memory', 'analytics_advanced'] },
  { code: 'BUSINESS', name: 'Business', maxWhatsAppNumbers: 3, maxUsers: 20, maxConversationsMo: 10_000, maxAiTokensMo: 100_000_000, features: ['inbox', 'agent', 'crm', 'rag', 'automations', 'memory', 'analytics_advanced', 'teams', 'integrations'] },
  { code: 'ENTERPRISE', name: 'Enterprise', maxWhatsAppNumbers: 50, maxUsers: 500, maxConversationsMo: 1_000_000, maxAiTokensMo: 2_000_000_000, features: ['inbox', 'agent', 'crm', 'rag', 'automations', 'memory', 'analytics_advanced', 'teams', 'integrations', 'multi_agent', 'priority_support'] },
];

function arg(name: string, fallback?: string): string {
  const i = process.argv.indexOf(`--${name}`);
  const v = i >= 0 ? process.argv[i + 1] : fallback;
  if (!v) {
    console.error(`Falta --${name}`);
    process.exit(1);
  }
  return v;
}

async function main() {
  const tenantName = arg('tenant');
  const email = arg('email').toLowerCase();
  const password = arg('password');
  const planCode = arg('plan', 'PRO');
  const timezone = arg('timezone', 'America/Guayaquil');
  if (password.length < 12) throw new Error('La contraseña debe tener al menos 12 caracteres');

  const prisma = new PrismaClient();
  try {
    for (const p of PLANS) await prisma.plan.upsert({ where: { code: p.code }, create: p, update: {} });
    const plan = await prisma.plan.findUniqueOrThrow({ where: { code: planCode } });
    const slug = tenantName.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'empresa';
    const tenant = await prisma.tenant.create({ data: { name: tenantName, slug: `${slug}-${Date.now().toString(36)}`, planId: plan.id, timezone } });
    const user =
      (await prisma.user.findUnique({ where: { email } })) ??
      (await prisma.user.create({ data: { email, name: email.split('@')[0], passwordHash: await argon2.hash(password, { type: argon2.argon2id }) } }));
    await prisma.membership.create({ data: { userId: user.id, tenantId: tenant.id, role: 'OWNER' } });
    await prisma.agentProfile.create({
      data: {
        tenantId: tenant.id,
        name: 'Asistente principal',
        isDefault: true,
        enabledTools: DEFAULT_TOOLS,
        instructions: 'Describe aquí tu negocio, tono, proceso de venta, formas de pago y políticas. Edita este texto desde Configuración → Agente de IA.',
      },
    });
    console.log(`Empresa creada: ${tenant.name} (${tenant.id}). Propietario: ${email}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
