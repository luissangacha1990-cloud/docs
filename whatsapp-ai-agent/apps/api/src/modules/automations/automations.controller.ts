import { Body, Controller, Delete, Get, NotFoundException, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { Auth, Roles } from '../../common/auth/decorators';
import { AuthContext } from '../../common/auth/auth.types';
import { ZodPipe } from '../../common/validation/zod.pipe';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../../common/audit/audit.service';
import { ActionSchema, ActiveHoursSchema, ConditionsSchema, TRIGGERS } from './automations.service';

const AutomationSchema = z.object({
  name: z.string().min(1).max(120),
  trigger: z.enum(TRIGGERS),
  conditions: ConditionsSchema.default({}),
  actions: z.array(ActionSchema).min(1).max(10),
  active: z.boolean().default(true),
  timezone: z.string().default('America/Guayaquil'),
  activeHours: ActiveHoursSchema.nullable().optional(),
  maxRunsPerContact: z.number().int().min(1).max(1000).default(1),
});

@ApiTags('automations')
@ApiBearerAuth()
@Controller('automations')
export class AutomationsController {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  @Get()
  list(@Auth() auth: AuthContext) {
    return this.prisma.automation.findMany({ where: { tenantId: auth.tenantId }, include: { _count: { select: { runs: true } } }, orderBy: { createdAt: 'asc' } });
  }

  @Get(':id/runs')
  async runs(@Auth() auth: AuthContext, @Param('id') id: string) {
    return this.prisma.automationRun.findMany({ where: { automationId: id, tenantId: auth.tenantId }, orderBy: { createdAt: 'desc' }, take: 200 });
  }

  @Post()
  @Roles('OWNER', 'ADMIN')
  async create(@Auth() auth: AuthContext, @Body(new ZodPipe(AutomationSchema)) body: z.infer<typeof AutomationSchema>) {
    const a = await this.prisma.automation.create({
      data: { ...body, tenantId: auth.tenantId, activeHours: body.activeHours ?? Prisma.JsonNull, actions: body.actions as Prisma.InputJsonValue },
    });
    await this.audit.record({ tenantId: auth.tenantId, actorType: 'user', actorId: auth.userId, action: 'automation.created', entity: 'automation', entityId: a.id });
    return a;
  }

  @Patch(':id')
  @Roles('OWNER', 'ADMIN')
  async update(@Auth() auth: AuthContext, @Param('id') id: string, @Body(new ZodPipe(AutomationSchema.partial())) body: Partial<z.infer<typeof AutomationSchema>>) {
    const existing = await this.prisma.automation.findFirst({ where: { id, tenantId: auth.tenantId } });
    if (!existing) throw new NotFoundException();
    const { activeHours, actions, ...rest } = body;
    const a = await this.prisma.automation.update({
      where: { id },
      data: {
        ...rest,
        ...(actions ? { actions: actions as Prisma.InputJsonValue } : {}),
        ...(activeHours !== undefined ? { activeHours: activeHours ?? Prisma.JsonNull } : {}),
      },
    });
    await this.audit.record({ tenantId: auth.tenantId, actorType: 'user', actorId: auth.userId, action: 'automation.updated', entity: 'automation', entityId: id });
    return a;
  }

  @Delete(':id')
  @Roles('OWNER', 'ADMIN')
  async remove(@Auth() auth: AuthContext, @Param('id') id: string) {
    const res = await this.prisma.automation.deleteMany({ where: { id, tenantId: auth.tenantId } });
    if (!res.count) throw new NotFoundException();
    return { ok: true };
  }
}
