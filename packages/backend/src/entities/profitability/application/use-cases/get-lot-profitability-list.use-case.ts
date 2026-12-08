import { Dec } from '../../../valuation/domain/decimal';
import { resolveRange } from '../../domain/campaign';
import { totalsOf } from '../../domain/profitability.metrics';
import { parseValuationMode } from '../../domain/valuation-mode';
import {
  LotProfitabilityListOutput,
  LotRowOutput,
  ScopeOptionsOutput,
} from '../dto/profitability.output';
import { valueAmounts } from '../entry-valuation';
import { ClockPort } from '../ports/clock.port';
import { MarketSnapshotPort } from '../ports/market-snapshot.port';
import { PendingValuationRetryPort } from '../ports/pending-valuation-retry.port';
import {
  ENTRY_KIND,
  LotActivity,
  LotInfo,
  ProfitabilityReaderPort,
} from '../ports/profitability-reader.port';
import {
  arsText,
  metricsOutput,
  pendingOutput,
  rangeOutput,
  sum,
  ZERO,
} from '../profitability-output';

export interface GetLotProfitabilityListInput {
  /** From the session token, never from the request. */
  companyId: string;
  tenantId: string;
  campaign?: string;
  from?: string;
  to?: string;
  mode?: string;
  /** Optional scope: each one narrows the listed lots (AND). */
  clientId?: string;
  farmId?: string;
  lotId?: string;
}

interface LotAccumulator {
  income: Dec[];
  standardCost: Dec[];
  expenses: Dec[];
}

/**
 * The calculator table: one row per lot with activity of the session company
 * in the range, plus a totals row and the unvalued reports.
 */
export class GetLotProfitabilityListUseCase {
  constructor(
    private readonly reader: ProfitabilityReaderPort,
    private readonly pendingRetry: PendingValuationRetryPort,
    private readonly market: MarketSnapshotPort,
    private readonly clock: ClockPort,
  ) {}

  async execute(
    input: GetLotProfitabilityListInput,
  ): Promise<LotProfitabilityListOutput> {
    // Validate before any side effect: a bad filter never triggers a retry.
    const range = resolveRange(
      { campaign: input.campaign, from: input.from, to: input.to },
      this.clock.now(),
    );
    const mode = parseValuationMode(input.mode);

    await this.pendingRetry.retry(input.companyId);

    const activity = await this.reader.findActivity({
      companyId: input.companyId,
      tenantId: input.tenantId,
      range: { from: range.from, to: range.to },
    });

    // The selectors list what the range holds, whatever is chosen in them.
    const options = optionsOf(activity, activity.lots);

    // Filter before valuing: "A valor de hoy" prices only the scoped entries.
    const scoped = scopeActivity(activity, input);

    const valued = await valueAmounts(scoped.entries, mode, this.market);

    const byLot = new Map<string, LotAccumulator>();
    scoped.entries.forEach((entry, index) => {
      const lot = byLot.get(entry.lotId) ?? {
        income: [],
        standardCost: [],
        expenses: [],
      };
      const ars = valued.ars[index];
      if (entry.kind === ENTRY_KIND.INCOME) lot.income.push(ars);
      else if (entry.kind === ENTRY_KIND.STANDARD_COST)
        lot.standardCost.push(ars);
      else lot.expenses.push(ars);
      byLot.set(entry.lotId, lot);
    });

    const pendingByLot = new Map(
      scoped.pending.map((item) => [item.lotId, item]),
    );

    const rows: LotRowOutput[] = [];
    const totalInputs: Array<{ income: Dec; cost: Dec; areaHa: Dec }> = [];

    // D27: a lot is listed only when it has valued reports, expenses or
    // pending reports; the reader's lot list is just the lookup of its data.
    for (const lot of [...scoped.lots].sort(byLotName)) {
      const amounts = byLot.get(lot.lotId);
      const pending = pendingByLot.get(lot.lotId);
      if (!amounts && !(pending && pending.reports > 0)) continue;

      const income = sum(amounts?.income ?? []);
      const standardCost = sum(amounts?.standardCost ?? []);
      const expenses = sum(amounts?.expenses ?? []);
      const metrics = metricsOutput({
        areaHa: lot.areaHa,
        income,
        standardCost,
        expenses,
      });

      rows.push({
        lotId: lot.lotId,
        lotName: lot.lotName,
        farmName: lot.farmName,
        clientName: lot.clientName,
        ...metrics,
      });
      totalInputs.push({
        income: income.roundHalfUp(2),
        cost: standardCost.add(expenses).roundHalfUp(2),
        areaHa: lot.areaHa,
      });
    }

    const totals = totalsOf(totalInputs);

    return {
      mode,
      range: rangeOutput(range),
      lots: rows,
      totals: {
        areaHa: totals.areaHa.toString(),
        incomeArs: arsText(totals.income),
        costArs: arsText(totals.cost),
        marginArs: arsText(totals.margin),
        marginPerHaArs: totals.marginPerHa ? arsText(totals.marginPerHa) : null,
        profitability: totals.profitability
          ? totals.profitability.toString()
          : null,
      },
      pending: pendingOutput(
        scoped.pending.reduce((count, item) => count + item.reports, 0),
        scoped.pending.reduce((total, item) => total.add(item.hectares), ZERO),
      ),
      valuation: valued.valuation,
      options,
    };
  }
}

type ScopeInput = Pick<
  GetLotProfitabilityListInput,
  'clientId' | 'farmId' | 'lotId'
>;

/**
 * Narrows the data already read for the session firm. An id that matches
 * nothing (unknown, or of another tenant) leaves it empty.
 */
function scopeActivity(activity: LotActivity, scope: ScopeInput): LotActivity {
  const { clientId, farmId, lotId } = scope;
  if (!clientId && !farmId && !lotId) return activity;
  const lots = activity.lots.filter(
    (lot) =>
      (!clientId || lot.clientId === clientId) &&
      (!farmId || lot.farmId === farmId) &&
      (!lotId || lot.lotId === lotId),
  );
  const ids = new Set(lots.map((lot) => lot.lotId));
  return {
    lots,
    entries: activity.entries.filter((entry) => ids.has(entry.lotId)),
    pending: activity.pending.filter((item) => ids.has(item.lotId)),
  };
}

/** Clients, farms and lots of the lots the table lists (D27), sorted and unique. */
function optionsOf(activity: LotActivity, lots: LotInfo[]): ScopeOptionsOutput {
  const withValued = new Set(activity.entries.map((entry) => entry.lotId));
  const withPending = new Set(
    activity.pending.filter((item) => item.reports > 0).map((i) => i.lotId),
  );
  const listed = lots.filter(
    (lot) => withValued.has(lot.lotId) || withPending.has(lot.lotId),
  );
  const clients = new Map<string, { id: string; name: string }>();
  const farms = new Map<
    string,
    { id: string; name: string; clientId: string }
  >();
  const lotOptions = new Map<
    string,
    { id: string; name: string; farmId: string }
  >();
  for (const lot of listed) {
    clients.set(lot.clientId, { id: lot.clientId, name: lot.clientName });
    farms.set(lot.farmId, {
      id: lot.farmId,
      name: lot.farmName,
      clientId: lot.clientId,
    });
    lotOptions.set(lot.lotId, {
      id: lot.lotId,
      name: lot.lotName,
      farmId: lot.farmId,
    });
  }
  const byName = (
    a: { id: string; name: string },
    b: { id: string; name: string },
  ) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
  return {
    clients: [...clients.values()].sort(byName),
    farms: [...farms.values()].sort(byName),
    lots: [...lotOptions.values()].sort(byName),
  };
}

function byLotName(
  a: { lotName: string; lotId: string },
  b: { lotName: string; lotId: string },
): number {
  return a.lotName.localeCompare(b.lotName) || a.lotId.localeCompare(b.lotId);
}
