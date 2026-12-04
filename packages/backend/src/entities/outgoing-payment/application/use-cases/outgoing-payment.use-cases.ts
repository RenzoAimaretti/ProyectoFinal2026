import {
  EntityNotFoundError,
  InvalidInputError,
  InvalidRelationError,
} from '../../domain/errors';
import { OutgoingPaymentRepositoryPort } from '../outgoing-payment.ports';
import {
  CreateOutgoingPaymentInput,
  OUTGOING_PAYMENT_METHODS,
  OutgoingPaymentFilters,
  OutgoingPaymentRecord,
} from '../outgoing-payment.types';

function required(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim())
    throw new InvalidInputError(`${field} is required`);
  return value.trim();
}
function date(value: unknown, field: string): Date {
  const result =
    typeof value === 'string' && value.trim() ? new Date(value) : null;
  if (!result || Number.isNaN(result.getTime()))
    throw new InvalidInputError(`${field} must be a valid date`);
  return result;
}
export class CreateOutgoingPaymentUseCase {
  constructor(private readonly repository: OutgoingPaymentRepositoryPort) {}
  async execute(
    companyId: string,
    tenantId: string,
    input: CreateOutgoingPaymentInput,
  ): Promise<OutgoingPaymentRecord> {
    const company = required(companyId, 'companyId');
    const tenant = required(tenantId, 'tenantId');
    const supplierId = required(input?.supplierId, 'supplierId');
    const paymentDate = date(input.date, 'date');
    if (
      typeof input.amount !== 'number' ||
      !Number.isFinite(input.amount) ||
      input.amount <= 0
    )
      throw new InvalidInputError('amount must be greater than 0');
    if (!OUTGOING_PAYMENT_METHODS.some((method) => method === input.method))
      throw new InvalidInputError('Invalid payment method');
    if (input.notes != null && typeof input.notes !== 'string')
      throw new InvalidInputError('notes must be a string or null');
    if (
      (await this.repository.findCompanyTenantId(company)) !== tenant ||
      (await this.repository.findSupplierTenantId(supplierId)) !== tenant
    )
      throw new InvalidRelationError(
        'Company and active supplier must belong to the caller tenant',
      );
    return this.repository.create({
      companyId: company,
      supplierId,
      date: paymentDate,
      amount: input.amount,
      method: input.method,
      notes: input.notes ?? null,
    });
  }
}
export class FindOutgoingPaymentUseCase {
  constructor(private readonly repository: OutgoingPaymentRepositoryPort) {}
  async execute(companyId: string, id: string): Promise<OutgoingPaymentRecord> {
    const row = await this.repository.find(
      required(id, 'id'),
      required(companyId, 'companyId'),
    );
    if (!row) throw new EntityNotFoundError('Outgoing payment not found');
    return row;
  }
}
export class ListOutgoingPaymentsUseCase {
  constructor(private readonly repository: OutgoingPaymentRepositoryPort) {}
  execute(
    companyId: string,
    query: { supplierId?: string; from?: string; to?: string },
  ): Promise<OutgoingPaymentRecord[]> {
    const filters: OutgoingPaymentFilters = {
      ...(query?.supplierId !== undefined
        ? { supplierId: required(query.supplierId, 'supplierId') }
        : {}),
      ...(query?.from !== undefined ? { from: date(query.from, 'from') } : {}),
      ...(query?.to !== undefined ? { to: date(query.to, 'to') } : {}),
    };
    if (filters.from && filters.to && filters.from > filters.to)
      throw new InvalidInputError('from must not be after to');
    return this.repository.list(required(companyId, 'companyId'), filters);
  }
}
