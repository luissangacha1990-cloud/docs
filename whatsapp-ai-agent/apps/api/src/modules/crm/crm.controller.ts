import { BadRequestException, Body, Controller, Delete, Get, NotFoundException, Param, Patch, Post, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { OrderStatus, PipelineStage, Prisma } from '@prisma/client';
import { z } from 'zod';
import { Auth, Roles } from '../../common/auth/decorators';
import { AuthContext } from '../../common/auth/auth.types';
import { ZodPipe } from '../../common/validation/zod.pipe';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../../common/audit/audit.service';
import { OrderDeliveryService, WA_DOCUMENT_MAX } from './order-delivery.service';

const ProductSchema = z.object({
  sku: z.string().min(1).max(100),
  name: z.string().min(1).max(200),
  description: z.string().min(1).max(5000),
  priceCents: z.number().int().nonnegative(),
  currency: z.string().length(3).default('USD'),
  deliveryDays: z.number().int().positive().nullable().optional(),
  stock: z.number().int().nonnegative().nullable().optional(),
  active: z.boolean().default(true),
});
const ContactPatch = z.object({
  name: z.string().max(120).optional(),
  stage: z.nativeEnum(PipelineStage).optional(),
  tags: z.array(z.string().max(50)).max(50).optional(),
  notes: z.string().max(10_000).optional(),
  assignedUserId: z.string().nullable().optional(),
  marketingConsent: z.boolean().optional(),
});
const OrderPatch = z.object({ status: z.nativeEnum(OrderStatus), notifyCustomer: z.boolean().default(false) });
const DeliverSchema = z.object({ as: z.enum(['audio', 'document']).default('document'), caption: z.string().max(1000).optional() });
const MemoryPatch = z.object({ value: z.string().min(1).max(300) });

@ApiTags('crm')
@ApiBearerAuth()
@Controller()
export class CrmController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly delivery: OrderDeliveryService,
  ) {}

  // ---------- Productos ----------
  @Get('products')
  products(@Auth() auth: AuthContext) {
    return this.prisma.product.findMany({ where: { tenantId: auth.tenantId }, orderBy: { name: 'asc' } });
  }

  @Post('products')
  @Roles('OWNER', 'ADMIN')
  async createProduct(@Auth() auth: AuthContext, @Body(new ZodPipe(ProductSchema)) body: z.infer<typeof ProductSchema>) {
    const p = await this.prisma.product.create({ data: { ...body, tenantId: auth.tenantId } });
    await this.audit.record({ tenantId: auth.tenantId, actorType: 'user', actorId: auth.userId, action: 'product.created', entity: 'product', entityId: p.id });
    return p;
  }

  @Patch('products/:id')
  @Roles('OWNER', 'ADMIN')
  async updateProduct(@Auth() auth: AuthContext, @Param('id') id: string, @Body(new ZodPipe(ProductSchema.partial())) body: Partial<z.infer<typeof ProductSchema>>) {
    const res = await this.prisma.product.updateMany({ where: { id, tenantId: auth.tenantId }, data: body });
    if (!res.count) throw new NotFoundException();
    await this.audit.record({ tenantId: auth.tenantId, actorType: 'user', actorId: auth.userId, action: 'product.updated', entity: 'product', entityId: id, metadata: body as Prisma.InputJsonValue });
    return this.prisma.product.findUnique({ where: { id } });
  }

  // ---------- Contactos / CRM ----------
  @Get('contacts')
  contacts(@Auth() auth: AuthContext, @Query('stage') stage?: PipelineStage, @Query('q') q?: string) {
    return this.prisma.contact.findMany({
      where: {
        tenantId: auth.tenantId,
        isSandbox: false,
        ...(stage ? { stage } : {}),
        ...(q ? { OR: [{ name: { contains: q, mode: 'insensitive' } }, { waId: { contains: q } }] } : {}),
      },
      orderBy: { lastInteractionAt: 'desc' },
      take: 200,
    });
  }

  @Get('contacts/:id')
  async contact(@Auth() auth: AuthContext, @Param('id') id: string) {
    const c = await this.prisma.contact.findFirst({
      where: { id, tenantId: auth.tenantId },
      include: { memories: true, orders: { include: { product: true } }, opportunities: true, tickets: true, tasks: true, appointments: true },
    });
    if (!c) throw new NotFoundException();
    return c;
  }

  @Patch('contacts/:id')
  @Roles('OWNER', 'ADMIN', 'SUPERVISOR', 'AGENT')
  async updateContact(@Auth() auth: AuthContext, @Param('id') id: string, @Body(new ZodPipe(ContactPatch)) body: z.infer<typeof ContactPatch>) {
    const data: Prisma.ContactUpdateManyMutationInput = { ...body };
    if (body.marketingConsent !== undefined) data.consentUpdatedAt = new Date();
    const res = await this.prisma.contact.updateMany({ where: { id, tenantId: auth.tenantId }, data });
    if (!res.count) throw new NotFoundException();
    await this.audit.record({ tenantId: auth.tenantId, actorType: 'user', actorId: auth.userId, action: 'contact.updated', entity: 'contact', entityId: id });
    return this.prisma.contact.findUnique({ where: { id } });
  }

  /** Corrección de memoria del cliente (derecho de rectificación). */
  @Patch('contacts/:id/memories/:key')
  @Roles('OWNER', 'ADMIN', 'SUPERVISOR', 'AGENT')
  async fixMemory(@Auth() auth: AuthContext, @Param('id') id: string, @Param('key') key: string, @Body(new ZodPipe(MemoryPatch)) body: z.infer<typeof MemoryPatch>) {
    const res = await this.prisma.contactMemory.updateMany({ where: { contactId: id, tenantId: auth.tenantId, key }, data: { value: body.value, source: 'human_agent' } });
    if (!res.count) throw new NotFoundException();
    return { ok: true };
  }

  /** Eliminación total de datos del contacto (derecho de supresión, LOPDP Ecuador). */
  @Delete('contacts/:id')
  @Roles('OWNER', 'ADMIN')
  async eraseContact(@Auth() auth: AuthContext, @Param('id') id: string) {
    await this.delivery.removeFilesForContact(auth.tenantId, id);
    const res = await this.prisma.contact.deleteMany({ where: { id, tenantId: auth.tenantId } });
    if (!res.count) throw new NotFoundException();
    await this.audit.record({ tenantId: auth.tenantId, actorType: 'user', actorId: auth.userId, action: 'contact.erased', entity: 'contact', entityId: id });
    return { ok: true };
  }

  @Get('pipeline')
  async pipeline(@Auth() auth: AuthContext) {
    const groups = await this.prisma.contact.groupBy({ by: ['stage'], where: { tenantId: auth.tenantId, isSandbox: false }, _count: { _all: true } });
    return Object.values(PipelineStage).map((stage) => ({ stage, count: groups.find((g) => g.stage === stage)?._count._all ?? 0 }));
  }

  // ---------- Pedidos ----------
  @Get('orders')
  orders(@Auth() auth: AuthContext, @Query('status') status?: OrderStatus) {
    return this.prisma.order.findMany({
      where: { tenantId: auth.tenantId, contact: { isSandbox: false }, ...(status ? { status } : {}) },
      include: { product: { select: { name: true, sku: true } }, contact: { select: { id: true, name: true, waId: true } } },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }

  /** Cambio de estado por una persona (p.ej. pago verificado → PAID). PAID marca el contacto como ganado. */
  @Patch('orders/:id')
  @Roles('OWNER', 'ADMIN', 'SUPERVISOR')
  async updateOrder(@Auth() auth: AuthContext, @Param('id') id: string, @Body(new ZodPipe(OrderPatch)) body: z.infer<typeof OrderPatch>) {
    const order = await this.prisma.order.findFirst({ where: { id, tenantId: auth.tenantId } });
    if (!order) throw new NotFoundException();
    const updated = await this.prisma.order.update({ where: { id }, data: { status: body.status } });
    if (body.status === 'PAID') await this.prisma.contact.update({ where: { id: order.contactId }, data: { stage: 'WON' } });
    await this.audit.record({ tenantId: auth.tenantId, actorType: 'user', actorId: auth.userId, action: 'order.status_changed', entity: 'order', entityId: id, metadata: { from: order.status, to: body.status } });
    const notification = body.notifyCustomer && order.status !== body.status ? await this.delivery.notifyStatus(auth.tenantId, auth.userId, id) : null;
    return { ...updated, notification };
  }

  /** Sube (o reemplaza) el archivo final del pedido, p.ej. la canción en MP3. */
  @Post('orders/:id/deliverable')
  @Roles('OWNER', 'ADMIN', 'SUPERVISOR')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: WA_DOCUMENT_MAX } }))
  attachDeliverable(@Auth() auth: AuthContext, @Param('id') id: string, @UploadedFile() file: Express.Multer.File | undefined) {
    if (!file) throw new BadRequestException('Archivo requerido (campo "file")');
    return this.delivery.attach(auth.tenantId, auth.userId, id, file);
  }

  /** Envía el archivo al cliente por WhatsApp y marca el pedido como entregado. */
  @Post('orders/:id/deliver')
  @Roles('OWNER', 'ADMIN', 'SUPERVISOR')
  deliver(@Auth() auth: AuthContext, @Param('id') id: string, @Body(new ZodPipe(DeliverSchema)) body: z.infer<typeof DeliverSchema>) {
    return this.delivery.deliver(auth.tenantId, auth.userId, id, body);
  }

  // ---------- Tickets y tareas ----------
  @Get('tickets')
  tickets(@Auth() auth: AuthContext) {
    return this.prisma.ticket.findMany({ where: { tenantId: auth.tenantId, contact: { isSandbox: false } }, include: { contact: { select: { name: true, waId: true } } }, orderBy: { createdAt: 'desc' }, take: 200 });
  }

  @Get('tasks')
  tasks(@Auth() auth: AuthContext) {
    return this.prisma.task.findMany({ where: { tenantId: auth.tenantId, status: 'PENDING', NOT: { contact: { isSandbox: true } } }, include: { contact: { select: { name: true, waId: true } } }, orderBy: [{ dueAt: 'asc' }], take: 200 });
  }

  @Patch('tasks/:id/done')
  async completeTask(@Auth() auth: AuthContext, @Param('id') id: string) {
    const res = await this.prisma.task.updateMany({ where: { id, tenantId: auth.tenantId }, data: { status: 'DONE' } });
    if (!res.count) throw new NotFoundException();
    return { ok: true };
  }

  @Get('audit-logs')
  @Roles('OWNER', 'ADMIN')
  auditLogs(@Auth() auth: AuthContext) {
    return this.prisma.auditLog.findMany({ where: { tenantId: auth.tenantId }, orderBy: { createdAt: 'desc' }, take: 300 });
  }
}
