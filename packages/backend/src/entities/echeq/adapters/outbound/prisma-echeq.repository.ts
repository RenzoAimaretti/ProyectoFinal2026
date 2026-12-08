import { Injectable } from '@nestjs/common';
import { PrismaClientKnownRequestError } from '@prisma/client/runtime/client';
import { PrismaService } from '../../../../prisma/prisma.service';
import { EcheqRepositoryPort } from '../../application/echeq.ports';
import {
  CreateEcheqData,
  EcheqRecord,
  StatusChange,
} from '../../application/echeq.types';
import { EcheqStatus } from '../../domain/echeq.rules';
import { DuplicateEntityError } from '../../domain/errors';

@Injectable()
export class PrismaEcheqRepository implements EcheqRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  private withoutPrivateKeys(row: EcheqRecord): EcheqRecord {
    // Keep private storage UUIDs out of the public eCheq response.
    const result = { ...row };
    delete result.receiptPhotoKey;
    delete result.receiptPhotoMime;
    return result;
  }

  findInvoiceForCompany(id: string, companyId: string) {
    return this.prisma.invoice.findFirst({
      where: { id, companyId },
      select: { clientId: true, status: true },
    });
  }

  async findPaymentClientForCompany(
    id: string,
    companyId: string,
  ): Promise<string | null> {
    const payment = await this.prisma.payment.findFirst({
      where: { id, companyId },
      select: { clientId: true },
    });
    return payment?.clientId ?? null;
  }

  async create(data: CreateEcheqData): Promise<EcheqRecord> {
    try {
      return this.withoutPrivateKeys(await this.prisma.echeq.create({ data }));
    } catch (error) {
      if (
        error instanceof PrismaClientKnownRequestError &&
        error.code === 'P2002'
      )
        throw new DuplicateEntityError(
          'Echeq code already exists for this company',
        );
      throw error;
    }
  }

  async findByIdForCompany(
    id: string,
    companyId: string,
  ): Promise<EcheqRecord | null> {
    const row = await this.prisma.echeq.findFirst({ where: { id, companyId } });
    // Only the firma-scoped detail includes the photo key for reopening the drawer.
    return row;
  }

  async findAllByCompany(
    companyId: string,
    status?: EcheqStatus,
  ): Promise<EcheqRecord[]> {
    const rows = await this.prisma.echeq.findMany({
      where: { companyId, ...(status ? { status } : {}) },
      orderBy: [{ dueDate: 'asc' }, { id: 'asc' }],
    });
    return rows.map((row) => this.withoutPrivateKeys(row));
  }

  async changeStatus(
    id: string,
    companyId: string,
    from: EcheqStatus,
    to: EcheqStatus,
    settlementDate: Date | null,
    notes: string | null | undefined,
    actorId: string,
    reason?: string | null,
  ): Promise<EcheqRecord | null> {
    // The conditional status write and audit insert are atomic, including under races.
    return this.prisma.$transaction(async (tx) => {
      const result = await tx.echeq.updateMany({
        where: { id, companyId, status: from },
        data: {
          status: to,
          settlementDate,
          ...(notes !== undefined ? { notes } : {}),
        },
      });
      if (!result.count) return null;
      await tx.instrumentStatusChange.create({
        data: {
          companyId,
          instrument: 'ECHEQ',
          instrumentId: id,
          fromStatus: from,
          toStatus: to,
          changedBy: actorId,
          reason: reason ?? null,
        },
      });
      const row = await tx.echeq.findFirst({ where: { id, companyId } });
      return row ? this.withoutPrivateKeys(row) : null;
    });
  }

  async setPayment(
    id: string,
    companyId: string,
    paymentId: string | null,
  ): Promise<EcheqRecord | null> {
    const result = await this.prisma.echeq.updateMany({
      where: { id, companyId },
      data: { paymentId },
    });
    if (!result.count) return null;
    return this.findByIdForCompany(id, companyId);
  }

  async setOutgoingPayment(
    id: string,
    companyId: string,
    outgoingPaymentId: string | null,
  ): Promise<EcheqRecord | null> {
    const result = await this.prisma.echeq.updateMany({
      where: { id, companyId, direction: 'EMITIDO' },
      data: { outgoingPaymentId },
    });
    if (!result.count) return null;
    return this.findByIdForCompany(id, companyId);
  }

  history(id: string, companyId: string): Promise<StatusChange[]> {
    return this.prisma.instrumentStatusChange.findMany({
      where: { companyId, instrument: 'ECHEQ', instrumentId: id },
      orderBy: [{ changedAt: 'asc' }, { id: 'asc' }],
    });
  }

  async attachPhotoIfAbsent(
    id: string,
    companyId: string,
    key: string,
    mimeType: string,
  ): Promise<boolean> {
    // One nullable private slot matches the single eCheq comprobante; the conditional write prevents replacement.
    const result = await this.prisma.echeq.updateMany({
      where: { id, companyId, receiptPhotoKey: null },
      data: { receiptPhotoKey: key, receiptPhotoMime: mimeType },
    });
    return result.count === 1;
  }

  async findPhotoForCompany(
    id: string,
    companyId: string,
  ): Promise<{ key: string; mimeType: string } | null> {
    const row = await this.prisma.echeq.findFirst({ where: { id, companyId } });
    return row?.receiptPhotoKey && row.receiptPhotoMime
      ? { key: row.receiptPhotoKey, mimeType: row.receiptPhotoMime }
      : null;
  }
}
