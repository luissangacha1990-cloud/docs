import { Body, Controller, Get, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Auth, Roles } from '../../common/auth/decorators';
import { AuthContext } from '../../common/auth/auth.types';
import { ZodPipe } from '../../common/validation/zod.pipe';
import { SandboxService } from './sandbox.service';

const MessageSchema = z.object({ text: z.string().trim().min(1).max(4096) });

/** Simulador: probar el agente real desde el panel sin enviar nada a WhatsApp. */
@ApiTags('sandbox')
@ApiBearerAuth()
@Controller('sandbox')
@Roles('OWNER', 'ADMIN', 'SUPERVISOR')
export class SandboxController {
  constructor(private readonly sandbox: SandboxService) {}

  @Get()
  state(@Auth() auth: AuthContext) {
    return this.sandbox.state(auth.tenantId, auth.userId);
  }

  @Post('messages')
  @Throttle({ default: { limit: 30, ttl: 60_000 } }) // cada mensaje consume IA real
  send(@Auth() auth: AuthContext, @Body(new ZodPipe(MessageSchema)) body: z.infer<typeof MessageSchema>) {
    return this.sandbox.send(auth.tenantId, auth.userId, body.text);
  }

  @Post('reset')
  reset(@Auth() auth: AuthContext) {
    return this.sandbox.reset(auth.tenantId, auth.userId);
  }
}
