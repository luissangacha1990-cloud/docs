import { BadRequestException, Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ConversationStatus } from '@prisma/client';
import { z } from 'zod';
import { Auth, Roles } from '../../common/auth/decorators';
import { AuthContext } from '../../common/auth/auth.types';
import { ZodPipe } from '../../common/validation/zod.pipe';
import { PrismaService } from '../../common/prisma/prisma.service';
import { ConversationsService } from '../messaging/conversations.service';
import { OutboundService, WindowClosedError } from '../messaging/outbound.service';

const ReplySchema = z.object({ text: z.string().min(1).max(4096) });
const HandoffSchema = z.object({ reason: z.string().min(1).max(200) });
const TemplateSchema = z.object({
  name: z.string().min(1),
  language: z.string().min(2).default('es'),
  category: z.enum(['utility', 'marketing', 'authentication']),
  components: z.array(z.unknown()).optional(),
});

@ApiTags('inbox')
@ApiBearerAuth()
@Roles('OWNER', 'ADMIN', 'SUPERVISOR', 'AGENT')
@Controller('conversations')
export class InboxController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly conversations: ConversationsService,
    private readonly outbound: OutboundService,
  ) {}

  @Get()
  list(@Auth() auth: AuthContext, @Query('status') status?: ConversationStatus, @Query('mine') mine?: string) {
    return this.prisma.conversation.findMany({
      where: { tenantId: auth.tenantId, isSandbox: false, ...(status ? { status } : {}), ...(mine === 'true' ? { assignedUserId: auth.userId } : {}) },
      include: {
        contact: { select: { id: true, name: true, waId: true, stage: true, tags: true } },
        messages: { orderBy: { createdAt: 'desc' }, take: 1, select: { text: true, type: true, direction: true, createdAt: true } },
      },
      orderBy: { lastMessageAt: 'desc' },
      take: 100,
    });
  }

  @Get(':id')
  async detail(@Auth() auth: AuthContext, @Param('id') id: string) {
    const conversation = await this.conversations.getForTenant(auth.tenantId, id);
    const messages = await this.prisma.message.findMany({ where: { conversationId: id }, orderBy: { createdAt: 'asc' }, take: 500 });
    return { ...conversation, windowOpen: this.conversations.isWindowOpen(conversation.lastInboundAt), messages };
  }

  /** Respuesta manual de un asesor. Pausa la IA para que no responda encima. */
  @Post(':id/reply')
  async reply(@Auth() auth: AuthContext, @Param('id') id: string, @Body(new ZodPipe(ReplySchema)) body: z.infer<typeof ReplySchema>) {
    await this.conversations.getForTenant(auth.tenantId, id);
    await this.prisma.conversation.update({ where: { id }, data: { aiPaused: true, status: 'HANDOFF', assignedUserId: auth.userId } });
    try {
      return await this.outbound.sendText(auth.tenantId, id, body.text, { type: 'HUMAN', userId: auth.userId });
    } catch (err) {
      if (err instanceof WindowClosedError) throw new BadRequestException(err.message);
      throw err;
    }
  }

  @Post(':id/template')
  async template(@Auth() auth: AuthContext, @Param('id') id: string, @Body(new ZodPipe(TemplateSchema)) body: z.infer<typeof TemplateSchema>) {
    try {
      return await this.outbound.sendTemplate(auth.tenantId, id, body, { type: 'HUMAN', userId: auth.userId });
    } catch (err) {
      throw new BadRequestException((err as Error).message);
    }
  }

  @Post(':id/handoff')
  handoff(@Auth() auth: AuthContext, @Param('id') id: string, @Body(new ZodPipe(HandoffSchema)) body: z.infer<typeof HandoffSchema>) {
    return this.conversations.handoff(auth.tenantId, id, body.reason, null, { type: 'user', id: auth.userId });
  }

  @Post(':id/assign')
  assign(@Auth() auth: AuthContext, @Param('id') id: string) {
    return this.conversations.assign(auth.tenantId, id, auth.userId);
  }

  @Post(':id/return-to-ai')
  returnToAi(@Auth() auth: AuthContext, @Param('id') id: string) {
    return this.conversations.returnToAi(auth.tenantId, id, auth.userId);
  }

  @Post(':id/close')
  close(@Auth() auth: AuthContext, @Param('id') id: string) {
    return this.conversations.close(auth.tenantId, id, auth.userId);
  }
}
