import { Module } from '@nestjs/common';
import { loggerModule } from './app.module';
import { DomainModule } from './modules/domain.module';
import { InboundProcessor } from './modules/messaging/inbound.processor';
import { OutboundProcessor } from './modules/messaging/outbound.processor';
import { AgentProcessor } from './modules/ai/agent.processor';

@Module({
  imports: [loggerModule(), DomainModule],
  providers: [InboundProcessor, OutboundProcessor, AgentProcessor],
})
export class WorkerModule {}
