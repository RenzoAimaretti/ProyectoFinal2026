import {
  EcheqClockPort,
  EcheqPaymentReaderPort,
  EcheqRepositoryPort,
} from '../echeq.ports';
import { CreateEcheqData, CreateEcheqInput, EcheqRecord } from '../echeq.types';
import { EcheqStatus } from '../../domain/echeq.rules';
import {
  DuplicateEntityError,
  EntityNotFoundError,
  InvalidInputError,
  InvalidRelationError,
  InvalidStateTransitionError,
} from '../../domain/errors';
import { ConciliateEcheqUseCase } from './conciliate-echeq.use-case';
import { CreateEcheqUseCase } from './create-echeq.use-case';
import { FindEcheqUseCase } from './find-echeq.use-case';
import { ListEcheqsUseCase } from './list-echeqs.use-case';
import { ListPendingEcheqsUseCase } from './list-pending-echeqs.use-case';
import { RejectEcheqUseCase } from './reject-echeq.use-case';
import { SetEcheqPaymentUseCase } from './set-echeq-payment.use-case';

const now = new Date('2026-11-18T12:00:00Z');
const input: CreateEcheqInput = {
  code: ' 001 ',
  issuer: ' Issuer ',
  amount: 50,
  direction: 'RECIBIDO',
  dueDate: '2026-11-20',
};

function fixture() {
  const rows: EcheqRecord[] = [];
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
  const payments: EcheqPaymentReaderPort = {
    findMethodForCompany(id, companyId) {
      return Promise.resolve(
        paymentRows.find((row) => row.id === id && row.companyId === companyId)
          ?.method ?? null,
      );
    },
  };
  let writes = 0;
  const repository: EcheqRepositoryPort = {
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
    create(data: CreateEcheqData) {
      if (
        rows.some(
          (row) => row.companyId === data.companyId && row.code === data.code,
        )
      )
        return Promise.reject(new DuplicateEntityError('Duplicate eCheq'));
      const row = {
        ...data,
        id: `echeq-${rows.length + 1}`,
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
    changeStatus(id, companyId, from, to, settlementDate, notes) {
      writes += 1;
      const row = rows.find(
        (item) =>
          item.id === id &&
          item.companyId === companyId &&
          item.status === from,
      );
      if (!row) return Promise.resolve(null);
      row.status = to;
      row.settlementDate = settlementDate;
      if (notes !== undefined) row.notes = notes;
      return Promise.resolve(row);
    },
    setOutgoingPayment(id, companyId, outgoingPaymentId) {
      const row = rows.find(
        (item) =>
          item.id === id &&
          item.companyId === companyId &&
          item.direction === 'EMITIDO',
      );
      if (!row) return Promise.resolve(null);
      row.outgoingPaymentId = outgoingPaymentId;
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
  const clock: EcheqClockPort = { now: () => now };
  return {
    rows,
    paymentRows,
    invoiceRows,
    repository,
    create: new CreateEcheqUseCase(repository, payments),
    find: new FindEcheqUseCase(repository),
    list: new ListEcheqsUseCase(repository),
    pending: new ListPendingEcheqsUseCase(repository, clock),
    conciliate: new ConciliateEcheqUseCase(repository),
    reject: new RejectEcheqUseCase(repository),
    setPayment: new SetEcheqPaymentUseCase(repository, payments),
    getWrites: () => writes,
  };
}

describe('Echeq use cases', () => {
  it('records invoice intent without collection, and checks firma, status and collection client', async () => {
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
      method: 'ECHEQ',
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
        code: '002',
        invoiceId: 'invoice',
        paymentId: 'collection',
      }),
    ).resolves.toMatchObject({ invoiceId: 'invoice', paymentId: 'collection' });
    expect(rows).toHaveLength(2);
  });
  it('creates pending in caller firma without settlement or payment', async () => {
    const { create } = fixture();
    const row = await create.execute('firm', {
      ...input,
      companyId: 'other',
      status: 'DEBITADO',
    } as CreateEcheqInput);
    expect(row).toMatchObject({
      companyId: 'firm',
      code: '001',
      issuer: 'Issuer',
      status: 'PENDIENTE',
      settlementDate: null,
      paymentId: null,
    });
  });

  it('rejects blank code/issuer, invalid direction/date and non-positive amount', async () => {
    const { create } = fixture();
    for (const bad of [
      { code: ' ' },
      { issuer: '\t' },
      { direction: 'UNKNOWN' },
      { dueDate: 'invalid' },
      { amount: 0 },
      { amount: -1 },
      { amount: Number.NaN },
    ])
      await expect(
        create.execute('firm', { ...input, ...bad } as CreateEcheqInput),
      ).rejects.toThrow(InvalidInputError);
  });

  it('links only a payment of the same firma with ECHEQ method', async () => {
    const { create, paymentRows } = fixture();
    paymentRows.push({ id: 'payment-1', companyId: 'firm', method: 'ECHEQ' });
    await expect(
      create.execute('firm', { ...input, paymentId: 'payment-1' }),
    ).resolves.toMatchObject({ companyId: 'firm', paymentId: 'payment-1' });
  });

  it('refuses linking another firma payment as not found without writing', async () => {
    const { create, paymentRows, rows } = fixture();
    paymentRows.push({
      id: 'other-payment',
      companyId: 'other',
      method: 'ECHEQ',
    });
    await expect(
      create.execute('firm', { ...input, paymentId: 'other-payment' }),
    ).rejects.toThrow(EntityNotFoundError);
    await expect(
      create.execute('firm', { ...input, paymentId: 'missing' }),
    ).rejects.toThrow('Payment not found');
    expect(rows).toHaveLength(0);
  });

  it('refuses a payment with another method as an invalid relation', async () => {
    const { create, paymentRows, rows } = fixture();
    paymentRows.push({ id: 'payment-1', companyId: 'firm', method: 'CHEQUE' });
    await expect(
      create.execute('firm', { ...input, paymentId: 'payment-1' }),
    ).rejects.toThrow(InvalidRelationError);
    expect(rows).toHaveLength(0);
  });

  it('does not create an emitted eCheq with a collection', async () => {
    const { create, paymentRows, rows } = fixture();
    paymentRows.push({ id: 'paid', companyId: 'firm', method: 'ECHEQ' });
    await expect(
      create.execute('firm', {
        ...input,
        direction: 'EMITIDO',
        paymentId: 'paid',
      }),
    ).rejects.toThrow(InvalidRelationError);
    expect(rows).toHaveLength(0);
  });

  it('sets and clears a settled received eCheq payment without changing status', async () => {
    const { create, conciliate, setPayment, paymentRows, getWrites } =
      fixture();
    paymentRows.push({ id: 'paid', companyId: 'firm', method: 'ECHEQ' });
    const row = await create.execute('firm', input);
    await conciliate.execute(
      'firm',
      row.id,
      'ACREDITADO',
      '2026-11-19',
      'actor',
    );
    const writes = getWrites();
    await expect(
      setPayment.execute('firm', row.id, 'paid'),
    ).resolves.toMatchObject({ paymentId: 'paid', status: 'ACREDITADO' });
    await expect(
      setPayment.execute('firm', row.id, null),
    ).resolves.toMatchObject({ paymentId: null, status: 'ACREDITADO' });
    expect(getWrites()).toBe(writes);
  });

  it('refuses a different-client collection for an eCheq destination invoice, but links the matching client', async () => {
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
        method: 'ECHEQ',
      },
      {
        id: 'matching',
        companyId: 'firm',
        clientId: 'client',
        method: 'ECHEQ',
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

  it('rejects foreign, missing, wrong-method, emitted and malformed links', async () => {
    const { create, setPayment, paymentRows, rows } = fixture();
    const row = await create.execute('firm', input);
    const emitted = await create.execute('firm', {
      ...input,
      code: 'emitted',
      direction: 'EMITIDO',
    });
    paymentRows.push(
      { id: 'foreign', companyId: 'other', method: 'ECHEQ' },
      { id: 'wrong', companyId: 'firm', method: 'CHEQUE' },
      { id: 'paid', companyId: 'firm', method: 'ECHEQ' },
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
    await expect(
      setPayment.execute('firm', emitted.id, 'paid'),
    ).rejects.toThrow(InvalidRelationError);
    await expect(
      setPayment.execute('firm', emitted.id, 'foreign'),
    ).rejects.toThrow(EntityNotFoundError);
    await expect(setPayment.execute('firm', row.id, undefined)).rejects.toThrow(
      InvalidInputError,
    );
    await expect(setPayment.execute('other', row.id, null)).rejects.toThrow(
      EntityNotFoundError,
    );
    expect(rows.every((item) => item.paymentId === null)).toBe(true);
  });

  it('conflicts on repeated code only within the same firma', async () => {
    const { create } = fixture();
    await create.execute('firm', input);
    await expect(create.execute('firm', input)).rejects.toThrow(
      DuplicateEntityError,
    );
    await expect(create.execute('other', input)).resolves.toMatchObject({
      companyId: 'other',
    });
  });

  it.each([
    ['RECIBIDO', 'ACREDITADO'],
    ['EMITIDO', 'DEBITADO'],
  ] as const)(
    'conciliates %s as %s with a settlement date and refuses double conciliation',
    async (direction, target) => {
      const { create, conciliate, getWrites } = fixture();
      const row = await create.execute('firm', { ...input, direction });
      await expect(
        conciliate.execute('firm', row.id, target, '2026-11-19', 'actor'),
      ).resolves.toMatchObject({
        status: target,
        settlementDate: new Date('2026-11-19'),
      });
      const before = getWrites();
      await expect(
        conciliate.execute('firm', row.id, target, '2026-11-20', 'actor'),
      ).rejects.toThrow(InvalidStateTransitionError);
      expect(getWrites()).toBe(before);
    },
  );

  it.each([
    ['RECIBIDO', 'DEBITADO'],
    ['EMITIDO', 'ACREDITADO'],
  ] as const)('refuses %s settling as %s', async (direction, wrong) => {
    const { create, conciliate, getWrites } = fixture();
    const row = await create.execute('firm', { ...input, direction });
    await expect(
      conciliate.execute('firm', row.id, wrong, '2026-11-19', 'actor'),
    ).rejects.toThrow(InvalidStateTransitionError);
    expect(getWrites()).toBe(0);
  });

  it('requires a valid settlement date and rejects rejection through conciliation', async () => {
    const { create, conciliate } = fixture();
    const row = await create.execute('firm', input);
    await expect(
      conciliate.execute('firm', row.id, 'ACREDITADO', 'invalid', 'actor'),
    ).rejects.toThrow(InvalidInputError);
    await expect(
      conciliate.execute('firm', row.id, 'RECHAZADO', '2026-11-19', 'actor'),
    ).rejects.toThrow(InvalidStateTransitionError);
  });

  it('rejects without settlement, keeps reason, and refuses later conciliation', async () => {
    const { create, reject, conciliate, getWrites } = fixture();
    const row = await create.execute('firm', input);
    await expect(
      reject.execute('firm', row.id, 'bad signature', 'actor'),
    ).resolves.toMatchObject({
      status: 'RECHAZADO',
      settlementDate: null,
      notes: 'bad signature',
    });
    const before = getWrites();
    await expect(
      conciliate.execute('firm', row.id, 'ACREDITADO', '2026-11-20', 'actor'),
    ).rejects.toThrow(InvalidStateTransitionError);
    await expect(
      reject.execute('firm', row.id, undefined, 'actor'),
    ).rejects.toThrow(InvalidStateTransitionError);
    expect(getWrites()).toBe(before);
  });

  it('hides another firma by id, listing, pending inbox and writes', async () => {
    const { create, find, list, pending, conciliate, reject } = fixture();
    const row = await create.execute('firm', input);
    await expect(find.execute(row.id, 'other')).rejects.toThrow(
      EntityNotFoundError,
    );
    await expect(
      conciliate.execute('other', row.id, 'ACREDITADO', '2026-11-19', 'actor'),
    ).rejects.toThrow(EntityNotFoundError);
    await expect(
      reject.execute('other', row.id, undefined, 'actor'),
    ).rejects.toThrow(EntityNotFoundError);
    expect(await list.execute('other')).toEqual([]);
    expect(await list.execute('other', 'PENDIENTE')).toEqual([]);
    expect(await pending.execute('other')).toEqual([]);
  });

  it('lists pending by dueDate and flags only strictly past calendar dates', async () => {
    const { create, pending, list, conciliate } = fixture();
    const later = await create.execute('firm', {
      ...input,
      code: 'later',
      dueDate: '2026-11-20',
    });
    const overdue = await create.execute('firm', {
      ...input,
      code: 'past',
      dueDate: '2026-11-17',
    });
    const today = await create.execute('firm', {
      ...input,
      code: 'today',
      dueDate: '2026-11-18',
    });
    await create.execute('other', {
      ...input,
      code: 'foreign',
      dueDate: '2026-11-16',
    });
    await conciliate.execute(
      'firm',
      later.id,
      'ACREDITADO',
      '2026-11-20',
      'actor',
    );
    expect(
      (await pending.execute('firm')).map(({ id, overdue: late }) => [
        id,
        late,
      ]),
    ).toEqual([
      [overdue.id, true],
      [today.id, false],
    ]);
    expect(
      (await list.execute('firm', 'ACREDITADO')).map(({ id }) => id),
    ).toEqual([later.id]);
    expect(() => list.execute('firm', 'INVALID' as EcheqStatus)).toThrow(
      InvalidInputError,
    );
  });
});
