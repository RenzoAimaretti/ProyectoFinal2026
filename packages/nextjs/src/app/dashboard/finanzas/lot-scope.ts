import type { LotScopeOptionsDTO } from "@/api/client";

/**
 * Client / farm / lot selectors of the calculator, as pure functions: the
 * cascade between them, what each list offers and the texts that change while
 * a filter is active. The API filters; this only decides what the selectors
 * show and keep. No runtime imports: this file is loaded directly by
 * `node --test`.
 */

/** One id per level; an empty string is "Todos". */
export type LotScope = { clientId: string; farmId: string; lotId: string };

export const EMPTY_SCOPE: LotScope = { clientId: "", farmId: "", lotId: "" };

export function isScopeActive(scope: LotScope): boolean {
  return scope.clientId !== "" || scope.farmId !== "" || scope.lotId !== "";
}

/** A new client clears the farm and the lot below it. */
export function selectClient(scope: LotScope, clientId: string): LotScope {
  return { ...scope, clientId, farmId: "", lotId: "" };
}

/** A new farm clears the lot below it. */
export function selectFarm(scope: LotScope, farmId: string): LotScope {
  return { ...scope, farmId, lotId: "" };
}

export function selectLot(scope: LotScope, lotId: string): LotScope {
  return { ...scope, lotId };
}

/** The farms of the chosen client, or every farm with activity when none is chosen. */
export function farmChoices(
  options: LotScopeOptionsDTO,
  scope: LotScope,
): LotScopeOptionsDTO["farms"] {
  return scope.clientId ? options.farms.filter((farm) => farm.clientId === scope.clientId) : options.farms;
}

/** The lots of the chosen farm, else of the chosen client, else every lot with activity. */
export function lotChoices(
  options: LotScopeOptionsDTO,
  scope: LotScope,
): LotScopeOptionsDTO["lots"] {
  if (scope.farmId) return options.lots.filter((lot) => lot.farmId === scope.farmId);
  if (scope.clientId) {
    const farmIds = new Set(farmChoices(options, scope).map((farm) => farm.id));
    return options.lots.filter((lot) => farmIds.has(lot.farmId));
  }
  return options.lots;
}

/**
 * After the range changes the options may no longer hold a selected id: the id
 * and every level below it are cleared. Returns the same object when nothing
 * changes, so the caller can skip a reload.
 */
export function reconcileScope(scope: LotScope, options: LotScopeOptionsDTO): LotScope {
  if (scope.clientId && !options.clients.some((client) => client.id === scope.clientId)) {
    return EMPTY_SCOPE;
  }
  if (scope.farmId && !options.farms.some((farm) => farm.id === scope.farmId)) {
    return { ...scope, farmId: "", lotId: "" };
  }
  if (scope.lotId && !options.lots.some((lot) => lot.id === scope.lotId)) {
    return { ...scope, lotId: "" };
  }
  return scope;
}

/** `Filtros: cliente X · campo Y · lote Z` (active levels only), or `null` with no filter. */
export function describeScope(scope: LotScope, options: LotScopeOptionsDTO): string | null {
  const parts: string[] = [];
  const client = options.clients.find((item) => item.id === scope.clientId);
  const farm = options.farms.find((item) => item.id === scope.farmId);
  const lot = options.lots.find((item) => item.id === scope.lotId);
  if (scope.clientId) parts.push(`cliente ${client?.name ?? scope.clientId}`);
  if (scope.farmId) parts.push(`campo ${farm?.name ?? scope.farmId}`);
  if (scope.lotId) parts.push(`lote ${lot?.name ?? scope.lotId}`);
  return parts.length > 0 ? `Filtros: ${parts.join(" · ")}` : null;
}

/** The total row speaks of the firm only while nothing is filtered. */
export function totalLabel(filtered: boolean): string {
  return filtered ? "Total filtrado" : "Total de la firma";
}

export function emptyStateCopy(filtered: boolean): { title: string; subtitle: string } {
  return filtered
    ? {
        title: "Sin actividad para el filtro",
        subtitle:
          "Ningún lote del filtro tiene partes valorizados, partes sin valorizar ni gastos entre estas fechas.",
      }
    : {
        title: "Sin actividad en este rango",
        subtitle:
          "Ningún lote de la firma tiene partes valorizados, partes sin valorizar ni gastos entre estas fechas.",
      };
}
