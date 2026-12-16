import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { loadEnv } from '../../config/env';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { CryptoModule } from '../../common/crypto/crypto.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

@Module({
  imports: [JwtModule.registerAsync({ global: true, useFactory: () => ({ secret: loadEnv().JWT_ACCESS_SECRET }) }), CryptoModule],
  controllers: [AuthController],
  providers: [AuthService, { provide: APP_GUARD, useClass: JwtAuthGuard }],
  exports: [AuthService],
})
export class AuthModule {}
