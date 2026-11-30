import { ChequePaymentReaderPort, ChequeRepositoryPort } from '../cheque.ports';
import {
  ChequeRecord,
  CreateChequeData,
  CreateChequeInput,
} from '../cheque.types';
import { ChangeChequeStatusUseCase } from './change-cheque-status.use-case';
import { CreateChequeUseCase } from './create-cheque.use-case';
import { FindChequeUseCase } from './find-cheque.use-case';
import { ListChequesUseCase } from './list-cheques.use-case';
import { SetChequePaymentUseCase } from './set-cheque-payment.use-case';
import { ChequeStatus } from '../../domain/cheque-status';
import {
  DuplicateEntityError,
  EntityNotFoundError,
  InvalidInputError,
  InvalidRelationError,
  InvalidStateTransitionError,
} from '../../domain/errors';

const now = new Date('2026-11-17T12:00:00Z');
const input: CreateChequeInput = {
  number: ' 001 ',
  issuer: ' Issuer ',
  dueDate: '2026-12-01',
  amount: 50,
};

function fixture() {
  const rows: ChequeRecord[] = [];
  const paymentRows: {
    id: string;
    companyId: string;
    method: string;
    clientId?: string;
  }[] = [];
  const invoiceRows: {
    id: string;
    companyId: string;
    clientId: string;
    status: string;
  }[] = [];
  const payments: ChequePaymentReaderPort = {
    findMethodForCompany(id, companyId) {
      return Promise.resolve(
        paymentRows.find((row) => row.id === id && row.companyId === companyId)
          ?.method ?? null,
      );
    },
  };
  let writes = 0;
  const repository: ChequeRepositoryPort = {
    findInvoiceForCompany: (id, companyId) =>
      Promise.resolve(
        invoiceRows.find(
          (row) => row.id === id && row.companyId === companyId,
        ) ?? null,
      ),
    findPaymentClientForCompany: (id, companyId) =>
      Promise.resolve(
        paymentRows.find((row) => row.id === id && row.companyId === companyId)
          ?.clientId ?? null,
      ),
    create(data: CreateChequeData) {
      if (
        rows.some(
          (row) =>
            row.companyId === data.companyId &&
            row.number === data.number &&
            row.issuer === data.issuer,
        )
      ) {
        return Promise.reject(new DuplicateEntityError('Duplicate cheque'));
      }
      const row: ChequeRecord = {
        ...data,
        id: `cheque-${rows.length + 1}`,
        receivedAt: now,
        createdAt: now,
        updatedAt: now,
      };
      rows.push(row);
      return Promise.resolve(row);
    },
    findByIdForCompany(id, companyId) {
      return Promise.resolve(
        rows.find((row) => row.id === id && row.companyId === companyId) ??
          null,
      );
    },
    findAllByCompany(companyId, status) {
      return Promise.resolve(
        rows.filter(
          (row) =>
            row.companyId === companyId && (!status || row.status === status),
        ),
      );
    },
    changeStatus(id, companyId, from, to) {
      writes += 1;
      const row = rows.find(
        (item) =>
          item.id === id &&
          item.companyId === companyId &&
          item.status === from,
      );
      if (!row) return Promise.resolve(null);
      row.status = to;
      return Promise.resolve(row);
    },
    setPayment(id, companyId, paymentId) {
      const row = rows.find(
        (item) => item.id === id && item.companyId === companyId,
      );
      if (!row) return Promise.resolve(null);
      row.paymentId = paymentId;
      return Promise.resolve(row);
    },
    history: () => Promise.resolve([]),
    attachPhotoIfAbsent: () => Promise.resolve(false),
    findPhotoForCompany: () => Promise.resolve(null),
  };
  return {
    rows,
    paymentRows,
    invoiceRows,
    repository,
    create: new CreateChequeUseCase(repository, payments),
    find: new FindChequeUseCase(repository),
    list: new ListChequesUseCase(repository),
    change: new ChangeChequeStatusUseCase(repository),
    setPayment: new SetChequePaymentUseCase(repository, payments),
    getWrites: () => writes,
  };
}

describe('Cheque use cases', () => {
  it('records invoice intent independently of collection and refuses foreign, annulled or different-client invoices', async () => {
    const { create, rows, invoiceRows, paymentRows } = fixture();
    invoiceRows.push({
      id: 'invoice',
      companyId: 'firm',
      clientId: 'client',
      status: 'EMITIDA',
    });
    paymentRows.push({
      id: 'collection',
      companyId: 'firm',
      clientId: 'other-client',
      method: 'CHEQUE',
    });
    await expect(
      create.execute('firm', { ...input, invoiceId: 'invoice' }),
    ).resolves.toMatchObject({ invoiceId: 'invoice', paymentId: null });
    await expect(
      create.execute('firm', { ...input, invoiceId: 'missing' }),
    ).rejects.toThrow(EntityNotFoundError);
    invoiceRows[0].companyId = 'other';
    await expect(
      create.execute('firm', { ...input, invoiceId: 'invoice' }),
    ).rejects.toThrow(EntityNotFoundError);
    invoiceRows[0].companyId = 'firm';
    invoiceRows[0].status = 'ANULADA';
    await expect(
      create.execute('firm', { ...input, invoiceId: 'invoice' }),
    ).rejects.toThrow(InvalidRelationError);
    invoiceRows[0].status = 'EMITIDA';
    await expect(
      create.execute('firm', {
        ...input,
        invoiceId: 'invoice',
        paymentId: 'collection',
      }),
    ).rejects.toThrow(InvalidRelationError);
    paymentRows[0].clientId = 'client';
    await expect(
      create.execute('firm', {
        ...input,
        number: '002',
        invoiceId: 'invoice',
        paymentId: 'collection',
      }),
    ).resolves.toMatchObject({ invoiceId: 'invoice', paymentId: 'collection' });
    expect(rows).toHaveLength(2);
  });
  it('creates in the caller firma with trimmed identifiers and initial status', async () => {
    const { create } = fixture();
    const row = await create.execute('firm', {
      ...input,
      companyId: 'other',
      status: 'COBRADO',
    } as CreateChequeInput);
    expect(row).toMatchObject({
      companyId: 'firm',
      number: '001',
      issuer: 'Issuer',
      status: 'EN_CARTERA',
      amount: 50,
    });
    expect(row.dueDate).toEqual(new Date('2026-12-01'));
  });

  it('rejects blank number or issuer, invalid due date and non-positive amount', async () => {
    const { create } = fixture();
    for (const bad of [
      { number: '  ' },
      { issuer: '\t' },
      { dueDate: 'invalid' },
      { amount: 0 },
      { amount: -1 },
      { amount: Number.NaN },
    ]) {
      await expect(
        create.execute('firm', { ...input, ...bad }),
      ).rejects.toThrow(InvalidInputError);
    }
  });

  it('links only a payment of the same firma with CHEQUE method', async () => {
    const { create, paymentRows } = fixture();
    paymentRows.push({ id: 'payment-1', companyId: 'firm', method: 'CHEQUE' });
    await expect(
      create.execute('firm', { ...input, paymentId: 'payment-1' }),
    ).resolves.toMatchObject({ companyId: 'firm', paymentId: 'payment-1' });
  });

  it('refuses linking a payment of another firma as not found without writing', async () => {
    const { create, paymentRows, rows } = fixture();
    paymentRows.push({
      id: 'payment-of-another-firma',
      companyId: 'other',
      method: 'CHEQUE',
    });
    await expect(
      create.execute('firm', {
        ...input,
        paymentId: 'payment-of-another-firma',
      }),
    ).rejects.toThrow(EntityNotFoundError);
    await expect(
      create.execute('firm', { ...input, paymentId: 'missing' }),
    ).rejects.toThrow('Payment not found');
    expect(rows).toHaveLength(0);
  });

  it('refuses a payment with another method as an invalid relation', async () => {
    const { create, paymentRows, rows } = fixture();
    paymentRows.push({ id: 'payment-1', companyId: 'firm', method: 'ECHEQ' });
    await expect(
      create.execute('firm', { ...input, paymentId: 'payment-1' }),
    ).rejects.toThrow(InvalidRelationError);
    expect(rows).toHaveLength(0);
  });

  it('creates without a payment link', async () => {
    const { create } = fixture();
    await expect(create.execute('firm', input)).resolves.toMatchObject({
      paymentId: null,
    });
  });

  it('sets and clears a collected cheque payment without changing status or history', async () => {
    const { create, change, setPayment, paymentRows, rows, getWrites } =
      fixture();
    paymentRows.push({ id: 'paid', companyId: 'firm', method: 'CHEQUE' });
    const row = await create.execute('firm', input);
    await change.execute('firm', row.id, 'DEPOSITADO', 'actor');
    await change.execute('firm', row.id, 'COBRADO', 'actor');
    const writes = getWrites();
    await expect(
      setPayment.execute('firm', row.id, 'paid'),
    ).resolves.toMatchObject({ paymentId: 'paid', status: 'COBRADO' });
    await expect(
      setPayment.execute('firm', row.id, null),
    ).resolves.toMatchObject({ paymentId: null, status: 'COBRADO' });
    expect(rows[0].paymentId).toBeNull();
    expect(getWrites()).toBe(writes);
  });

  it('refuses a different-client collection for a cheque destination invoice, but links the matching client', async () => {
    const { create, setPayment, paymentRows, invoiceRows, rows } = fixture();
    invoiceRows.push({
      id: 'invoice',
      companyId: 'firm',
      clientId: 'client',
      status: 'EMITIDA',
    });
    paymentRows.push(
      {
        id: 'wrong-client',
        companyId: 'firm',
        clientId: 'other',
        method: 'CHEQUE',
      },
      {
        id: 'matching',
        companyId: 'firm',
        clientId: 'client',
        method: 'CHEQUE',
      },
    );
    const row = await create.execute('firm', {
      ...input,
      invoiceId: 'invoice',
    });
    await expect(
      setPayment.execute('firm', row.id, 'wrong-client'),
    ).rejects.toThrow(InvalidRelationError);
    expect(rows[0].paymentId).toBeNull();
    await expect(
      setPayment.execute('firm', row.id, 'matching'),
    ).resolves.toMatchObject({ paymentId: 'matching' });
    invoiceRows[0].companyId = 'other';
    await expect(
      setPayment.execute('firm', row.id, 'wrong-client'),
    ).rejects.toThrow(EntityNotFoundError);
    expect(rows[0].paymentId).toBe('matching');
  });

  it('rejects foreign, missing, wrong-method and malformed payments without writing', async () => {
    const { create, setPayment, paymentRows, rows } = fixture();
    const row = await create.execute('firm', input);
    paymentRows.push(
      { id: 'foreign', companyId: 'other', method: 'CHEQUE' },
      { id: 'wrong', companyId: 'firm', method: 'ECHEQ' },
    );
    await expect(setPayment.execute('firm', row.id, 'foreign')).rejects.toThrow(
      EntityNotFoundError,
    );
    await expect(setPayment.execute('firm', row.id, 'missing')).rejects.toThrow(
      EntityNotFoundError,
    );
    await expect(setPayment.execute('firm', row.id, 'wrong')).rejects.toThrow(
      InvalidRelationError,
    );
    await expect(setPayment.execute('firm', row.id, undefined)).rejects.toThrow(
      InvalidInputError,
    );
    await expect(setPayment.execute('firm', row.id, ' ')).rejects.toThrow(
      InvalidInputError,
    );
    await expect(setPayment.execute('other', row.id, null)).rejects.toThrow(
      EntityNotFoundError,
    );
    expect(rows[0].paymentId).toBeNull();
  });

  it('reports duplicate number and issuer only in the same firma', async () => {
    const { create } = fixture();
    await create.execute('firm', input);
    await expect(create.execute('firm', input)).rejects.toThrow(
      DuplicateEntityError,
    );
    await expect(create.execute('other', input)).resolves.toMatchObject({
      companyId: 'other',
    });
  });

  it.each<[ChequeStatus, ChequeStatus, ChequeStatus[]]>([
    ['EN_CARTERA', 'DEPOSITADO', []],
    ['EN_CARTERA', 'ENDOSADO', []],
    ['EN_CARTERA', 'RECHAZADO', []],
    ['DEPOSITADO', 'COBRADO', ['DEPOSITADO']],
    ['DEPOSITADO', 'RECHAZADO', ['DEPOSITADO']],
  ])('allows %s -> %s', async (_from, target, steps) => {
    const { create, change } = fixture();
    const cheque = await create.execute('firm', input);
    for (const status of steps)
      await change.execute('firm', cheque.id, status, 'actor');
    await expect(
      change.execute(
        'firm',
        cheque.id,
        target,
        'actor',
        target === 'RECHAZADO' ? 'rejected' : undefined,
      ),
    ).resolves.toMatchObject({ status: target });
  });

  it.each<ChequeStatus>(['COBRADO', 'RECHAZADO', 'ENDOSADO'])(
    'refuses a transition from terminal %s without writing',
    async (terminal) => {
      const { create, change, getWrites } = fixture();
      const row = await create.execute('firm', input);
      if (terminal === 'COBRADO')
        await change.execute('firm', row.id, 'DEPOSITADO', 'actor');
      await change.execute(
        'firm',
        row.id,
        terminal,
        'actor',
        terminal === 'RECHAZADO' ? 'rejected' : undefined,
      );
      const before = getWrites();
      await expect(
        change.execute('firm', row.id, 'DEPOSITADO', 'actor'),
      ).rejects.toThrow(InvalidStateTransitionError);
      expect(getWrites()).toBe(before);
    },
  );

  it('refuses skipping deposit and invalid targets before writing', async () => {
    const { create, change, getWrites } = fixture();
    const row = await create.execute('firm', input);
    await expect(
      change.execute('firm', row.id, 'COBRADO', 'actor'),
    ).rejects.toThrow(InvalidStateTransitionError);
    await expect(
      change.execute('firm', row.id, 'UNKNOWN' as ChequeStatus, 'actor'),
    ).rejects.toThrow(InvalidInputError);
    expect(getWrites()).toBe(0);
  });

  it('does not reveal another firma cheque on find, update or filtered listing', async () => {
    const { create, find, list, change } = fixture();
    const row = await create.execute('firm', input);
    await expect(find.execute(row.id, 'other')).rejects.toThrow(
      EntityNotFoundError,
    );
    await expect(
      change.execute('other', row.id, 'DEPOSITADO', 'actor'),
    ).rejects.toThrow(EntityNotFoundError);
    expect(await list.execute('other')).toEqual([]);
    expect((await find.execute(row.id, 'firm')).status).toBe('EN_CARTERA');
  });

  it('filters listings by status only within the caller firma', async () => {
    const { create, change, list } = fixture();
    const row = await create.execute('firm', input);
    await create.execute('firm', { ...input, number: '002' });
    await create.execute('other', input);
    await change.execute('firm', row.id, 'DEPOSITADO', 'actor');
    expect(
      (await list.execute('firm', 'DEPOSITADO')).map((item) => item.id),
    ).toEqual([row.id]);
    expect(await list.execute('other', 'DEPOSITADO')).toEqual([]);
    await expect(list.execute('firm', 'WRONG' as ChequeStatus)).rejects.toThrow(
      InvalidInputError,
    );
  });
});
