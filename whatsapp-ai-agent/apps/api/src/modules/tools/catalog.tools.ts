import { z } from 'zod';
import { PrismaService } from '../../common/prisma/prisma.service';
import { defineTool, ToolDefinition } from './tool.types';

const money = (cents: number, currency: string) => ({ amount: (cents / 100).toFixed(2), currency });

export function catalogTools(prisma: PrismaService): ToolDefinition[] {
  return [
    defineTool({
      name: 'search_products',
      description: 'Busca en el catálogo oficial de la empresa (productos, paquetes o servicios activos). Sin query devuelve todo el catálogo activo.',
      schema: z.object({ query: z.string().max(200).optional().describe('Texto a buscar en nombre o descripción') }),
      mutates: false,
      async run(ctx, input) {
        const products = await prisma.product.findMany({
          where: {
            tenantId: ctx.tenantId,
            active: true,
            ...(input.query
              ? { OR: [{ name: { contains: input.query, mode: 'insensitive' } }, { description: { contains: input.query, mode: 'insensitive' } }] }
              : {}),
          },
          orderBy: { priceCents: 'asc' },
          take: 20,
        });
        return {
          ok: true,
          data: products.map((p) => ({ sku: p.sku, name: p.name, description: p.description, price: money(p.priceCents, p.currency), delivery_days: p.deliveryDays })),
        };
      },
    }),
    defineTool({
      name: 'get_product_details',
      description: 'Detalle completo de un producto por su SKU (precio, plazo, características).',
      schema: z.object({ sku: z.string().min(1).max(100) }),
      mutates: false,
      async run(ctx, input) {
        const p = await prisma.product.findFirst({ where: { tenantId: ctx.tenantId, sku: input.sku, active: true } });
        if (!p) return { ok: false, error: 'Producto no encontrado en el catálogo' };
        return { ok: true, data: { sku: p.sku, name: p.name, description: p.description, price: money(p.priceCents, p.currency), delivery_days: p.deliveryDays, attributes: p.attributes } };
      },
    }),
    defineTool({
      name: 'check_inventory',
      description: 'Consulta disponibilidad de un producto. Para servicios o productos digitales indica que no aplica stock.',
      schema: z.object({ sku: z.string().min(1).max(100) }),
      mutates: false,
      async run(ctx, input) {
        const p = await prisma.product.findFirst({ where: { tenantId: ctx.tenantId, sku: input.sku } });
        if (!p) return { ok: false, error: 'Producto no encontrado' };
        if (!p.active) return { ok: true, data: { available: false, reason: 'Producto no disponible actualmente' } };
        if (p.stock === null) return { ok: true, data: { available: true, stock_applies: false, delivery_days: p.deliveryDays } };
        return { ok: true, data: { available: p.stock > 0, stock: p.stock, delivery_days: p.deliveryDays } };
      },
    }),
    defineTool({
      name: 'calculate_price',
      description: 'Calcula el total con los precios oficiales del catálogo. No aplica descuentos: no existen descuentos salvo que figuren en el catálogo.',
      schema: z.object({
        items: z.array(z.object({ sku: z.string().min(1), quantity: z.number().int().min(1).max(100) })).min(1).max(20),
      }),
      mutates: false,
      async run(ctx, input) {
        const skus = input.items.map((i) => i.sku);
        const products = await prisma.product.findMany({ where: { tenantId: ctx.tenantId, sku: { in: skus }, active: true } });
        const missing = skus.filter((s) => !products.find((p) => p.sku === s));
        if (missing.length) return { ok: false, error: `SKU no encontrados: ${missing.join(', ')}` };
        const currencies = new Set(products.map((p) => p.currency));
        if (currencies.size > 1) return { ok: false, error: 'Productos con monedas distintas; consultar con el equipo' };
        const lines = input.items.map((i) => {
          const p = products.find((x) => x.sku === i.sku)!;
          return { sku: p.sku, name: p.name, quantity: i.quantity, unit: money(p.priceCents, p.currency), subtotal: money(p.priceCents * i.quantity, p.currency) };
        });
        const totalCents = input.items.reduce((acc, i) => acc + products.find((p) => p.sku === i.sku)!.priceCents * i.quantity, 0);
        return { ok: true, data: { lines, total: money(totalCents, products[0].currency) } };
      },
    }),
  ];
}
