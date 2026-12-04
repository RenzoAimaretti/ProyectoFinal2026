import {
  EcheqOutgoingPaymentReaderPort,
  EcheqRepositoryPort,
} from '../echeq.ports';
import { EcheqRecord } from '../echeq.types';
import { SetEcheqOutgoingPaymentUseCase } from './set-echeq-outgoing-payment.use-case';
import {
  EntityNotFoundError,
  InvalidInputError,
  InvalidRelationError,
} from '../../domain/errors';

it('links only same-firma outgoing ECHEQ to EMITIDO, clears link without status transition', async () => {
  const now = new Date('2026-11-24');
  const issued: EcheqRecord = {
    id: 'issued',
    companyId: 'firm',
    paymentId: null,
    invoiceId: null,
    code: '1',
    issuer: 'issuer',
    amount: 100,
    direction: 'EMITIDO',
    dueDate: now,
    status: 'DEBITADO',
    settlementDate: now,
    notes: null,
    outgoingPaymentId: null,
    createdAt: now,
    updatedAt: now,
  };
  const received: EcheqRecord = {
    ...issued,
    id: 'received',
    direction: 'RECIBIDO',
    status: 'ACREDITADO',
  };
  const rows = [issued, received];
  const repository = {
    findByIdForCompany: jest.fn((id: string, companyId: string) =>
      Promise.resolve(
        rows.find((row) => row.id === id && row.companyId === companyId) ??
          null,
      ),
    ),
    setOutgoingPayment: jest.fn(
      (id: string, companyId: string, paymentId: string | null) => {
        const row = rows.find(
          (item) =>
            item.id === id &&
            item.companyId === companyId &&
            item.direction === 'EMITIDO',
        );
        if (!row) return Promise.resolve(null);
        row.outgoingPaymentId = paymentId;
        return Promise.resolve(row);
      },
    ),
  } as unknown as EcheqRepositoryPort & { setOutgoingPayment: jest.Mock };
  const payments: EcheqOutgoingPaymentReaderPort = {
    findMethodForCompany: (id, companyId) =>
      Promise.resolve(
        id === 'payment' && companyId === 'firm'
          ? 'ECHEQ'
          : id === 'cheque' && companyId === 'firm'
            ? 'CHEQUE'
            : null,
      ),
  };
  const useCase = new SetEcheqOutgoingPaymentUseCase(repository, payments);
  await expect(useCase.execute('firm', issued.id, 'foreign')).rejects.toThrow(
    EntityNotFoundError,
  );
  await expect(useCase.execute('firm', received.id, 'payment')).rejects.toThrow(
    InvalidRelationError,
  );
  await expect(useCase.execute('firm', issued.id, 'cheque')).rejects.toThrow(
    InvalidRelationError,
  );
  await expect(useCase.execute('other', issued.id, 'payment')).rejects.toThrow(
    EntityNotFoundError,
  );
  await expect(useCase.execute('firm', issued.id, undefined)).rejects.toThrow(
    InvalidInputError,
  );
  expect(repository.setOutgoingPayment).not.toHaveBeenCalled();
  await expect(
    useCase.execute('firm', issued.id, 'payment'),
  ).resolves.toMatchObject({
    outgoingPaymentId: 'payment',
    status: 'DEBITADO',
  });
  await expect(useCase.execute('firm', issued.id, null)).resolves.toMatchObject(
    { outgoingPaymentId: null, status: 'DEBITADO' },
  );
});
