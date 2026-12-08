import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../prisma/prisma.service';
import { EcheqOutgoingPaymentReaderPort } from '../../application/echeq.ports';

@Injectable()
export class PrismaEcheqOutgoingPaymentReader implements EcheqOutgoingPaymentReaderPort {
  constructor(private readonly prisma: PrismaService) {}
  async findMethodForCompany(
    id: string,
    companyId: string,
  ): Promise<string | null> {
    const payment = await this.prisma.outgoingPayment.findFirst({
      where: { id, companyId },
      select: { method: true },
    });
    return payment?.method ?? null;
  }
}
