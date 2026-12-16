import { Body, Controller, Get, NotFoundException, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Auth, Roles } from '../../common/auth/decorators';
import { AuthContext } from '../../common/auth/auth.types';
import { ZodPipe } from '../../common/validation/zod.pipe';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../../common/audit/audit.service';
import { WhatsAppAccountsService } from '../whatsapp/whatsapp-accounts.service';
import { ToolRegistry } from '../tools/tool.registry';
import { QuotaService } from '../billing/quota.service';

const ConnectSchema = z.object({
  phoneNumberId: z.string().min(5),
  wabaId: z.string().optional(),
  displayPhone: z.string().optional(),
  accessToken: z.string().min(20),
  appSecret: z.string().min(16),
});
const RotateSchema = z.object({ accessToken: z.string().min(20).optional(), appSecret: z.string().min(16).optional() });
const AgentSchema = z.object({
  name: z.string().min(1).max(100),
  instructions: z.string().min(20).max(20_000),
  model: z.enum(['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5']).optional(),
  effort: z.enum(['low', 'medium', 'high']).optional(),
  enabledTools: z.array(z.string()).optional(),
});
const TenantSchema = z.object({ name: z.string().min(1).max(120).optional(), timezone: z.string().min(3).optional() });

@ApiTags('tenant')
@ApiBearerAuth()
@Controller('tenant')
export class TenantsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accounts: WhatsAppAccountsService,
    private readonly tools: ToolRegistry,
    private readonly audit: AuditService,
    private readonly quota: QuotaService,
  ) {}

  @Get()
  get(@Auth() auth: AuthContext) {
    return this.prisma.tenant.findUniqueOrThrow({ where: { id: auth.tenantId }, include: { plan: true } });
  }

  @Patch()
  @Roles('OWNER', 'ADMIN')
  async update(@Auth() auth: AuthContext, @Body(new ZodPipe(TenantSchema)) body: z.infer<typeof TenantSchema>) {
    if (body.timezone) {
      try {
        new Intl.DateTimeFormat('en-US', { timeZone: body.timezone });
      } catch {
        throw new NotFoundException('Zona horaria inválida');
      }
    }
    const t = await this.prisma.tenant.update({ where: { id: auth.tenantId }, data: body });
    await this.audit.record({ tenantId: auth.tenantId, actorType: 'user', actorId: auth.userId, action: 'tenant.updated' });
    return t;
  }

  @Get('usage')
  usage(@Auth() auth: AuthContext) {
    return this.quota.usage(auth.tenantId);
  }

  @Get('whatsapp-accounts')
  listAccounts(@Auth() auth: AuthContext) {
    return this.accounts.list(auth.tenantId);
  }

  @Post('whatsapp-accounts')
  @Roles('OWNER', 'ADMIN')
  async connect(@Auth() auth: AuthContext, @Body(new ZodPipe(ConnectSchema)) body: z.infer<typeof ConnectSchema>) {
    const usage = await this.quota.usage(auth.tenantId);
    if (usage.whatsappNumbers.used >= usage.whatsappNumbers.limit) throw new NotFoundException('El plan no permite más números de WhatsApp');
    const account = await this.accounts.connect(auth.tenantId, body);
    await this.audit.record({ tenantId: auth.tenantId, actorType: 'user', actorId: auth.userId, action: 'whatsapp.connected', entity: 'whatsapp_account', entityId: account.id });
    return account;
  }

  @Patch('whatsapp-accounts/:id/credentials')
  @Roles('OWNER', 'ADMIN')
  async rotate(@Auth() auth: AuthContext, @Param('id') id: string, @Body(new ZodPipe(RotateSchema)) body: z.infer<typeof RotateSchema>) {
    const account = await this.accounts.rotateCredentials(auth.tenantId, id, body);
    await this.audit.record({ tenantId: auth.tenantId, actorType: 'user', actorId: auth.userId, action: 'whatsapp.credentials_rotated', entity: 'whatsapp_account', entityId: id });
    return account;
  }

  @Get('agents')
  agents(@Auth() auth: AuthContext) {
    return this.prisma.agentProfile.findMany({ where: { tenantId: auth.tenantId }, orderBy: { createdAt: 'asc' } });
  }

  @Get('tools')
  availableTools() {
    return this.tools.names.sort();
  }

  @Patch('agents/:id')
  @Roles('OWNER', 'ADMIN')
  async updateAgent(@Auth() auth: AuthContext, @Param('id') id: string, @Body(new ZodPipe(AgentSchema.partial())) body: Partial<z.infer<typeof AgentSchema>>) {
    const agent = await this.prisma.agentProfile.findFirst({ where: { id, tenantId: auth.tenantId } });
    if (!agent) throw new NotFoundException();
    if (body.enabledTools) {
      const unknown = body.enabledTools.filter((t) => !this.tools.names.includes(t));
      if (unknown.length) throw new NotFoundException(`Herramientas desconocidas: ${unknown.join(', ')}`);
    }
    const updated = await this.prisma.agentProfile.update({ where: { id }, data: body });
    await this.audit.record({ tenantId: auth.tenantId, actorType: 'user', actorId: auth.userId, action: 'agent.updated', entity: 'agent', entityId: id });
    return updated;
  }
}
