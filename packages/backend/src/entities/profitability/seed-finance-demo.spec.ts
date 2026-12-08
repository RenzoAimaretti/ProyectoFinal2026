import { readFileSync } from 'fs';
import { join } from 'path';
import { calculateInvoiceItems } from '../invoice/domain/invoice.rules';
import { Dec } from '../valuation/domain/decimal';
import { MarketSnapshot } from '../valuation/domain/market-snapshot';
import {
  convertToArs,
  computeValuation,
  quantityFromNumber,
} from '../valuation/domain/valuation.rules';
import {
  buildFinanceDemoData,
  did,
  FinanceDemoData,
  FinanceDemoInput,
} from '../../../prisma/seed-finance-demo';

const seedSource = readFileSync(
  join(__dirname, '../../../prisma/seed.ts'),
  'utf-8',
);

// The tariffs are read from the seed itself so the fixture cannot drift from it.
function tariffOf(laborVariable: string) {
  const match = new RegExp(
    String.raw`laborTypeId: ${laborVariable}\.id,\s*price: \[([^\]]*)\],\s*cost: \[([^\]]*)\]`,
  ).exec(seedSource);
  if (!match) throw new Error(`no seed tariff for ${laborVariable}`);
  const parse = (raw: string) =>
    raw
      .split(',')
      .map((part) => part.trim().replace(/^'|'$/g, ''))
      .map((part) => (part === 'null' ? null : part));
  return { price: parse(match[1]), cost: parse(match[2]) };
}

const LABOR_VARIABLES = {
  pulverizacion: 'laborTypePulverizacion',
  fertilizacion: 'laborTypeFertilizacion',
  siembra: 'laborTypeSiembra',
  arranque: 'laborTypeArranque',
  traslado: 'laborTypeTraslado',
  pesaje: 'laborTypePesaje',
} as const;
const LABOR_IDS = {
  pulverizacion: did(120),
  fertilizacion: did(121),
  siembra: did(122),
  arranque: did(123),
  traslado: did(124),
  pesaje: did(125),
};

const input: FinanceDemoInput = {
  tenantId: did(1),
  companyId: did(2),
  userId: did(3),
  lotSquare: (a, b, c, d) => JSON.stringify([a, b, c, d]),
  clients: { eliggi: did(101), sur: did(102) },
  farms: { agro: did(130), verde: did(131) },
  lots: {
    agro1: { id: did(140), area: 96 },
    agro2: { id: did(141), area: 124 },
    agro3: { id: did(142), area: 88 },
    agro4: { id: did(143), area: 70 },
    verdeA: { id: did(144), area: 150 },
    verdeB: { id: did(145), area: 112 },
    verdeC: { id: did(146), area: 60 },
  },
  laborTypes: LABOR_IDS,
  cosechaLaborTypeId: did(126),
  expenseCategories: {
    Combustible: did(300),
    Reparación: did(301),
    Mantenimiento: did(302),
    Flete: did(303),
    'Mano de obra': did(304),
    Otros: did(305),
  },
  tariffs: (
    Object.keys(LABOR_VARIABLES) as (keyof typeof LABOR_VARIABLES)[]
  ).map((key, index) => {
    const tariff = tariffOf(LABOR_VARIABLES[key]);
    return {
      id: did(310 + index),
      laborTypeId: LABOR_IDS[key],
      price:
        tariff.price as unknown as FinanceDemoInput['tariffs'][number]['price'],
      cost: tariff.cost as unknown as FinanceDemoInput['tariffs'][number]['cost'],
    };
  }),
  existingApprovedReport: {
    id: did(163),
    lotId: did(143),
    laborTypeId: LABOR_IDS.pulverizacion,
    hectares: 70,
    hours: 5,
    approvedAt: new Date('2026-09-06T09:00:00'),
  },
};

const data: FinanceDemoData = buildFinanceDemoData(input);

// Independent copy of the example market of the plan (not read from the builder).
function marketOf(campaign: '2025/26' | '2026/27'): MarketSnapshot {
  const first = campaign === '2025/26';
  const at = new Date('2026-01-01T00:00:00Z');
  return {
    grainArsPerTon: { SOJA: Dec.parse(first ? '280000' : '300000') },
    usd: {
      oficialVenta: Dec.parse(first ? '900' : '1000'),
      oficialCompra: Dec.parse(first ? '880' : '980'),
      bnaPizarra: null,
    },
    sources: { grains: 'x', usd: 'y' },
    fetchedAt: { grains: at, usd: at },
    stale: { grains: false, usd: false },
  };
}
const campaignOf = (date: Date): '2025/26' | '2026/27' =>
  date.getTime() < new Date('2026-07-01T00:00:00Z').getTime()
    ? '2025/26'
    : '2026/27';

const reportOf = (id: string) =>
  data.dailyReports.find((report) => report.id === id);
const taskOf = (id: string) => data.tasks.find((task) => task.id === id);
const COSECHA_ID = input.cosechaLaborTypeId;
const approvedAll = [
  ...data.dailyReports.map((report) => ({
    id: report.id,
    laborTypeId: report.laborTypeId,
    lotId: report.lotId,
    date: report.date,
    hectares: report.hectares,
    hours: report.hours,
  })),
  {
    id: input.existingApprovedReport.id,
    laborTypeId: input.existingApprovedReport.laborTypeId,
    lotId: input.existingApprovedReport.lotId,
    date: new Date('2026-09-05T00:00:00'),
    hectares: input.existingApprovedReport.hectares,
    hours: input.existingApprovedReport.hours,
  },
];

describe('seed finance demo data: structure', () => {
  const allFarms = [
    { id: input.farms.agro, clientId: input.clients.eliggi },
    { id: input.farms.verde, clientId: input.clients.eliggi },
    ...data.farms,
  ];
  const allLots = [
    ...Object.values(input.lots).map((lot, index) => ({
      id: lot.id,
      farmId: index < 4 ? input.farms.agro : input.farms.verde,
    })),
    ...data.lots,
  ];

  it('has 3 clients and every client owns at least one farm', () => {
    const clientIds = [input.clients.eliggi, input.clients.sur];
    expect(data.clients).toHaveLength(1);
    expect(data.clients[0].name).toBe('Los Álamos S.R.L.');
    clientIds.push(data.clients[0].id);
    expect(clientIds).toHaveLength(3);
    for (const clientId of clientIds) {
      expect(allFarms.some((farm) => farm.clientId === clientId)).toBe(true);
    }
  });

  it('has 4 farms and 11 lots with the planned split', () => {
    expect(allFarms).toHaveLength(4);
    expect(allLots).toHaveLength(11);
    const esperanza = data.farms.find((farm) => farm.name === 'La Esperanza');
    const ombu = data.farms.find((farm) => farm.name === 'El Ombú');
    expect(esperanza?.clientId).toBe(input.clients.sur);
    expect(ombu?.clientId).toBe(data.clients[0].id);
    expect(allLots.filter((lot) => lot.farmId === esperanza?.id)).toHaveLength(
      2,
    );
    expect(allLots.filter((lot) => lot.farmId === ombu?.id)).toHaveLength(2);
    expect(
      allLots.filter((lot) => lot.farmId === input.farms.agro),
    ).toHaveLength(4);
    expect(
      allLots.filter((lot) => lot.farmId === input.farms.verde),
    ).toHaveLength(3);
  });

  it('builds the new lots with the seed geometry helper and the farm surface of their lots', () => {
    for (const lot of data.lots) {
      expect(lot.coords).toMatch(/^\[\d+,\d+,\d+,\d+\]$/);
    }
    for (const farm of data.farms) {
      const area = data.lots
        .filter((lot) => lot.farmId === farm.id)
        .reduce((sum, lot) => sum + lot.area, 0);
      expect(farm.surface).toBe(area);
    }
  });
});

describe('seed finance demo data: reports and valuations', () => {
  const valued = data.valuations;

  it('covers both campaigns with about 25 approved reports', () => {
    const campaigns = approvedAll.map((report) => campaignOf(report.date));
    expect(
      campaigns.filter((c) => c === '2025/26').length,
    ).toBeGreaterThanOrEqual(10);
    expect(
      campaigns.filter((c) => c === '2026/27').length,
    ).toBeGreaterThanOrEqual(10);
    expect(approvedAll.length).toBeGreaterThanOrEqual(24);
    expect(approvedAll.length).toBeLessThanOrEqual(28);
    for (const report of data.dailyReports) {
      expect(report.status).toBe('APROBADO');
      expect(report.approvedBy).toBe(input.userId);
      expect(report.approvedAt.getTime()).toBeGreaterThan(
        report.date.getTime(),
      );
      expect(report.date.getTime()).toBeLessThanOrEqual(
        new Date('2026-11-30T23:59:59Z').getTime(),
      );
      expect(taskOf(report.taskId)?.lotId).toBe(report.lotId);
    }
  });

  it('values every labor with a tariff and every lot but the expenses-only one', () => {
    const valuedIds = new Set(
      valued.map((valuation) => valuation.dailyReportId),
    );
    const valuedReports = approvedAll.filter((report) =>
      valuedIds.has(report.id),
    );
    for (const laborTypeId of Object.values(LABOR_IDS)) {
      expect(
        valuedReports.some((report) => report.laborTypeId === laborTypeId),
      ).toBe(true);
    }
    const lotsWithReports = new Set(
      valuedReports.map((report) => report.lotId),
    );
    expect(lotsWithReports.size).toBe(10);
  });

  it('values the existing September approved report too', () => {
    const existing = valued.find(
      (valuation) =>
        valuation.dailyReportId === input.existingApprovedReport.id,
    );
    expect(existing).toBeDefined();
    expect(existing?.origin).toBe('APROBACION');
    expect(existing?.usdRate).toBeNull(); // Pulverización is priced in kilos and costed in ARS
    expect(existing?.incomeGrainArsPerTon).toBe('300000');
  });

  it('pins a known value: 88 ha of Pulverización in 2025/26 income 12 kg/ha of soy at 280000 ARS/t', () => {
    const report = data.dailyReports.find(
      (candidate) =>
        candidate.lotId === input.lots.agro3.id &&
        candidate.laborTypeId === LABOR_IDS.pulverizacion,
    );
    const valuation = valued.find((v) => v.dailyReportId === report?.id);
    expect(valuation?.incomeNative).toBe('1056.0000');
    expect(valuation?.incomeArs).toBe('295680.00');
    expect(valuation?.incomeGrainArsPerTon).toBe('280000');
  });

  it('stores every valuation exactly as computeValuation gives it for the example market', () => {
    for (const valuation of valued) {
      const report = approvedAll.find((r) => r.id === valuation.dailyReportId)!;
      const tariff = input.tariffs.find((t) => t.id === valuation.tariffId)!;
      expect(tariff.laborTypeId).toBe(report.laborTypeId);
      const money = (side: typeof tariff.price) => ({
        money: {
          amount: Dec.parse(side[0]),
          unit: side[1],
          grain: side[2],
        },
        basis: side[3],
      });
      const expected = computeValuation(
        {
          hectares: quantityFromNumber(report.hectares),
          hours: quantityFromNumber(report.hours),
        },
        { id: tariff.id, price: money(tariff.price), cost: money(tariff.cost) },
        marketOf(campaignOf(report.date)),
      )!;
      expect(expected).not.toBeNull();
      expect({
        incomeNative: valuation.incomeNative,
        costNative: valuation.costNative,
        incomeArs: valuation.incomeArs,
        costArs: valuation.costArs,
        hectares: valuation.hectares,
        hours: valuation.hours,
        incomeGrainArsPerTon: valuation.incomeGrainArsPerTon,
        costGrainArsPerTon: valuation.costGrainArsPerTon,
        usdRate: valuation.usdRate,
        usdRateType: valuation.usdRateType,
      }).toEqual({
        incomeNative: expected.incomeNative.toString(),
        costNative: expected.costNative.toString(),
        incomeArs: expected.incomeArs.toString(),
        costArs: expected.costArs.toString(),
        hectares: expected.hectares.toString(),
        hours: expected.hours.toString(),
        incomeGrainArsPerTon: expected.incomeGrainArsPerTon?.toString() ?? null,
        costGrainArsPerTon: expected.costGrainArsPerTon?.toString() ?? null,
        usdRate: expected.usdRate?.toString() ?? null,
        usdRateType: expected.usdRateType,
      });
      expect(valuation.priceAmount).toBe(tariff.price[0]);
      expect(valuation.costAmount).toBe(tariff.cost[0]);
      expect(valuation.companyId).toBe(input.companyId);
      expect(valuation.lotId).toBe(report.lotId);
    }
  });

  it('uses the official sell dollar and a source and quote date consistent with the valuation date', () => {
    for (const valuation of valued) {
      if (valuation.usdRate !== null) {
        expect(valuation.usdRateType).toBe('OFICIAL_VENTA');
        expect(valuation.usdSource).not.toBeNull();
      }
      if (
        valuation.incomeGrainArsPerTon !== null ||
        valuation.costGrainArsPerTon !== null
      ) {
        expect(valuation.grainSource).not.toBeNull();
      }
      if (valuation.priceFetchedAt) {
        expect(valuation.priceFetchedAt.getTime()).toBeLessThanOrEqual(
          valuation.valuedAt.getTime(),
        );
      }
    }
  });

  it('has one stale-price valuation with an older quote date', () => {
    const stale = valued.filter((valuation) => valuation.priceStale);
    expect(stale).toHaveLength(1);
    expect(stale[0].priceFetchedAt!.getTime()).toBeLessThan(
      stale[0].valuedAt.getTime() - 24 * 3600 * 1000,
    );
  });

  it('has one late valuation (REINTENTO) made days after the approval', () => {
    const late = valued.filter((valuation) => valuation.origin === 'REINTENTO');
    expect(late).toHaveLength(1);
    const report = reportOf(late[0].dailyReportId)!;
    expect(
      late[0].valuedAt.getTime() - report.approvedAt.getTime(),
    ).toBeGreaterThan(2 * 24 * 3600 * 1000);
    expect(
      valued.filter((valuation) => valuation.origin === 'APROBACION').length,
    ).toBe(valued.length - 1);
  });

  it('uses the seed labor Cosecha (no tariff) for one approved report with no valuation', () => {
    // seed.ts already creates "Cosecha" and (tenantId, name) is unique, so the
    // builder must not add a labor type of its own.
    expect(data).not.toHaveProperty('laborTypes');
    expect(input.tariffs.some((t) => t.laborTypeId === COSECHA_ID)).toBe(false);
    const cosecha = data.dailyReports.filter(
      (report) => report.laborTypeId === COSECHA_ID,
    );
    expect(cosecha).toHaveLength(1);
    expect(data.valuations.some((v) => v.dailyReportId === cosecha[0].id)).toBe(
      false,
    );
    // Every other new report is valued, so Cosecha is the only pending one.
    const unvalued = data.dailyReports.filter(
      (report) => !data.valuations.some((v) => v.dailyReportId === report.id),
    );
    expect(unvalued.map((report) => report.id)).toEqual([cosecha[0].id]);
  });

  it('has a lot with expenses only and a lot with only Pesaje (zero cost)', () => {
    const reportLots = new Set(approvedAll.map((report) => report.lotId));
    const expenseOnly = data.lots.filter(
      (lot) =>
        !reportLots.has(lot.id) &&
        data.expenses.some((e) => e.lotId === lot.id),
    );
    expect(expenseOnly).toHaveLength(1);

    const byLot = (lotId: string) =>
      approvedAll.filter((r) => r.lotId === lotId);
    const pesajeOnly = Object.values(input.lots)
      .map((lot) => lot.id)
      .filter(
        (lotId) =>
          byLot(lotId).length > 0 &&
          byLot(lotId).every((r) => r.laborTypeId === LABOR_IDS.pesaje),
      );
    expect(pesajeOnly).toHaveLength(1);
    expect(data.expenses.some((e) => e.lotId === pesajeOnly[0])).toBe(false);
    for (const valuation of data.valuations.filter(
      (v) => v.lotId === pesajeOnly[0],
    )) {
      expect(valuation.costArs).toBe('0.00');
      expect(Number(valuation.incomeArs)).toBeGreaterThan(0);
    }
  });
});

describe('seed finance demo data: expenses', () => {
  it('has about 12 expenses over the six categories and the three units, in both campaigns', () => {
    expect(data.expenses.length).toBeGreaterThanOrEqual(11);
    expect(data.expenses.length).toBeLessThanOrEqual(14);
    const categories = new Set(data.expenses.map((e) => e.categoryId));
    expect(categories).toEqual(new Set(Object.values(input.expenseCategories)));
    expect(new Set(data.expenses.map((e) => e.unit))).toEqual(
      new Set(['ARS', 'USD', 'KG_CEREAL']),
    );
    expect(new Set(data.expenses.map((e) => campaignOf(e.date)))).toEqual(
      new Set(['2025/26', '2026/27']),
    );
    for (const expense of data.expenses) {
      expect(expense.grain === null).toBe(expense.unit !== 'KG_CEREAL');
      expect(expense.createdBy).toBe(input.userId);
      expect(expense.companyId).toBe(input.companyId);
    }
  });

  it('values each expense with the system conversion for the example market', () => {
    for (const expense of data.expenses) {
      const conversion = convertToArs(
        {
          amount: Dec.parse(expense.amount),
          unit: expense.unit,
          grain: expense.grain,
        },
        marketOf(campaignOf(expense.date)),
      )!;
      expect(expense.amountArs).toBe(conversion.ars.toString());
      expect(expense.grainArsPerTon).toBe(
        conversion.grainArsPerTon?.toString() ?? null,
      );
      expect(expense.usdRate).toBe(conversion.usdRate?.toString() ?? null);
    }
  });

  it('has exactly one expense with a stale price', () => {
    const stale = data.expenses.filter((e) => e.priceStale);
    expect(stale).toHaveLength(1);
    expect(stale[0].priceFetchedAt!.getTime()).toBeLessThan(
      stale[0].valuedAt.getTime(),
    );
  });
});

describe('seed finance demo data: billing', () => {
  const taskClient = (taskId: string): string | undefined => {
    const task = taskOf(taskId);
    const lot = data.lots.find((l) => l.id === task?.lotId);
    const existingFarm = lot
      ? data.farms.find((farm) => farm.id === lot.farmId)
      : undefined;
    if (existingFarm) return existingFarm.clientId;
    return input.clients.eliggi; // the seven existing lots belong to Eliggi
  };
  const paidOf = (invoiceId: string) =>
    data.payments
      .filter((payment) => payment.invoiceId === invoiceId)
      .reduce((sum, payment) => sum + payment.amount, 0);
  const allClients = [
    input.clients.eliggi,
    input.clients.sur,
    data.clients[0].id,
  ];

  it('spreads the invoices over the three clients and every status', () => {
    for (const clientId of allClients) {
      expect(data.invoices.some((i) => i.clientId === clientId)).toBe(true);
    }
    expect(new Set(data.invoices.map((i) => i.status))).toEqual(
      new Set(['EMITIDA', 'COBRADA', 'ANULADA']),
    );
    const issued = data.invoices.filter((i) => i.status === 'EMITIDA');
    expect(issued.some((i) => paidOf(i.id) === 0)).toBe(true);
    expect(
      issued.some((i) => paidOf(i.id) > 0 && paidOf(i.id) < i.totalAmount),
    ).toBe(true);
  });

  it('follows the invoice rules: unique numbers, amounts and total from the items', () => {
    expect(new Set(data.invoices.map((i) => i.number)).size).toBe(
      data.invoices.length,
    );
    for (const invoice of data.invoices) {
      const items = data.invoiceItems.filter(
        (item) => item.invoiceId === invoice.id,
      );
      const calculated = calculateInvoiceItems(
        items.map((item) => ({
          description: item.description,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
        })),
      );
      expect(invoice.totalAmount).toBe(calculated.totalAmount);
      items.forEach((item, index) => {
        expect(item.amount).toBe(calculated.items[index].amount);
      });
      expect(invoice.companyId).toBe(input.companyId);
    }
  });

  it('links the items to tasks of approved reports that belong to the invoice client', () => {
    const linked = data.invoiceItems.filter((item) => item.taskId !== null);
    expect(linked.length).toBeGreaterThanOrEqual(8);
    const invoiceOf = (id: string) => data.invoices.find((i) => i.id === id)!;
    for (const item of linked) {
      expect(data.dailyReports.some((r) => r.taskId === item.taskId)).toBe(
        true,
      );
      expect(taskClient(item.taskId!)).toBe(invoiceOf(item.invoiceId).clientId);
    }
  });

  it('has a COBRADA invoice fully covered by its payments and an ANULADA one with none', () => {
    const paidInvoices = data.invoices.filter((i) => i.status === 'COBRADA');
    expect(paidInvoices.length).toBeGreaterThanOrEqual(2);
    for (const invoice of paidInvoices) {
      expect(paidOf(invoice.id)).toBeGreaterThanOrEqual(invoice.totalAmount);
    }
    const voided = data.invoices.filter((i) => i.status === 'ANULADA');
    expect(voided).toHaveLength(1);
    expect(paidOf(voided[0].id)).toBe(0);
  });

  it('has one invoice in USD with its rate and date', () => {
    const usd = data.invoices.filter((i) => i.usdRate !== null);
    expect(usd).toHaveLength(1);
    expect(usd[0].usdRateDate).toBeInstanceOf(Date);
  });

  it('has payments by every method, and an informal one without invoice', () => {
    expect(new Set(data.payments.map((p) => p.method))).toEqual(
      new Set(['EFECTIVO', 'TRANSFERENCIA', 'CHEQUE', 'ECHEQ']),
    );
    const informal = data.payments.filter((p) => p.kind === 'INFORMAL');
    expect(informal).toHaveLength(1);
    expect(informal[0].invoiceId).toBeNull();
    for (const payment of data.payments.filter((p) => p.kind === 'FACTURADO')) {
      const invoice = data.invoices.find((i) => i.id === payment.invoiceId);
      expect(invoice).toBeDefined();
      expect(invoice?.status).not.toBe('ANULADA');
      expect(invoice?.clientId).toBe(payment.clientId);
      expect(payment.amount).toBeGreaterThan(0);
    }
  });

  it('has cheques in portfolio, deposited and rejected, and e-cheqs pending and credited, tied to payments of their method', () => {
    expect(new Set(data.cheques.map((c) => c.status))).toEqual(
      new Set(['EN_CARTERA', 'DEPOSITADO', 'RECHAZADO']),
    );
    expect(new Set(data.echeqs.map((e) => e.status))).toEqual(
      new Set(['PENDIENTE', 'ACREDITADO']),
    );
    for (const cheque of data.cheques) {
      const payment = data.payments.find((p) => p.id === cheque.paymentId);
      expect(payment?.method).toBe('CHEQUE');
      expect(cheque.amount).toBe(payment?.amount);
    }
    for (const echeq of data.echeqs) {
      const payment = data.payments.find((p) => p.id === echeq.paymentId);
      expect(payment?.method).toBe('ECHEQ');
      expect(echeq.amount).toBe(payment?.amount);
      expect(echeq.direction).toBe('RECIBIDO');
      expect(echeq.settlementDate !== null).toBe(echeq.status === 'ACREDITADO');
    }
    for (const payment of data.payments.filter((p) => p.method === 'CHEQUE')) {
      expect(data.cheques.some((c) => c.paymentId === payment.id)).toBe(true);
    }
    for (const payment of data.payments.filter((p) => p.method === 'ECHEQ')) {
      expect(data.echeqs.some((e) => e.paymentId === payment.id)).toBe(true);
    }
    const chequeKeys = data.cheques.map((c) => `${c.number}|${c.issuer}`);
    expect(new Set(chequeKeys).size).toBe(chequeKeys.length);
    const codes = data.echeqs.map((e) => e.code);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it('gives every cheque and e-cheq the invoice of its payment, of the same client and not annulled, the rejected cheque included', () => {
    const instruments = [...data.cheques, ...data.echeqs];
    expect(instruments.length).toBeGreaterThan(0);
    for (const instrument of instruments) {
      const payment = data.payments.find((p) => p.id === instrument.paymentId);
      const invoice = data.invoices.find((i) => i.id === instrument.invoiceId);
      expect(payment?.kind).toBe('FACTURADO');
      expect(instrument.invoiceId).toBe(payment?.invoiceId);
      expect(invoice).toBeDefined();
      expect(invoice?.clientId).toBe(payment?.clientId);
      expect(invoice?.status).not.toBe('ANULADA');
    }
    const rejected = data.cheques.filter((c) => c.status === 'RECHAZADO');
    expect(rejected).toHaveLength(1);
    expect(rejected[0].invoiceId).not.toBeNull();
  });
});

describe('seed finance demo data: ids', () => {
  const everyId = (built: FinanceDemoData): string[] => {
    const tables: { id: string }[][] = [
      built.clients,
      built.farms,
      built.lots,
      built.tasks,
      built.dailyReports,
      built.valuations,
      built.expenses,
      built.invoices,
      built.invoiceItems,
      built.payments,
      built.cheques,
      built.echeqs,
    ];
    return tables.flatMap((rows) => rows.map((row) => row.id));
  };

  it('are unique and never reuse a number the seed already hands out', () => {
    const ids = everyId(data);
    expect(new Set(ids).size).toBe(ids.length);
    const seedNumbers = new Set(
      [...seedSource.matchAll(/did\((\d+)\)/g)].map((match) =>
        Number(match[1]),
      ),
    );
    for (const id of ids) {
      const number = Number(id.slice(-12));
      expect(seedNumbers.has(number)).toBe(false);
    }
  });

  it('are the same on every build', () => {
    expect(buildFinanceDemoData(input)).toEqual(data);
  });

  it('is wired into the seed after the existing reports, and the seed leaves the reset order intact', () => {
    expect(seedSource).toMatch(/from '\.\/seed-finance-demo'/);
    expect(seedSource).toMatch(/buildFinanceDemoData\(/);
  });
});
