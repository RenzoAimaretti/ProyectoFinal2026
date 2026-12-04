import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../prisma/prisma.service';
import { OutgoingPaymentRepositoryPort } from '../../application/outgoing-payment.ports';
import {
  OutgoingPaymentData,
  OutgoingPaymentFilters,
  OutgoingPaymentRecord,
} from '../../application/outgoing-payment.types';
import { InvalidRelationError } from '../../domain/errors';

@Injectable()
export class PrismaOutgoingPaymentRepository implements OutgoingPaymentRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}
  async findCompanyTenantId(companyId: string): Promise<string | null> {
    const row = await this.prisma.company.findFirst({
      where: { id: companyId, deleted: false },
      select: { tenantId: true },
    });
    return row?.tenantId ?? null;
  }
  async findSupplierTenantId(supplierId: string): Promise<string | null> {
    const row = await this.prisma.supplier.findFirst({
      where: { id: supplierId, deleted: false, active: true },
      select: { tenantId: true },
    });
    return row?.tenantId ?? null;
  }
  async create(data: OutgoingPaymentData): Promise<OutgoingPaymentRecord> {
    // Recheck under one database transaction so a deactivated supplier cannot receive new payments.
    return this.prisma.$transaction(async (tx) => {
      const company = await tx.company.findFirst({
        where: { id: data.companyId, deleted: false },
        select: { tenantId: true },
      });
      const supplier = await tx.supplier.findFirst({
        where: { id: data.supplierId, deleted: false, active: true },
        select: { tenantId: true },
      });
      if (!company || !supplier || supplier.tenantId !== company.tenantId)
        throw new InvalidRelationError(
          'Company and active supplier must belong to the same tenant',
        );
      return tx.outgoingPayment.create({ data });
    });
  }
  find(id: string, companyId: string): Promise<OutgoingPaymentRecord | null> {
    return this.prisma.outgoingPayment.findFirst({ where: { id, companyId } });
  }
  list(
    companyId: string,
    filters: OutgoingPaymentFilters,
  ): Promise<OutgoingPaymentRecord[]> {
    return this.prisma.outgoingPayment.findMany({
      where: {
        companyId,
        ...(filters.supplierId ? { supplierId: filters.supplierId } : {}),
        ...(filters.from || filters.to
          ? {
              date: {
                ...(filters.from ? { gte: filters.from } : {}),
                ...(filters.to ? { lte: filters.to } : {}),
              },
            }
          : {}),
      },
      orderBy: [{ date: 'desc' }, { id: 'asc' }],
    });
  }
}
