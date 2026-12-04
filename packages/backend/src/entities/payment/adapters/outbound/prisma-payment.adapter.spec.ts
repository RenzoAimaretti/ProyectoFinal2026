import { PrismaService } from '../../../../prisma/prisma.service';
import { PrismaPaymentAdapter } from './prisma-payment.adapter';

const date = new Date('2026-11-19');

describe('PrismaPaymentAdapter correction settlement', () => {
  it('locks old and new invoice in sorted order, reverts uncovered and audits each transition', async () => {
    const payment = {
      id: 'payment-1',
      companyId: 'firm',
      clientId: 'client',
      kind: 'FACTURADO',
      invoiceId: 'z',
      amount: 100,
      date,
    };
    const invoices = new Map([
      ['z', { status: 'COBRADA', totalAmount: 100, clientId: 'client' }],
      ['a', { status: 'EMITIDA', totalAmount: 60, clientId: 'client' }],
    ]);
    const locks: string[] = [];
    const audit: Array<Record<string, string>> = [];
    const tx = {
      $queryRaw: jest.fn((parts: TemplateStringsArray, id: string) => {
        locks.push(
          `${parts[0].includes('"Invoice"') ? 'invoice' : 'payment'}:${id}`,
        );
        return Promise.resolve([]);
      }),
      payment: {
        findFirst: jest.fn(() => Promise.resolve({ ...payment })),
        update: jest.fn(
          ({ data }: { data: { invoiceId: string; amount: number } }) => {
            Object.assign(payment, data);
            return Promise.resolve({ ...payment });
          },
        ),
        aggregate: jest.fn(({ where }: { where: { invoiceId: string } }) =>
          Promise.resolve({
            _sum: {
              amount:
                where.invoiceId === payment.invoiceId ? payment.amount : null,
            },
          }),
        ),
      },
      invoice: {
        findFirst: jest.fn(({ where }: { where: { id: string } }) =>
          Promise.resolve(
            invoices.has(where.id) ? { ...invoices.get(where.id)! } : null,
          ),
        ),
        update: jest.fn(
          ({
            where,
            data,
          }: {
            where: { id: string };
            data: { status: string };
          }) => {
            Object.assign(invoices.get(where.id)!, data);
            return Promise.resolve(invoices.get(where.id));
          },
        ),
      },
      instrumentStatusChange: {
        create: jest.fn(({ data }: { data: Record<string, string> }) => {
          audit.push(data);
          return Promise.resolve(data);
        }),
      },
    };
    const prisma = {
      $transaction: (fn: (client: typeof tx) => Promise<unknown>) => fn(tx),
    };
    const adapter = new PrismaPaymentAdapter(
      prisma as unknown as PrismaService,
    );
    await adapter.updateAndSettle('payment-1', 'firm', 'actor', {
      invoiceId: 'a',
      amount: 60,
    });
    expect(locks).toEqual(['invoice:a', 'invoice:z', 'payment:payment-1']);
    expect(invoices.get('z')?.status).toBe('EMITIDA');
    expect(invoices.get('a')?.status).toBe('COBRADA');
    expect(audit).toEqual([
      expect.objectContaining({
        companyId: 'firm',
        instrument: 'INVOICE',
        instrumentId: 'a',
        fromStatus: 'EMITIDA',
        toStatus: 'COBRADA',
        changedBy: 'actor',
        reason: 'Payment payment-1 edited',
      }),
      expect.objectContaining({
        companyId: 'firm',
        instrument: 'INVOICE',
        instrumentId: 'z',
        fromStatus: 'COBRADA',
        toStatus: 'EMITIDA',
        changedBy: 'actor',
        reason: 'Payment payment-1 edited',
      }),
    ]);
  });
});
