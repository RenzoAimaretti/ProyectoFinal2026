import { SupplierRepositoryPort } from '../supplier.ports';
import { SupplierRecord } from '../supplier.types';
import {
  CreateSupplierUseCase,
  DeactivateSupplierUseCase,
} from './supplier.use-cases';
import { DuplicateEntityError } from '../../domain/errors';
import {
  CreateOutgoingPaymentUseCase,
  FindOutgoingPaymentUseCase,
} from '../../../outgoing-payment/application/use-cases/outgoing-payment.use-cases';
import { OutgoingPaymentRepositoryPort } from '../../../outgoing-payment/application/outgoing-payment.ports';
import { OutgoingPaymentRecord } from '../../../outgoing-payment/application/outgoing-payment.types';

it('keeps CUIT unique within one tenant, allows another tenant, and deactivating never deletes payments', async () => {
  const suppliers: SupplierRecord[] = [];
  const payments: OutgoingPaymentRecord[] = [];
  const now = new Date('2026-11-24');
  const repository: SupplierRepositoryPort = {
    list: (tenantId) =>
      Promise.resolve(suppliers.filter((s) => s.tenantId === tenantId)),
    find: (id, tenantId) =>
      Promise.resolve(
        suppliers.find((s) => s.id === id && s.tenantId === tenantId) ?? null,
      ),
    findByCuit: (cuit, tenantId) =>
      Promise.resolve(
        suppliers.find((s) => s.cuit === cuit && s.tenantId === tenantId) ??
          null,
      ),
    create: (data) => {
      const row: SupplierRecord = {
        ...data,
        id: `${suppliers.length + 1}`,
        cuit: data.cuit ?? null,
        phone: data.phone ?? null,
        email: data.email ?? null,
        active: true,
        createdAt: now,
        updatedAt: now,
        version: 1,
        deleted: false,
      };
      suppliers.push(row);
      return Promise.resolve(row);
    },
    update: (id, tenantId, data) => {
      const row = suppliers.find((s) => s.id === id && s.tenantId === tenantId);
      if (!row) return Promise.resolve(null);
      Object.assign(row, data);
      return Promise.resolve(row);
    },
  };
  const paymentRepository: OutgoingPaymentRepositoryPort = {
    findCompanyTenantId: () => Promise.resolve('tenant'),
    findSupplierTenantId: (id) =>
      Promise.resolve(
        suppliers.find((s) => s.id === id && s.active)?.tenantId ?? null,
      ),
    create: (data) => {
      const row = { ...data, id: 'payment', createdAt: now, updatedAt: now };
      payments.push(row);
      return Promise.resolve(row);
    },
    find: (id, companyId) =>
      Promise.resolve(
        payments.find((p) => p.id === id && p.companyId === companyId) ?? null,
      ),
    list: (companyId) =>
      Promise.resolve(payments.filter((p) => p.companyId === companyId)),
  };
  const create = new CreateSupplierUseCase(repository);
  const supplier = await create.execute('tenant', {
    name: 'Proveedor',
    cuit: '123',
  });
  await expect(
    create.execute('tenant', { name: 'Duplicado', cuit: '123' }),
  ).rejects.toThrow(DuplicateEntityError);
  await expect(
    create.execute('other', { name: 'Otra cuenta', cuit: '123' }),
  ).resolves.toMatchObject({ tenantId: 'other' });
  const outgoing = new CreateOutgoingPaymentUseCase(paymentRepository);
  await outgoing.execute('firm', 'tenant', {
    supplierId: supplier.id,
    date: '2026-11-24',
    amount: 100,
    method: 'EFECTIVO',
  });
  await new DeactivateSupplierUseCase(repository).execute(
    'tenant',
    supplier.id,
  );
  await expect(
    new FindOutgoingPaymentUseCase(paymentRepository).execute(
      'firm',
      'payment',
    ),
  ).resolves.toMatchObject({ supplierId: supplier.id });
  await expect(
    outgoing.execute('firm', 'tenant', {
      supplierId: supplier.id,
      date: '2026-11-24',
      amount: 100,
      method: 'EFECTIVO',
    }),
  ).rejects.toThrow();
});
