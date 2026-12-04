import { Injectable } from '@nestjs/common';
import { PrismaClientKnownRequestError } from '@prisma/client/runtime/client';
import { PrismaService } from '../../../../prisma/prisma.service';
import { SupplierRepositoryPort } from '../../application/supplier.ports';
import {
  SupplierData,
  SupplierInput,
  SupplierRecord,
} from '../../application/supplier.types';
import { DuplicateEntityError } from '../../domain/errors';

@Injectable()
export class PrismaSupplierRepository implements SupplierRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}
  list(tenantId: string): Promise<SupplierRecord[]> {
    return this.prisma.supplier.findMany({
      where: { tenantId, deleted: false },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
  }
  find(id: string, tenantId: string): Promise<SupplierRecord | null> {
    return this.prisma.supplier.findFirst({
      where: { id, tenantId, deleted: false },
    });
  }
  findByCuit(cuit: string, tenantId: string): Promise<SupplierRecord | null> {
    return this.prisma.supplier.findFirst({
      where: { cuit, tenantId, deleted: false },
    });
  }
  async create(data: SupplierData): Promise<SupplierRecord> {
    try {
      return await this.prisma.supplier.create({ data });
    } catch (error) {
      this.translate(error);
    }
  }
  async update(
    id: string,
    tenantId: string,
    data: Partial<SupplierInput> & { active?: boolean },
  ): Promise<SupplierRecord | null> {
    try {
      const result = await this.prisma.supplier.updateMany({
        where: { id, tenantId, deleted: false },
        data: { ...data, version: { increment: 1 } },
      });
      return result.count ? this.find(id, tenantId) : null;
    } catch (error) {
      this.translate(error);
    }
  }
  private translate(error: unknown): never {
    if (
      error instanceof PrismaClientKnownRequestError &&
      error.code === 'P2002'
    )
      throw new DuplicateEntityError(
        'Supplier CUIT already exists in this tenant',
      );
    throw error;
  }
}
