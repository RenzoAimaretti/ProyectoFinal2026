import { Injectable } from '@nestjs/common';
import { PrismaClientKnownRequestError } from '@prisma/client/runtime/client';
import { PrismaService } from '../../../../prisma/prisma.service';
import { ChequeRepositoryPort } from '../../application/cheque.ports';
import {
  ChequeRecord,
  CreateChequeData,
  StatusChange,
} from '../../application/cheque.types';
import { ChequeStatus } from '../../domain/cheque-status';
import { DuplicateEntityError } from '../../domain/errors';

@Injectable()
export class PrismaChequeRepository implements ChequeRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  private withoutPrivateKeys(row: ChequeRecord): ChequeRecord {
    // Storage UUIDs are private implementation details, not part of the public cheque response.
    const result = { ...row };
    delete result.frontPhotoKey;
    delete result.frontPhotoMime;
    delete result.backPhotoKey;
    delete result.backPhotoMime;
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

  async create(data: CreateChequeData): Promise<ChequeRecord> {
    try {
      return this.withoutPrivateKeys(await this.prisma.cheque.create({ data }));
    } catch (error) {
      if (
        error instanceof PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new DuplicateEntityError(
          'Cheque number and issuer already exist for this company',
        );
      }
      throw error;
    }
  }

  async findByIdForCompany(
    id: string,
    companyId: string,
  ): Promise<ChequeRecord | null> {
    const row = await this.prisma.cheque.findFirst({
      where: { id, companyId },
    });
    // Only the firma-scoped detail includes photo keys so the drawer can reopen attached photos.
    return row;
  }

  async findAllByCompany(
    companyId: string,
    status?: ChequeStatus,
  ): Promise<ChequeRecord[]> {
    const rows = await this.prisma.cheque.findMany({
      where: { companyId, ...(status ? { status } : {}) },
      orderBy: [{ dueDate: 'asc' }, { id: 'asc' }],
    });
    return rows.map((row) => this.withoutPrivateKeys(row));
  }

  async changeStatus(
    id: string,
    companyId: string,
    from: ChequeStatus,
    to: ChequeStatus,
    actorId: string,
    reason?: string,
  ): Promise<ChequeRecord | null> {
    // A conditional update and its audit insert commit together; a lost race writes neither.
    return this.prisma.$transaction(async (tx) => {
      const result = await tx.cheque.updateMany({
        where: { id, companyId, status: from },
        data: { status: to },
      });
      if (!result.count) return null;
      await tx.instrumentStatusChange.create({
        data: {
          companyId,
          instrument: 'CHEQUE',
          instrumentId: id,
          fromStatus: from,
          toStatus: to,
          changedBy: actorId,
          reason: reason ?? null,
        },
      });
      const row = await tx.cheque.findFirst({ where: { id, companyId } });
      return row ? this.withoutPrivateKeys(row) : null;
    });
  }

  async setPayment(
    id: string,
    companyId: string,
    paymentId: string | null,
  ): Promise<ChequeRecord | null> {
    const result = await this.prisma.cheque.updateMany({
      where: { id, companyId },
      data: { paymentId },
    });
    if (!result.count) return null;
    return this.findByIdForCompany(id, companyId);
  }

  history(id: string, companyId: string): Promise<StatusChange[]> {
    return this.prisma.instrumentStatusChange.findMany({
      where: { companyId, instrument: 'CHEQUE', instrumentId: id },
      orderBy: [{ changedAt: 'asc' }, { id: 'asc' }],
    });
  }

  async attachPhotoIfAbsent(
    id: string,
    companyId: string,
    slot: 'front' | 'back',
    key: string,
    mimeType: string,
  ): Promise<boolean> {
    // Fixed slots avoid a separate polymorphic/public Photo table and enforce one upload per side under races.
    const where =
      slot === 'front' ? { frontPhotoKey: null } : { backPhotoKey: null };
    const data =
      slot === 'front'
        ? { frontPhotoKey: key, frontPhotoMime: mimeType }
        : { backPhotoKey: key, backPhotoMime: mimeType };
    const result = await this.prisma.cheque.updateMany({
      where: { id, companyId, ...where },
      data,
    });
    return result.count === 1;
  }

  async findPhotoForCompany(
    id: string,
    companyId: string,
    slot: 'front' | 'back',
  ): Promise<{ key: string; mimeType: string } | null> {
    const row = await this.prisma.cheque.findFirst({
      where: { id, companyId },
    });
    const key = slot === 'front' ? row?.frontPhotoKey : row?.backPhotoKey;
    const mimeType =
      slot === 'front' ? row?.frontPhotoMime : row?.backPhotoMime;
    return key && mimeType ? { key, mimeType } : null;
  }
}
