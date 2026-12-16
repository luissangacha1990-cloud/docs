import { Injectable, NotFoundException } from '@nestjs/common';
import { WhatsAppAccount } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { CryptoService } from '../../common/crypto/crypto.service';
import { WhatsAppCredentials } from './whatsapp.types';

@Injectable()
export class WhatsAppAccountsService {
  constructor(private readonly prisma: PrismaService, private readonly crypto: CryptoService) {}

  async connect(tenantId: string, input: { phoneNumberId: string; wabaId?: string; displayPhone?: string; accessToken: string; appSecret: string }) {
    const verifyToken = this.crypto.randomToken(24);
    const account = await this.prisma.whatsAppAccount.create({
      data: {
        tenantId,
        phoneNumberId: input.phoneNumberId,
        wabaId: input.wabaId,
        displayPhone: input.displayPhone,
        accessTokenEnc: this.crypto.encrypt(input.accessToken),
        appSecretEnc: this.crypto.encrypt(input.appSecret),
        verifyToken,
      },
    });
    return this.toPublic(account);
  }

  async rotateCredentials(tenantId: string, id: string, input: { accessToken?: string; appSecret?: string }) {
    const account = await this.prisma.whatsAppAccount.findFirst({ where: { id, tenantId } });
    if (!account) throw new NotFoundException();
    const updated = await this.prisma.whatsAppAccount.update({
      where: { id },
      data: {
        ...(input.accessToken ? { accessTokenEnc: this.crypto.encrypt(input.accessToken) } : {}),
        ...(input.appSecret ? { appSecretEnc: this.crypto.encrypt(input.appSecret) } : {}),
      },
    });
    return this.toPublic(updated);
  }

  async list(tenantId: string) {
    const accounts = await this.prisma.whatsAppAccount.findMany({ where: { tenantId }, orderBy: { createdAt: 'asc' } });
    return accounts.map((a) => this.toPublic(a));
  }

  findByPhoneNumberId(phoneNumberId: string) {
    return this.prisma.whatsAppAccount.findUnique({ where: { phoneNumberId } });
  }

  credentials(account: WhatsAppAccount): WhatsAppCredentials {
    return { phoneNumberId: account.phoneNumberId, accessToken: this.crypto.decrypt(account.accessTokenEnc) };
  }

  appSecret(account: WhatsAppAccount): string {
    return this.crypto.decrypt(account.appSecretEnc);
  }

  /** Nunca devolvemos tokens ni secretos al cliente. */
  private toPublic(a: WhatsAppAccount) {
    return {
      id: a.id,
      phoneNumberId: a.phoneNumberId,
      wabaId: a.wabaId,
      displayPhone: a.displayPhone,
      active: a.active,
      verifyToken: a.verifyToken,
      createdAt: a.createdAt,
    };
  }
}
