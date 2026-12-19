import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { loadEnv } from './config/env';
import { DomainModule } from './modules/domain.module';
import { AuthModule } from './modules/auth/auth.module';
import { WebhookController } from './modules/whatsapp/webhook.controller';
import { TenantsController } from './modules/tenants/tenants.controller';
import { CrmController } from './modules/crm/crm.controller';
import { InboxController } from './modules/inbox/inbox.controller';
import { KnowledgeController } from './modules/knowledge/knowledge.controller';
import { AutomationsController } from './modules/automations/automations.controller';
import { AnalyticsController } from './modules/analytics/analytics.controller';
import { HealthController } from './modules/health/health.controller';
import { SandboxController } from './modules/sandbox/sandbox.controller';

function prettyAvailable(): boolean {
  try {
    require.resolve('pino-pretty');
    return true;
  } catch {
    return false;
  }
}

export function loggerModule() {
  const env = loadEnv();
  return LoggerModule.forRoot({
    pinoHttp: {
      level: env.LOG_LEVEL,
      // Nunca registrar cabeceras de autorización ni cuerpos con datos personales.
      redact: ['req.headers.authorization', 'req.headers.cookie', 'req.headers["x-hub-signature-256"]'],
      transport: env.NODE_ENV === 'development' && prettyAvailable() ? { target: 'pino-pretty', options: { singleLine: true } } : undefined,
      serializers: {
        req: (req: { id: unknown; method: string; url: string }) => ({ id: req.id, method: req.method, url: req.url.split('?')[0] }),
        res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
      },
      autoLogging: { ignore: (req) => (req.url ?? '').startsWith('/health') },
    },
  });
}

@Module({
  imports: [loggerModule(), ThrottlerModule.forRoot([{ ttl: 60_000, limit: 300 }]), DomainModule, AuthModule],
  controllers: [
    WebhookController,
    SandboxController,
    TenantsController,
    CrmController,
    InboxController,
    KnowledgeController,
    AutomationsController,
    AnalyticsController,
    HealthController,
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
