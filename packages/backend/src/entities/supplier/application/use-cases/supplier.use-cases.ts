import {
  DuplicateEntityError,
  EntityNotFoundError,
  InvalidInputError,
} from '../../domain/errors';
import { SupplierRepositoryPort } from '../supplier.ports';
import {
  SupplierInput,
  SupplierRecord,
  UpdateSupplierInput,
} from '../supplier.types';

function required(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim())
    throw new InvalidInputError(`${field} is required`);
  return value.trim();
}
function optional(value: unknown, field: string): string | null {
  if (value === null || value === '') return null;
  if (typeof value !== 'string')
    throw new InvalidInputError(`${field} must be a string or null`);
  return value.trim() || null;
}
function normalize(input: SupplierInput): SupplierInput {
  return {
    name: required(input?.name, 'name'),
    cuit: optional(input.cuit ?? null, 'cuit'),
    phone: optional(input.phone ?? null, 'phone'),
    email: optional(input.email ?? null, 'email'),
  };
}
export class ListSuppliersUseCase {
  constructor(private readonly repository: SupplierRepositoryPort) {}
  execute(tenantId: string): Promise<SupplierRecord[]> {
    return this.repository.list(required(tenantId, 'tenantId'));
  }
}
export class FindSupplierUseCase {
  constructor(private readonly repository: SupplierRepositoryPort) {}
  async execute(tenantId: string, id: string): Promise<SupplierRecord> {
    const row = await this.repository.find(
      required(id, 'id'),
      required(tenantId, 'tenantId'),
    );
    if (!row) throw new EntityNotFoundError('Supplier not found');
    return row;
  }
}
export class CreateSupplierUseCase {
  constructor(private readonly repository: SupplierRepositoryPort) {}
  async execute(
    tenantId: string,
    input: SupplierInput,
  ): Promise<SupplierRecord> {
    const tenant = required(tenantId, 'tenantId');
    const data = normalize(input);
    if (data.cuit && (await this.repository.findByCuit(data.cuit, tenant)))
      throw new DuplicateEntityError(
        'Supplier CUIT already exists in this tenant',
      );
    return this.repository.create({ ...data, tenantId: tenant });
  }
}
export class UpdateSupplierUseCase {
  constructor(private readonly repository: SupplierRepositoryPort) {}
  async execute(
    tenantId: string,
    id: string,
    input: UpdateSupplierInput,
  ): Promise<SupplierRecord> {
    const tenant = required(tenantId, 'tenantId');
    const supplierId = required(id, 'id');
    if (!input || typeof input !== 'object')
      throw new InvalidInputError('Supplier body is required');
    const current = await this.repository.find(supplierId, tenant);
    if (!current) throw new EntityNotFoundError('Supplier not found');
    const data: UpdateSupplierInput = {
      ...(input.name !== undefined
        ? { name: required(input.name, 'name') }
        : {}),
      ...(input.cuit !== undefined
        ? { cuit: optional(input.cuit, 'cuit') }
        : {}),
      ...(input.phone !== undefined
        ? { phone: optional(input.phone, 'phone') }
        : {}),
      ...(input.email !== undefined
        ? { email: optional(input.email, 'email') }
        : {}),
    };
    if (data.cuit && data.cuit !== current.cuit) {
      const existing = await this.repository.findByCuit(data.cuit, tenant);
      if (existing && existing.id !== supplierId)
        throw new DuplicateEntityError(
          'Supplier CUIT already exists in this tenant',
        );
    }
    const updated = await this.repository.update(supplierId, tenant, data);
    if (!updated) throw new EntityNotFoundError('Supplier not found');
    return updated;
  }
}
export class DeactivateSupplierUseCase {
  constructor(private readonly repository: SupplierRepositoryPort) {}
  async execute(tenantId: string, id: string): Promise<SupplierRecord> {
    const updated = await this.repository.update(
      required(id, 'id'),
      required(tenantId, 'tenantId'),
      { active: false },
    );
    if (!updated) throw new EntityNotFoundError('Supplier not found');
    return updated;
  }
}
