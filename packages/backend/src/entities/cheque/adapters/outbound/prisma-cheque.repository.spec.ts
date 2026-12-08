import { PrismaService } from '../../../../prisma/prisma.service';
import { PrismaChequeRepository } from './prisma-cheque.repository';

describe('PrismaChequeRepository detail photo state', () => {
  it('reports photo keys on firma-scoped detail', async () => {
    const findFirst = jest.fn().mockResolvedValue({
      id: 'id',
      companyId: 'firm',
      invoiceId: 'invoice',
      frontPhotoKey: 'private-uuid',
      backPhotoKey: null,
    });
    const repository = new PrismaChequeRepository({
      cheque: { findFirst },
    } as unknown as PrismaService);
    const detail = await repository.findByIdForCompany('id', 'firm');
    expect(detail).toMatchObject({
      invoiceId: 'invoice',
      frontPhotoKey: 'private-uuid',
      backPhotoKey: null,
    });
    expect(findFirst).toHaveBeenCalledWith({
      where: { id: 'id', companyId: 'firm' },
    });
  });
});

describe('PrismaChequeRepository payment link', () => {
  it('updates only the caller firma without creating a status history row', async () => {
    const updateMany = jest
      .fn()
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });
    const findFirst = jest.fn().mockResolvedValue({
      id: 'id',
      companyId: 'firm',
      paymentId: 'paid',
      frontPhotoKey: 'private-uuid',
    });
    const repository = new PrismaChequeRepository({
      cheque: { updateMany, findFirst },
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

describe('PrismaChequeRepository status audit', () => {
  it('writes a scoped audit row in the same transaction after a successful conditional update', async () => {
    const updateMany = jest.fn(() => Promise.resolve({ count: 1 }));
    const create = jest.fn(() => Promise.resolve({ id: 'event' }));
    const findFirst = jest.fn(() =>
      Promise.resolve({
        id: 'id',
        companyId: 'firm',
        status: 'RECHAZADO',
        frontPhotoKey: 'private-uuid',
        frontPhotoMime: 'image/png',
      }),
    );
    const tx = {
      cheque: { updateMany, findFirst },
      instrumentStatusChange: { create },
    };
    const transaction = jest.fn(
      (callback: (client: typeof tx) => Promise<unknown>) => callback(tx),
    );
    const repository = new PrismaChequeRepository({
      $transaction: transaction,
    } as unknown as PrismaService);
    const changed = await repository.changeStatus(
      'id',
      'firm',
      'EN_CARTERA',
      'RECHAZADO',
      'actor',
      'reason',
    );
    expect(changed).not.toHaveProperty('frontPhotoKey');
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(updateMany).toHaveBeenCalledWith({
      where: { id: 'id', companyId: 'firm', status: 'EN_CARTERA' },
      data: { status: 'RECHAZADO' },
    });
    expect(create).toHaveBeenCalledWith({
      data: {
        companyId: 'firm',
        instrument: 'CHEQUE',
        instrumentId: 'id',
        fromStatus: 'EN_CARTERA',
        toStatus: 'RECHAZADO',
        changedBy: 'actor',
        reason: 'reason',
      },
    });
    expect(findFirst).toHaveBeenCalledTimes(1);
  });

  it('never audits a lost race and propagates an audit write failure to roll back the transaction', async () => {
    const updateMany = jest.fn(() => Promise.resolve({ count: 0 }));
    const create = jest.fn(() => Promise.reject(new Error('audit failure')));
    const tx = {
      cheque: { updateMany, findFirst: jest.fn() },
      instrumentStatusChange: { create },
    };
    const transaction = jest.fn(
      (callback: (client: typeof tx) => Promise<unknown>) => callback(tx),
    );
    const repository = new PrismaChequeRepository({
      $transaction: transaction,
    } as unknown as PrismaService);
    await expect(
      repository.changeStatus(
        'id',
        'firm',
        'EN_CARTERA',
        'DEPOSITADO',
        'actor',
      ),
    ).resolves.toBeNull();
    expect(create).not.toHaveBeenCalled();
    updateMany.mockResolvedValue({ count: 1 });
    await expect(
      repository.changeStatus(
        'id',
        'firm',
        'EN_CARTERA',
        'DEPOSITADO',
        'actor',
      ),
    ).rejects.toThrow('audit failure');
  });
});
