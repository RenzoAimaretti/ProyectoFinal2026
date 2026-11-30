import { PrismaService } from '../../../../prisma/prisma.service';
import { PrismaEcheqRepository } from './prisma-echeq.repository';

describe('PrismaEcheqRepository detail photo state', () => {
  it('reports photo key on firma-scoped detail', async () => {
    const findFirst = jest.fn().mockResolvedValue({
      id: 'id',
      companyId: 'firm',
      invoiceId: 'invoice',
      receiptPhotoKey: 'private-uuid',
    });
    const repository = new PrismaEcheqRepository({
      echeq: { findFirst },
    } as unknown as PrismaService);
    const detail = await repository.findByIdForCompany('id', 'firm');
    expect(detail).toMatchObject({
      invoiceId: 'invoice',
      receiptPhotoKey: 'private-uuid',
    });
    expect(findFirst).toHaveBeenCalledWith({
      where: { id: 'id', companyId: 'firm' },
    });
  });
});

describe('PrismaEcheqRepository payment link', () => {
  it('updates only the caller firma without creating a status history row', async () => {
    const updateMany = jest
      .fn()
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });
    const findFirst = jest.fn().mockResolvedValue({
      id: 'id',
      companyId: 'firm',
      paymentId: 'paid',
      receiptPhotoKey: 'private-uuid',
    });
    const repository = new PrismaEcheqRepository({
      echeq: { updateMany, findFirst },
    } as unknown as PrismaService);
    await expect(
      repository.setPayment('id', 'firm', 'paid'),
    ).resolves.toMatchObject({ paymentId: 'paid' });
    expect(updateMany).toHaveBeenCalledWith({
      where: { id: 'id', companyId: 'firm' },
      data: { paymentId: 'paid' },
    });
    expect(findFirst).toHaveBeenCalledWith({
      where: { id: 'id', companyId: 'firm' },
    });
    await expect(
      repository.setPayment('id', 'other', null),
    ).resolves.toBeNull();
    expect(findFirst).toHaveBeenCalledTimes(1);
  });
});

describe('PrismaEcheqRepository status audit', () => {
  it('atomically writes status and history, with the actor and rejection reason', async () => {
    const updateMany = jest.fn(() => Promise.resolve({ count: 1 }));
    const create = jest.fn(() => Promise.resolve({ id: 'event' }));
    const findFirst = jest.fn(() =>
      Promise.resolve({
        id: 'id',
        status: 'RECHAZADO',
        receiptPhotoKey: 'private-uuid',
        receiptPhotoMime: 'application/pdf',
      }),
    );
    const tx = {
      echeq: { updateMany, findFirst },
      instrumentStatusChange: { create },
    };
    const transaction = jest.fn(
      (callback: (client: typeof tx) => Promise<unknown>) => callback(tx),
    );
    const repository = new PrismaEcheqRepository({
      $transaction: transaction,
    } as unknown as PrismaService);
    const changed = await repository.changeStatus(
      'id',
      'firm',
      'PENDIENTE',
      'RECHAZADO',
      null,
      'reason',
      'actor',
      'reason',
    );
    expect(changed).not.toHaveProperty('receiptPhotoKey');
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(updateMany).toHaveBeenCalledWith({
      where: { id: 'id', companyId: 'firm', status: 'PENDIENTE' },
      data: { status: 'RECHAZADO', settlementDate: null, notes: 'reason' },
    });
    expect(create).toHaveBeenCalledWith({
      data: {
        companyId: 'firm',
        instrument: 'ECHEQ',
        instrumentId: 'id',
        fromStatus: 'PENDIENTE',
        toStatus: 'RECHAZADO',
        changedBy: 'actor',
        reason: 'reason',
      },
    });
  });

  it('does not audit a lost race or swallow an audit failure', async () => {
    const updateMany = jest.fn(() => Promise.resolve({ count: 0 }));
    const create = jest.fn(() => Promise.reject(new Error('audit failure')));
    const tx = {
      echeq: { updateMany, findFirst: jest.fn() },
      instrumentStatusChange: { create },
    };
    const transaction = jest.fn(
      (callback: (client: typeof tx) => Promise<unknown>) => callback(tx),
    );
    const repository = new PrismaEcheqRepository({
      $transaction: transaction,
    } as unknown as PrismaService);
    await expect(
      repository.changeStatus(
        'id',
        'firm',
        'PENDIENTE',
        'ACREDITADO',
        new Date('2026-11-19'),
        undefined,
        'actor',
      ),
    ).resolves.toBeNull();
    expect(create).not.toHaveBeenCalled();
    updateMany.mockResolvedValue({ count: 1 });
    await expect(
      repository.changeStatus(
        'id',
        'firm',
        'PENDIENTE',
        'ACREDITADO',
        new Date('2026-11-19'),
        undefined,
        'actor',
      ),
    ).rejects.toThrow('audit failure');
  });
});
