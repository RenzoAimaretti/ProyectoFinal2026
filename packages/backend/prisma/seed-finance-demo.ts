// Demo data plan for the Finanzas section (calculator and billing).
//
// Pure module: it builds plain records and does no I/O and no database access,
// so jest can import it. `seed.ts` writes the records with the generated client.
//
// Every amount comes from the system's own valuation rules (`computeValuation`
// and `convertToArs`) applied to a FIXED example market per campaign, so the
// data is the same on every run and works offline:
//   campaign 2025/26 (2025-07-01..2026-06-30): soy 280000 ARS/t, official sell dollar 900
//   campaign 2026/27 (2026-07-01..today)     : soy 300000 ARS/t, official sell dollar 1000
//
// Special cases, each on purpose:
//   - one report valuation with a stale price and an older quote date
//   - one late valuation (origin REINTENTO) made days after the approval
//   - a labor "Cosecha" with no tariff and one approved report with no valuation
//   - one lot with expenses only (negative margin)
//   - one lot whose only activity is Pesaje (cost 0, so profitability is "—")
//   - one expense with a stale price
import { calculateInvoiceItems } from '../src/entities/invoice/domain/invoice.rules';
import { Dec } from '../src/entities/valuation/domain/decimal';
import { MarketSnapshot } from '../src/entities/valuation/domain/market-snapshot';
import {
  Grain,
  Money,
  MoneyUnit,
  TariffBasis,
} from '../src/entities/valuation/domain/money';
import { UsdRateType } from '../src/entities/valuation/domain/valuation-rate-policy';
import {
  ValuationTariff,
  computeValuation,
  convertToArs,
  quantityFromNumber,
} from '../src/entities/valuation/domain/valuation.rules';

/** Deterministic ids: 00000000-0000-4000-8000-000000000NNN (same scheme as seed.ts). */
export const did = (n: number): string =>
  `00000000-0000-4000-8000-${n.toString().padStart(12, '0')}`;

// Id ranges used by this module. They start at 500, above every number seed.ts
// hands out (bootstrap 1..7, demo rows 100..315).
const ID = {
  client: 500,
  farm: 510,
  lot: 520,
  laborType: 530,
  task: 600,
  report: 700,
  valuation: 800,
  expense: 900,
  invoice: 1000,
  invoiceItem: 1100,
  payment: 1200,
  cheque: 1300,
  echeq: 1400,
} as const;

export type TariffSide = readonly [
  amount: string,
  unit: MoneyUnit,
  grain: Grain | null,
  basis: TariffBasis,
];

export type ExistingLotKey =
  | 'agro1'
  | 'agro2'
  | 'agro3'
  | 'agro4'
  | 'verdeA'
  | 'verdeB'
  | 'verdeC';
export type TariffedLaborKey =
  | 'pulverizacion'
  | 'fertilizacion'
  | 'siembra'
  | 'arranque'
  | 'traslado'
  | 'pesaje';
export type ExpenseCategoryName =
  | 'Combustible'
  | 'Reparación'
  | 'Mantenimiento'
  | 'Flete'
  | 'Mano de obra'
  | 'Otros';

/** What seed.ts already created and this plan builds on. */
export interface FinanceDemoInput {
  tenantId: string;
  companyId: string;
  /** Operator, approver and author of every row. */
  userId: string;
  /** The seed's lot geometry helper, so the new lots show up on the map. */
  lotSquare: (
    latDeg: number,
    latMin: number,
    lonDeg: number,
    lonMin: number,
  ) => string;
  clients: { eliggi: string; sur: string };
  farms: { agro: string; verde: string };
  lots: Record<ExistingLotKey, { id: string; area: number }>;
  laborTypes: Record<TariffedLaborKey, string>;
  expenseCategories: Record<ExpenseCategoryName, string>;
  /** The seed tariffs (one per tariffed labor). */
  tariffs: readonly {
    id: string;
    laborTypeId: string;
    price: TariffSide;
    cost: TariffSide;
  }[];
  /** The September approved report seed.ts already creates. */
  existingApprovedReport: {
    id: string;
    lotId: string;
    laborTypeId: string;
    hectares: number;
    hours: number;
    approvedAt: Date | null;
  };
}

export interface ClientRecord {
  id: string;
  tenantId: string;
  name: string;
  cuit: string;
}
export interface FarmRecord {
  id: string;
  clientId: string;
  name: string;
  location: string;
  surface: number;
}
export interface LotRecord {
  id: string;
  farmId: string;
  name: string;
  area: number;
  coords: string;
}
export interface LaborTypeRecord {
  id: string;
  tenantId: string;
  name: string;
  description: string;
  kind: 'COSECHA';
  requiresPrescription: false;
}
export interface TaskRecord {
  id: string;
  lotId: string;
  laborTypeId: string;
  status: 'FINALIZADA';
  prescriptionStatus: 'CON_RECETA' | 'NO_REQUIERE';
  startedAt: Date;
  finishedAt: Date;
  operatorIds: string[];
}
export interface DailyReportRecord {
  id: string;
  operatorId: string;
  companyId: string;
  taskId: string;
  lotId: string;
  laborTypeId: string;
  date: Date;
  hectares: number;
  hours: number;
  status: 'APROBADO';
  approvedAt: Date;
  approvedBy: string;
}
export interface ValuationRecord {
  id: string;
  dailyReportId: string;
  companyId: string;
  lotId: string;
  tariffId: string;
  origin: 'APROBACION' | 'REINTENTO';
  priceAmount: string;
  priceUnit: MoneyUnit;
  priceGrain: Grain | null;
  priceBasis: TariffBasis;
  costAmount: string;
  costUnit: MoneyUnit;
  costGrain: Grain | null;
  costBasis: TariffBasis;
  hectares: string;
  hours: string;
  incomeNative: string;
  costNative: string;
  incomeGrainArsPerTon: string | null;
  costGrainArsPerTon: string | null;
  usdRate: string | null;
  usdRateType: UsdRateType | null;
  grainSource: string | null;
  usdSource: string | null;
  priceFetchedAt: Date | null;
  priceStale: boolean;
  incomeArs: string;
  costArs: string;
  valuedAt: Date;
}
export interface ExpenseRecord {
  id: string;
  companyId: string;
  lotId: string;
  categoryId: string;
  date: Date;
  description: string;
  amount: string;
  unit: MoneyUnit;
  grain: Grain | null;
  grainArsPerTon: string | null;
  usdRate: string | null;
  usdRateType: UsdRateType | null;
  priceSource: string | null;
  priceFetchedAt: Date | null;
  priceStale: boolean;
  amountArs: string;
  valuedAt: Date;
  createdBy: string;
  updatedBy: string;
}
export interface InvoiceRecord {
  id: string;
  companyId: string;
  clientId: string;
  number: string;
  issueDate: Date;
  dueDate: Date;
  status: 'EMITIDA' | 'COBRADA' | 'ANULADA';
  usdRate: number | null;
  usdRateDate: Date | null;
  totalAmount: number;
  notes: string | null;
}
export interface InvoiceItemRecord {
  id: string;
  invoiceId: string;
  taskId: string | null;
  description: string;
  quantity: number;
  unitPrice: number;
  amount: number;
}
export interface PaymentRecord {
  id: string;
  companyId: string;
  clientId: string;
  invoiceId: string | null;
  kind: 'FACTURADO' | 'INFORMAL';
  method: 'EFECTIVO' | 'TRANSFERENCIA' | 'CHEQUE' | 'ECHEQ';
  amount: number;
  date: Date;
  usdRate: number | null;
  usdRateDate: Date | null;
  notes: string | null;
}
export interface ChequeRecord {
  id: string;
  companyId: string;
  paymentId: string;
  number: string;
  issuer: string;
  bank: string;
  amount: number;
  dueDate: Date;
  status: 'EN_CARTERA' | 'DEPOSITADO' | 'RECHAZADO';
  receivedAt: Date;
  notes: string | null;
}
export interface EcheqRecord {
  id: string;
  companyId: string;
  paymentId: string;
  code: string;
  issuer: string;
  amount: number;
  direction: 'RECIBIDO';
  dueDate: Date;
  status: 'PENDIENTE' | 'ACREDITADO';
  settlementDate: Date | null;
  notes: string | null;
}

export interface FinanceDemoData {
  clients: ClientRecord[];
  farms: FarmRecord[];
  lots: LotRecord[];
  laborTypes: LaborTypeRecord[];
  tasks: TaskRecord[];
  dailyReports: DailyReportRecord[];
  valuations: ValuationRecord[];
  expenses: ExpenseRecord[];
  invoices: InvoiceRecord[];
  invoiceItems: InvoiceItemRecord[];
  payments: PaymentRecord[];
  cheques: ChequeRecord[];
  echeqs: EcheqRecord[];
}

// --- Fixed example market --------------------------------------------------

type Campaign = '2025/26' | '2026/27';
const CAMPAIGN_START_2026 = new Date('2026-07-01T00:00:00.000Z');
const campaignOf = (date: Date): Campaign =>
  date.getTime() < CAMPAIGN_START_2026.getTime() ? '2025/26' : '2026/27';

const MARKET_PRICES: Record<
  Campaign,
  { soyArsPerTon: string; usdSell: string; usdBuy: string }
> = {
  '2025/26': { soyArsPerTon: '280000', usdSell: '900', usdBuy: '880' },
  '2026/27': { soyArsPerTon: '300000', usdSell: '1000', usdBuy: '980' },
};
const GRAIN_SOURCE = 'BCR Rosario (pizarra)';
const USD_SOURCE = 'BNA (dólar oficial)';

function marketOf(
  campaign: Campaign,
  fetchedAt: Date,
  stale: boolean,
): MarketSnapshot {
  const prices = MARKET_PRICES[campaign];
  return {
    grainArsPerTon: { SOJA: Dec.parse(prices.soyArsPerTon) },
    usd: {
      oficialVenta: Dec.parse(prices.usdSell),
      oficialCompra: Dec.parse(prices.usdBuy),
      bnaPizarra: null,
    },
    sources: { grains: GRAIN_SOURCE, usd: USD_SOURCE },
    fetchedAt: { grains: fetchedAt, usd: fetchedAt },
    stale: { grains: stale, usd: stale },
  };
}

// --- Date helpers ----------------------------------------------------------

const DAY_MS = 24 * 3600 * 1000;
const at = (day: string, time = '00:00:00'): Date =>
  new Date(`${day}T${time}.000Z`);
const plusDays = (date: Date, days: number): Date =>
  new Date(date.getTime() + days * DAY_MS);

// --- The plan --------------------------------------------------------------

type NewLotKey = 'esp1' | 'esp2' | 'ombu1' | 'ombu2';
type LotKey = ExistingLotKey | NewLotKey;
type LaborKey = TariffedLaborKey | 'cosecha';
type ValuationVariant = 'normal' | 'stale' | 'late' | 'pending';

interface ReportPlan {
  key: string;
  lot: LotKey;
  labor: LaborKey;
  day: string;
  hectares: number;
  hours: number;
  variant: ValuationVariant;
}

const report = (
  key: string,
  lot: LotKey,
  labor: LaborKey,
  day: string,
  hectares: number,
  hours: number,
  variant: ValuationVariant = 'normal',
): ReportPlan => ({ key, lot, labor, day, hectares, hours, variant });

// Campaign 2025/26 (13 reports) and 2026/27 (11 valued plus one Cosecha with no
// valuation). The existing September report of seed.ts completes the second one.
const REPORT_PLAN: readonly ReportPlan[] = [
  report('r01', 'agro1', 'siembra', '2025-10-14', 96, 9),
  report('r02', 'agro2', 'siembra', '2025-10-18', 124, 11),
  report('r03', 'agro3', 'pulverizacion', '2025-11-05', 88, 6),
  report('r04', 'agro4', 'fertilizacion', '2025-11-20', 70, 5),
  report('r05', 'verdeA', 'siembra', '2025-11-02', 150, 14),
  report('r06', 'verdeB', 'pulverizacion', '2025-12-10', 112, 8),
  report('r07', 'verdeC', 'pesaje', '2025-12-15', 60, 3),
  report('r08', 'esp1', 'siembra', '2025-10-25', 80, 7.5),
  report('r09', 'esp2', 'fertilizacion', '2025-11-28', 95, 6),
  report('r10', 'ombu1', 'siembra', '2025-11-08', 110, 10),
  report('r11', 'agro1', 'arranque', '2026-03-10', 96, 2),
  report('r12', 'verdeB', 'traslado', '2026-04-02', 112, 4),
  // The stale price case: the quote was fetched days before the valuation.
  report('r13', 'ombu1', 'pulverizacion', '2026-01-15', 110, 7, 'stale'),
  report('r14', 'agro1', 'fertilizacion', '2026-08-12', 96, 7),
  // The late valuation case: valued by the retry days after the approval.
  report('r15', 'agro2', 'pulverizacion', '2026-09-14', 124, 8, 'late'),
  report('r16', 'agro3', 'siembra', '2026-09-22', 88, 9),
  report('r17', 'agro4', 'fertilizacion', '2026-10-05', 70, 5),
  report('r18', 'verdeA', 'siembra', '2026-10-08', 150, 13),
  report('r19', 'verdeB', 'fertilizacion', '2026-10-20', 112, 8),
  report('r20', 'verdeC', 'pesaje', '2026-11-04', 60, 2.5),
  report('r21', 'esp1', 'pulverizacion', '2026-10-27', 80, 6),
  report('r22', 'esp2', 'siembra', '2026-10-15', 95, 8.5),
  report('r23', 'ombu1', 'fertilizacion', '2026-11-10', 110, 7.5),
  report('r24', 'agro2', 'arranque', '2026-11-18', 124, 1.5),
  // The pending-valuation case: approved, but "Cosecha" has no tariff.
  report('r25', 'verdeA', 'cosecha', '2026-11-24', 150, 12, 'pending'),
];

const LABOR_NAME: Record<LaborKey, string> = {
  pulverizacion: 'Pulverización',
  fertilizacion: 'Fertilización',
  siembra: 'Siembra',
  arranque: 'Arranque de equipo',
  traslado: 'Traslado',
  pesaje: 'Pesaje',
  cosecha: 'Cosecha',
};

const EXISTING_LOT_NAME: Record<ExistingLotKey, string> = {
  agro1: 'Lote N°1',
  agro2: 'Lote N°2',
  agro3: 'Lote N°3',
  agro4: 'Lote N°4',
  verdeA: 'Lote A',
  verdeB: 'Lote B',
  verdeC: 'Lote C',
};

interface ExpensePlan {
  lot: LotKey;
  category: ExpenseCategoryName;
  day: string;
  description: string;
  amount: string;
  unit: MoneyUnit;
  grain: Grain | null;
  stale?: boolean;
}

const EXPENSE_PLAN: readonly ExpensePlan[] = [
  {
    lot: 'agro1',
    category: 'Combustible',
    day: '2025-10-13',
    description: 'Gasoil para la siembra del Lote N°1',
    amount: '480000',
    unit: 'ARS',
    grain: null,
  },
  {
    lot: 'verdeA',
    category: 'Flete',
    day: '2025-11-03',
    description: 'Flete de semilla a Campo Verde',
    amount: '1500',
    unit: 'KG_CEREAL',
    grain: 'SOJA',
  },
  {
    lot: 'esp1',
    category: 'Mano de obra',
    day: '2025-10-24',
    description: 'Jornales de siembra',
    amount: '350000',
    unit: 'ARS',
    grain: null,
  },
  {
    lot: 'ombu2',
    category: 'Reparación',
    day: '2026-02-12',
    description: 'Reparación de alambrado perimetral',
    amount: '600',
    unit: 'USD',
    grain: null,
  },
  {
    lot: 'agro2',
    category: 'Mantenimiento',
    day: '2026-01-20',
    description: 'Mantenimiento de la sembradora',
    amount: '250',
    unit: 'USD',
    grain: null,
  },
  {
    lot: 'ombu2',
    category: 'Otros',
    day: '2026-05-05',
    description: 'Análisis de suelo',
    amount: '120000',
    unit: 'ARS',
    grain: null,
  },
  {
    lot: 'agro3',
    category: 'Combustible',
    day: '2026-09-21',
    description: 'Gasoil para la siembra del Lote N°3',
    amount: '560000',
    unit: 'ARS',
    grain: null,
  },
  {
    lot: 'ombu2',
    category: 'Flete',
    day: '2026-10-02',
    description: 'Flete de insumos a El Ombú (precio de soja vencido)',
    amount: '2000',
    unit: 'KG_CEREAL',
    grain: 'SOJA',
    stale: true,
  },
  {
    lot: 'verdeB',
    category: 'Mano de obra',
    day: '2026-10-19',
    description: 'Jornales de fertilización',
    amount: '420000',
    unit: 'ARS',
    grain: null,
  },
  {
    lot: 'esp2',
    category: 'Reparación',
    day: '2026-10-30',
    description: 'Reparación de la pulverizadora',
    amount: '800',
    unit: 'USD',
    grain: null,
  },
  {
    lot: 'ombu2',
    category: 'Mantenimiento',
    day: '2026-11-12',
    description: 'Limpieza de canales',
    amount: '210000',
    unit: 'ARS',
    grain: null,
  },
  {
    lot: 'agro1',
    category: 'Otros',
    day: '2026-11-15',
    description: 'Seguro de cosecha',
    amount: '150',
    unit: 'USD',
    grain: null,
  },
];

interface InvoicePlan {
  clientKey: 'eliggi' | 'sur' | 'alamos';
  status: 'EMITIDA' | 'COBRADA' | 'ANULADA';
  issueDay: string;
  items: readonly string[];
  usd?: boolean;
  notes: string;
}

const INVOICE_PLAN: readonly InvoicePlan[] = [
  {
    clientKey: 'eliggi',
    status: 'COBRADA',
    issueDay: '2025-12-20',
    items: ['r01', 'r02', 'r05', 'r03'],
    notes: 'Campaña 2025/26: siembra y pulverización',
  },
  {
    clientKey: 'eliggi',
    status: 'EMITIDA',
    issueDay: '2026-10-30',
    items: ['r16', 'r18'],
    notes: 'Emitida, sin pagos',
  },
  {
    clientKey: 'eliggi',
    status: 'EMITIDA',
    issueDay: '2026-10-20',
    items: ['r14', 'r15', 'r17'],
    notes: 'Emitida, con pagos parciales en cheque',
  },
  {
    clientKey: 'eliggi',
    status: 'ANULADA',
    issueDay: '2026-10-28',
    items: ['r19'],
    notes: 'Anulada por error de carga',
  },
  {
    clientKey: 'sur',
    status: 'COBRADA',
    issueDay: '2025-12-10',
    items: ['r08', 'r09'],
    notes: 'Campaña 2025/26, pagada con eCheq',
  },
  {
    clientKey: 'sur',
    status: 'EMITIDA',
    issueDay: '2026-11-05',
    items: ['r21', 'r22'],
    notes: 'Emitida, con un eCheq pendiente',
  },
  {
    clientKey: 'alamos',
    status: 'COBRADA',
    issueDay: '2026-02-01',
    items: ['r10', 'r13'],
    usd: true,
    notes: 'Factura en dólares, cotización del día de emisión',
  },
  {
    clientKey: 'alamos',
    status: 'EMITIDA',
    issueDay: '2026-11-20',
    items: ['r23'],
    notes: 'Emitida, con un cheque rechazado',
  },
];

// --- Builder ---------------------------------------------------------------

export function buildFinanceDemoData(input: FinanceDemoInput): FinanceDemoData {
  const clientAlamos: ClientRecord = {
    id: did(ID.client),
    tenantId: input.tenantId,
    name: 'Los Álamos S.R.L.',
    cuit: '30-71555222-9',
  };
  const farmEsperanza = did(ID.farm);
  const farmOmbu = did(ID.farm + 1);

  const newLots: (LotRecord & { key: NewLotKey })[] = [
    {
      key: 'esp1',
      id: did(ID.lot),
      farmId: farmEsperanza,
      name: 'Lote 1',
      area: 80,
      coords: input.lotSquare(33, 10, 62, 5),
    },
    {
      key: 'esp2',
      id: did(ID.lot + 1),
      farmId: farmEsperanza,
      name: 'Lote 2',
      area: 95,
      coords: input.lotSquare(33, 11, 62, 4),
    },
    {
      key: 'ombu1',
      id: did(ID.lot + 2),
      farmId: farmOmbu,
      name: 'Lote Alto',
      area: 110,
      coords: input.lotSquare(32, 58, 61, 40),
    },
    {
      key: 'ombu2',
      id: did(ID.lot + 3),
      farmId: farmOmbu,
      name: 'Lote Bajo',
      area: 65,
      coords: input.lotSquare(32, 59, 61, 41),
    },
  ];
  const surfaceOf = (farmId: string): number =>
    newLots
      .filter((lot) => lot.farmId === farmId)
      .reduce((sum, lot) => sum + lot.area, 0);

  const farms: FarmRecord[] = [
    {
      id: farmEsperanza,
      clientId: input.clients.sur,
      name: 'La Esperanza',
      location: "33° 10' S · 62° 05' O",
      surface: surfaceOf(farmEsperanza),
    },
    {
      id: farmOmbu,
      clientId: clientAlamos.id,
      name: 'El Ombú',
      location: "32° 58' S · 61° 40' O",
      surface: surfaceOf(farmOmbu),
    },
  ];

  const cosechaLaborId = did(ID.laborType);
  const laborTypes: LaborTypeRecord[] = [
    {
      id: cosechaLaborId,
      tenantId: input.tenantId,
      name: 'Cosecha',
      description: 'Recolección del cultivo',
      kind: 'COSECHA',
      requiresPrescription: false,
    },
  ];

  const lotId = (key: LotKey): string =>
    key in input.lots
      ? input.lots[key as ExistingLotKey].id
      : newLots.find((lot) => lot.key === key)!.id;
  const lotName = (key: LotKey): string =>
    key in EXISTING_LOT_NAME
      ? EXISTING_LOT_NAME[key as ExistingLotKey]
      : newLots.find((lot) => lot.key === key)!.name;
  const laborId = (key: LaborKey): string =>
    key === 'cosecha' ? cosechaLaborId : input.laborTypes[key];
  const clientOfLot = (key: LotKey): string => {
    if (key in input.lots) return input.clients.eliggi;
    const farmId = newLots.find((lot) => lot.key === key)!.farmId;
    return farms.find((farm) => farm.id === farmId)!.clientId;
  };

  const tariffOf = (laborTypeId: string) =>
    input.tariffs.find((tariff) => tariff.laborTypeId === laborTypeId);
  const side = (raw: TariffSide) => ({
    money: {
      amount: Dec.parse(raw[0]),
      unit: raw[1],
      grain: raw[2],
    } satisfies Money,
    basis: raw[3],
  });

  const valuationOf = (
    id: string,
    reportRow: {
      id: string;
      lotId: string;
      laborTypeId: string;
      hectares: number;
      hours: number;
    },
    day: Date,
    approvedAt: Date,
    variant: ValuationVariant,
  ): ValuationRecord => {
    const tariff = tariffOf(reportRow.laborTypeId);
    if (!tariff) throw new Error(`No tariff for ${reportRow.laborTypeId}`);
    const late = variant === 'late';
    const stale = variant === 'stale';
    const valuedAt = late ? plusDays(approvedAt, 3) : approvedAt;
    const fetchedAt = stale ? plusDays(valuedAt, -3) : valuedAt;
    const valuationTariff: ValuationTariff = {
      id: tariff.id,
      price: side(tariff.price),
      cost: side(tariff.cost),
    };
    const computed = computeValuation(
      {
        hectares: quantityFromNumber(reportRow.hectares),
        hours: quantityFromNumber(reportRow.hours),
      },
      valuationTariff,
      marketOf(campaignOf(day), fetchedAt, stale),
    );
    if (!computed) throw new Error(`Cannot value report ${reportRow.id}`);
    return {
      id,
      dailyReportId: reportRow.id,
      companyId: input.companyId,
      lotId: reportRow.lotId,
      tariffId: tariff.id,
      origin: late ? 'REINTENTO' : 'APROBACION',
      priceAmount: tariff.price[0],
      priceUnit: tariff.price[1],
      priceGrain: tariff.price[2],
      priceBasis: tariff.price[3],
      costAmount: tariff.cost[0],
      costUnit: tariff.cost[1],
      costGrain: tariff.cost[2],
      costBasis: tariff.cost[3],
      hectares: computed.hectares.toString(),
      hours: computed.hours.toString(),
      incomeNative: computed.incomeNative.toString(),
      costNative: computed.costNative.toString(),
      incomeGrainArsPerTon: computed.incomeGrainArsPerTon?.toString() ?? null,
      costGrainArsPerTon: computed.costGrainArsPerTon?.toString() ?? null,
      usdRate: computed.usdRate?.toString() ?? null,
      usdRateType: computed.usdRateType,
      grainSource: computed.grainSource,
      usdSource: computed.usdSource,
      priceFetchedAt: computed.priceFetchedAt,
      priceStale: computed.priceStale,
      incomeArs: computed.incomeArs.toString(),
      costArs: computed.costArs.toString(),
      valuedAt,
    };
  };

  // Reports, with their tasks and valuations.
  const tasks: TaskRecord[] = [];
  const dailyReports: DailyReportRecord[] = [];
  const valuations: ValuationRecord[] = [];
  const reportByKey = new Map<string, DailyReportRecord>();
  const valuationByReport = new Map<string, ValuationRecord>();

  // The September approved report of the seed gets its fixed valuation too.
  const existing = input.existingApprovedReport;
  if (!existing.approvedAt) {
    throw new Error('The existing report must be approved to be valued');
  }
  const existingValuation = valuationOf(
    did(ID.valuation),
    existing,
    at('2026-09-05'),
    existing.approvedAt,
    'normal',
  );
  valuations.push(existingValuation);
  valuationByReport.set(existing.id, existingValuation);

  REPORT_PLAN.forEach((plan, index) => {
    const date = at(plan.day);
    const startedAt = at(plan.day, '06:00:00');
    const approvedAt = at(plan.day, '09:00:00');
    approvedAt.setTime(approvedAt.getTime() + DAY_MS);
    const task: TaskRecord = {
      id: did(ID.task + index),
      lotId: lotId(plan.lot),
      laborTypeId: laborId(plan.labor),
      status: 'FINALIZADA',
      prescriptionStatus:
        plan.labor === 'pulverizacion' ? 'CON_RECETA' : 'NO_REQUIERE',
      startedAt,
      finishedAt: new Date(startedAt.getTime() + plan.hours * 3600 * 1000),
      operatorIds: [input.userId],
    };
    const row: DailyReportRecord = {
      id: did(ID.report + index),
      operatorId: input.userId,
      companyId: input.companyId,
      taskId: task.id,
      lotId: task.lotId,
      laborTypeId: task.laborTypeId,
      date,
      hectares: plan.hectares,
      hours: plan.hours,
      status: 'APROBADO',
      approvedAt,
      approvedBy: input.userId,
    };
    tasks.push(task);
    dailyReports.push(row);
    reportByKey.set(plan.key, row);
    if (plan.variant !== 'pending') {
      const valuation = valuationOf(
        did(ID.valuation + 1 + index),
        row,
        date,
        approvedAt,
        plan.variant,
      );
      valuations.push(valuation);
      valuationByReport.set(row.id, valuation);
    }
  });

  // Expenses, valued with the system conversion on the example market.
  const expenses: ExpenseRecord[] = EXPENSE_PLAN.map((plan, index) => {
    const date = at(plan.day);
    const valuedAt = at(plan.day, '12:00:00');
    const stale = plan.stale === true;
    const fetchedAt = stale ? plusDays(valuedAt, -4) : valuedAt;
    const money: Money = {
      amount: Dec.parse(plan.amount),
      unit: plan.unit,
      grain: plan.grain,
    };
    const conversion = convertToArs(
      money,
      marketOf(campaignOf(date), fetchedAt, stale),
    );
    if (!conversion)
      throw new Error(`Cannot value expense ${plan.description}`);
    const usedGrain = conversion.grainArsPerTon !== null;
    const usedUsd = conversion.usdRate !== null;
    return {
      id: did(ID.expense + index),
      companyId: input.companyId,
      lotId: lotId(plan.lot),
      categoryId: input.expenseCategories[plan.category],
      date,
      description: plan.description,
      amount: plan.amount,
      unit: plan.unit,
      grain: plan.grain,
      grainArsPerTon: conversion.grainArsPerTon?.toString() ?? null,
      usdRate: conversion.usdRate?.toString() ?? null,
      usdRateType: conversion.usdRateType,
      priceSource: usedGrain ? GRAIN_SOURCE : usedUsd ? USD_SOURCE : null,
      priceFetchedAt: usedGrain || usedUsd ? fetchedAt : null,
      priceStale: (usedGrain || usedUsd) && stale,
      amountArs: conversion.ars.toString(),
      valuedAt,
      createdBy: input.userId,
      updatedBy: input.userId,
    };
  });

  // Billing: each invoice bills the income of the tasks it links to.
  const clientIdOf = {
    eliggi: input.clients.eliggi,
    sur: input.clients.sur,
    alamos: clientAlamos.id,
  } as const;
  const clientNameOf = {
    eliggi: 'Eliggi Producciones',
    sur: 'Agro del Sur S.A.',
    alamos: clientAlamos.name,
  } as const;

  const invoices: InvoiceRecord[] = [];
  const invoiceItems: InvoiceItemRecord[] = [];
  const payments: PaymentRecord[] = [];
  const cheques: ChequeRecord[] = [];
  const echeqs: EcheqRecord[] = [];

  const planOf = (key: string): ReportPlan =>
    REPORT_PLAN.find((plan) => plan.key === key)!;

  const itemsOf = (keys: readonly string[]) =>
    keys.map((key) => {
      const plan = planOf(key);
      const row = reportByKey.get(key)!;
      const valuation = valuationByReport.get(row.id)!;
      const byArea = valuation.priceBasis === 'POR_HECTAREA';
      const quantity = byArea ? plan.hectares : plan.hours;
      const unitPrice = Number(
        Dec.parse(valuation.incomeArs).div(Dec.parse(String(quantity)), 2),
      );
      return {
        description: `${LABOR_NAME[plan.labor]} · ${lotName(plan.lot)} (${quantity} ${byArea ? 'ha' : 'h'})`,
        quantity,
        unitPrice,
        taskId: row.taskId,
      };
    });

  const clientOfPlan = (key: string): string => clientOfLot(planOf(key).lot);

  INVOICE_PLAN.forEach((plan, index) => {
    const invoiceId = did(ID.invoice + index);
    const clientId = clientIdOf[plan.clientKey];
    for (const key of plan.items) {
      if (clientOfPlan(key) !== clientId) {
        throw new Error(`Report ${key} does not belong to ${plan.clientKey}`);
      }
    }
    const calculated = calculateInvoiceItems(itemsOf(plan.items));
    const issueDate = at(plan.issueDay);
    const rate = plan.usd
      ? Number(MARKET_PRICES[campaignOf(issueDate)].usdSell)
      : null;
    invoices.push({
      id: invoiceId,
      companyId: input.companyId,
      clientId,
      number: `0001-${String(101 + index).padStart(8, '0')}`,
      issueDate,
      dueDate: plusDays(issueDate, 30),
      status: plan.status,
      usdRate: rate,
      usdRateDate: rate === null ? null : issueDate,
      totalAmount: calculated.totalAmount,
      notes: plan.notes,
    });
    calculated.items.forEach((item) => {
      invoiceItems.push({
        id: did(ID.invoiceItem + invoiceItems.length),
        invoiceId,
        taskId: item.taskId ?? null,
        description: item.description,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        amount: item.amount,
      });
    });
  });

  const totalOf = (index: number): number => invoices[index].totalAmount;
  const wholePesos = (value: number): number => Math.round(value);
  const part = (index: number, share: number): number =>
    wholePesos(totalOf(index) * share);

  // The payment rate of the day follows the example market of its campaign.
  const addPayment = (
    invoiceIndex: number | null,
    clientKey: InvoicePlan['clientKey'],
    method: PaymentRecord['method'],
    amount: number,
    day: string,
    notes: string | null,
    withRate = true,
  ): PaymentRecord => {
    const date = at(day, '12:00:00');
    const payment: PaymentRecord = {
      id: did(ID.payment + payments.length),
      companyId: input.companyId,
      clientId: clientIdOf[clientKey],
      invoiceId: invoiceIndex === null ? null : invoices[invoiceIndex].id,
      kind: invoiceIndex === null ? 'INFORMAL' : 'FACTURADO',
      method,
      amount,
      date,
      usdRate: withRate
        ? Number(MARKET_PRICES[campaignOf(date)].usdSell)
        : null,
      usdRateDate: withRate ? date : null,
      notes,
    };
    payments.push(payment);
    return payment;
  };
  const addCheque = (
    payment: PaymentRecord,
    number: string,
    clientKey: InvoicePlan['clientKey'],
    bank: string,
    dueDay: string,
    status: ChequeRecord['status'],
    notes: string,
  ): void => {
    cheques.push({
      id: did(ID.cheque + cheques.length),
      companyId: input.companyId,
      paymentId: payment.id,
      number,
      issuer: clientNameOf[clientKey],
      bank,
      amount: payment.amount,
      dueDate: at(dueDay),
      status,
      receivedAt: payment.date,
      notes,
    });
  };
  const addEcheq = (
    payment: PaymentRecord,
    code: string,
    clientKey: InvoicePlan['clientKey'],
    dueDay: string,
    status: EcheqRecord['status'],
    notes: string,
  ): void => {
    echeqs.push({
      id: did(ID.echeq + echeqs.length),
      companyId: input.companyId,
      paymentId: payment.id,
      code,
      issuer: clientNameOf[clientKey],
      amount: payment.amount,
      direction: 'RECIBIDO',
      dueDate: at(dueDay),
      status,
      settlementDate: status === 'ACREDITADO' ? at(dueDay) : null,
      notes,
    });
  };

  // 0 Eliggi COBRADA: cash plus transfer cover the whole total.
  const cash = part(0, 0.4);
  addPayment(
    0,
    'eliggi',
    'EFECTIVO',
    cash,
    '2025-12-28',
    'Pago parcial en efectivo',
  );
  addPayment(
    0,
    'eliggi',
    'TRANSFERENCIA',
    totalOf(0) - cash,
    '2026-01-15',
    'Saldo por transferencia',
  );

  // 1 Eliggi EMITIDA with no payments: nothing to add.

  // 2 Eliggi EMITIDA, partly paid with two cheques (portfolio and deposited).
  const chequeA = addPayment(
    2,
    'eliggi',
    'CHEQUE',
    part(2, 0.25),
    '2026-11-05',
    'Cheque a 30 días',
  );
  addCheque(
    chequeA,
    '00450123',
    'eliggi',
    'Banco Nación',
    '2026-12-05',
    'EN_CARTERA',
    'En cartera',
  );
  const chequeB = addPayment(
    2,
    'eliggi',
    'CHEQUE',
    part(2, 0.2),
    '2026-11-12',
    'Cheque depositado',
  );
  addCheque(
    chequeB,
    '00450124',
    'eliggi',
    'Banco Nación',
    '2026-12-01',
    'DEPOSITADO',
    'Depositado, a la espera de acreditación',
  );

  // 3 Eliggi ANULADA: an annulled invoice cannot be paid.

  // 4 Agro del Sur COBRADA with an accredited eCheq.
  const echeqPaid = addPayment(
    4,
    'sur',
    'ECHEQ',
    totalOf(4),
    '2026-01-10',
    'eCheq acreditado',
  );
  addEcheq(
    echeqPaid,
    'ECHEQ-2026-0001',
    'sur',
    '2026-01-20',
    'ACREDITADO',
    'Acreditado al vencimiento',
  );

  // 5 Agro del Sur EMITIDA, partly paid with a pending eCheq.
  const echeqPending = addPayment(
    5,
    'sur',
    'ECHEQ',
    part(5, 0.4),
    '2026-11-20',
    'eCheq a 30 días',
  );
  addEcheq(
    echeqPending,
    'ECHEQ-2026-0002',
    'sur',
    '2026-12-20',
    'PENDIENTE',
    'A la espera del vencimiento',
  );

  // 6 Los Álamos COBRADA (USD invoice): one transfer for the whole total.
  addPayment(
    6,
    'alamos',
    'TRANSFERENCIA',
    totalOf(6),
    '2026-02-25',
    'Transferencia por el total',
  );

  // 7 Los Álamos EMITIDA: a rejected cheque and a small transfer.
  const chequeRejected = addPayment(
    7,
    'alamos',
    'CHEQUE',
    part(7, 0.5),
    '2026-11-28',
    'Cheque entregado',
  );
  addCheque(
    chequeRejected,
    '00871005',
    'alamos',
    'Banco Galicia',
    '2026-12-03',
    'RECHAZADO',
    'Rechazado por fondos insuficientes',
  );
  addPayment(
    7,
    'alamos',
    'TRANSFERENCIA',
    part(7, 0.2),
    '2026-12-04',
    'Pago parcial por transferencia',
  );

  // One informal payment with no invoice.
  addPayment(
    null,
    'sur',
    'EFECTIVO',
    150000,
    '2026-11-25',
    'Anticipo en efectivo sin factura',
    false,
  );

  return {
    clients: [clientAlamos],
    farms,
    lots: newLots.map((lot) => ({
      id: lot.id,
      farmId: lot.farmId,
      name: lot.name,
      area: lot.area,
      coords: lot.coords,
    })),
    laborTypes,
    tasks,
    dailyReports,
    valuations,
    expenses,
    invoices,
    invoiceItems,
    payments,
    cheques,
    echeqs,
  };
}
