import { randomBytes } from 'crypto';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { PrismaService } from '../../common/prisma/prisma.service';
import { confirmationField, defineTool, ToolDefinition } from './tool.types';

export const SongBriefSchema = z.object({
  recipient_name: z.string().min(1).max(120).describe('Para quién es la canción'),
  occasion: z.string().min(1).max(200).describe('Ocasión: cumpleaños, aniversario, boda, etc.'),
  genre: z.string().min(1).max(100).describe('Género o estilo musical'),
  mood: z.string().max(100).optional().describe('Emoción o tono: romántica, alegre, emotiva...'),
  language: z.string().max(50).optional().describe('Idioma de la letra'),
  story: z.string().min(1).max(3000).describe('Historia, anécdotas y detalles para la letra, en palabras del cliente'),
  must_include: z.string().max(1000).optional().describe('Nombres, frases o datos que deben aparecer'),
  voice_preference: z.string().max(100).optional().describe('Voz masculina, femenina, dúo, indiferente'),
  requested_deadline: z.string().max(100).optional().describe('Fecha en que el cliente la necesita, tal como la dijo'),
});

function orderCode(): string {
  return randomBytes(4).toString('hex').toUpperCase().slice(0, 6);
}

export type OrderCreatedHook = (ctx: { tenantId: string; contactId: string; conversationId: string }, orderCode: string) => Promise<unknown>;

export function orderTools(prisma: PrismaService, onOrderCreated?: OrderCreatedHook): ToolDefinition[] {
  return [
    defineTool({
      name: 'create_song_order',
      description:
        'Registra un pedido (p.ej. canción personalizada) con su brief creativo. Úsala solo cuando tengas los datos del brief, hayas mostrado el resumen con el precio del catálogo y el cliente haya confirmado explícitamente. El pedido queda pendiente de pago; el pago lo valida una persona.',
      schema: z.object({ sku: z.string().min(1).max(100), brief: SongBriefSchema, customer_confirmation_quote: confirmationField }),
      mutates: true,
      requiresConfirmation: true,
      async run(ctx, input) {
        const product = await prisma.product.findFirst({ where: { tenantId: ctx.tenantId, sku: input.sku, active: true } });
        if (!product) return { ok: false, error: 'Producto no encontrado o inactivo' };
        for (let attempt = 0; attempt < 5; attempt++) {
          try {
            const order = await prisma.order.create({
              data: {
                tenantId: ctx.tenantId,
                code: orderCode(),
                contactId: ctx.contactId,
                conversationId: ctx.conversationId,
                productId: product.id,
                status: 'PENDING_PAYMENT',
                amountCents: product.priceCents,
                currency: product.currency,
                brief: input.brief as Prisma.InputJsonValue,
                customerConfirmedAt: new Date(),
              },
            });
            await prisma.contact.update({ where: { id: ctx.contactId }, data: { stage: 'NEGOTIATION' } });
            if (onOrderCreated) await onOrderCreated(ctx, order.code);
            return {
              ok: true,
              data: {
                order_code: order.code,
                status: 'pendiente de pago',
                product: product.name,
                total: { amount: (order.amountCents / 100).toFixed(2), currency: order.currency },
                delivery_days_after_payment: product.deliveryDays,
                next_step: 'Indica al cliente cómo pagar según las instrucciones de la empresa. Un asesor verifica el pago.',
              },
            };
          } catch (err) {
            if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') continue;
            throw err;
          }
        }
        return { ok: false, error: 'No se pudo generar el código de pedido' };
      },
    }),
    defineTool({
      name: 'get_order_status',
      description: 'Consulta el estado de los pedidos de este cliente. Opcionalmente por código.',
      schema: z.object({ order_code: z.string().max(20).optional() }),
      mutates: false,
      async run(ctx, input) {
        const orders = await prisma.order.findMany({
          where: { tenantId: ctx.tenantId, contactId: ctx.contactId, ...(input.order_code ? { code: input.order_code.toUpperCase() } : {}) },
          include: { product: { select: { name: true } } },
          orderBy: { createdAt: 'desc' },
          take: 5,
        });
        if (!orders.length) return { ok: true, data: { orders: [], note: 'No hay pedidos registrados para este cliente' } };
        return {
          ok: true,
          data: {
            orders: orders.map((o) => ({ code: o.code, product: o.product.name, status: o.status, total: (o.amountCents / 100).toFixed(2), currency: o.currency, created_at: o.createdAt.toISOString() })),
          },
        };
      },
    }),
  ];
}
