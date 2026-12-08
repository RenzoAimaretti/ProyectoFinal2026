import { OutgoingPaymentRepositoryPort } from '../outgoing-payment.ports';
import { OutgoingPaymentRecord } from '../outgoing-payment.types';
import {
  CreateOutgoingPaymentUseCase,
  FindOutgoingPaymentUseCase,
  ListOutgoingPaymentsUseCase,
} from './outgoing-payment.use-cases';
import {
  EntityNotFoundError,
  InvalidInputError,
  InvalidRelationError,
} from '../../domain/errors';

it('scopes outgoing payments to the caller firma and validates amount, supplier and filters', async () => {
  const rows: OutgoingPaymentRecord[] = [];
  const now = new Date('2026-11-24');
  const repository: OutgoingPaymentRepositoryPort = {
    findCompanyTenantId: () => Promise.resolve('tenant'),
    findSupplierTenantId: (id) =>
      Promise.resolve(id === 'supplier' ? 'tenant' : 'other'),
    create: (data) => {
      const row = { ...data, id: 'payment', createdAt: now, updatedAt: now };
      rows.push(row);
      return Promise.resolve(row);
    },
    find: (id, companyId) =>
      Promise.resolve(
        rows.find((row) => row.id === id && row.companyId === companyId) ??
          null,
      ),
    list: (companyId, filters) =>
      Promise.resolve(
        rows.filter(
          (row) =>
            row.companyId === companyId &&
            (!filters.supplierId || filters.supplierId === row.supplierId) &&
            (!filters.from || row.date >= filters.from) &&
            (!filters.to || row.date <= filters.to),
        ),
      ),
  };
  const create = new CreateOutgoingPaymentUseCase(repository);
  const input = {
    supplierId: 'supplier',
    date: '2026-11-24',
    amount: 10,
    method: 'ECHEQ' as const,
  };
  await expect(
    create.execute('firm', 'tenant', { ...input, amount: 0 }),
  ).rejects.toThrow(InvalidInputError);
  await expect(
    create.execute('firm', 'tenant', { ...input, amount: -1 }),
  ).rejects.toThrow(InvalidInputError);
  await expect(
    create.execute('firm', 'tenant', { ...input, supplierId: 'foreign' }),
  ).rejects.toThrow(InvalidRelationError);
  await create.execute('firm', 'tenant', input);
  await expect(
    new FindOutgoingPaymentUseCase(repository).execute('other-firm', 'payment'),
  ).rejects.toThrow(EntityNotFoundError);
  await expect(
    new ListOutgoingPaymentsUseCase(repository).execute('other-firm', {}),
  ).resolves.toEqual([]);
  await expect(
    new ListOutgoingPaymentsUseCase(repository).execute('firm', {
      supplierId: 'supplier',
      from: '2026-11-01',
      to: '2026-12-01',
    }),
  ).resolves.toHaveLength(1);
});
