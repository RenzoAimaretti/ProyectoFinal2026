import type { LotProfitabilityListDTO, ProfitabilityFilter, ValuationMode } from "@/api/client";
import type { LotScope } from "./lot-scope";

/**
 * Which answer of the profitability API the calculator may show. Every answer
 * remembers the request it belongs to (range, valuation mode and client / farm /
 * lot scope); one that does not match the current request is shown as loading,
 * so the table, the empty state and the export never use the rows of an older
 * request. No runtime imports: this file is loaded directly by `node --test`.
 */

export type CalculatorAnswer =
  | { key: string; status: "ready"; data: LotProfitabilityListDTO }
  | { key: string; status: "error"; message: string };

export type CalculatorLoad =
  | { status: "loading" }
  | { status: "ready"; data: LotProfitabilityListDTO }
  | { status: "error"; message: string };

/** Identity of one request: equal inputs give the same key. */
export function requestKey(filter: ProfitabilityFilter, mode: ValuationMode, scope: LotScope): string {
  return JSON.stringify([filter, mode, scope.clientId, scope.farmId, scope.lotId]);
}

/** The last answer when it belongs to the current request; otherwise the table is loading. */
export function currentLoad(answer: CalculatorAnswer | null, key: string): CalculatorLoad {
  if (!answer || answer.key !== key) return { status: "loading" };
  return answer.status === "ready"
    ? { status: "ready", data: answer.data }
    : { status: "error", message: answer.message };
}

/** Only rows of the current request can be exported, and only while no export runs. */
export function canExport(load: CalculatorLoad, exporting: boolean): boolean {
  return load.status === "ready" && load.data.lots.length > 0 && !exporting;
}
