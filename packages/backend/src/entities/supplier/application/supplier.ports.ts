import { SupplierData, SupplierInput, SupplierRecord } from './supplier.types';

export const SUPPLIER_REPOSITORY = Symbol('SUPPLIER_REPOSITORY');
export interface SupplierRepositoryPort {
  list(tenantId: string): Promise<SupplierRecord[]>;
  find(id: string, tenantId: string): Promise<SupplierRecord | null>;
  findByCuit(cuit: string, tenantId: string): Promise<SupplierRecord | null>;
  create(data: SupplierData): Promise<SupplierRecord>;
  update(
    id: string,
    tenantId: string,
    data: Partial<SupplierInput> & { active?: boolean },
  ): Promise<SupplierRecord | null>;
}
