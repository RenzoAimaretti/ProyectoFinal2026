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

export type ScopeOption = { value: string; label: string };

/**
 * Options of the "Campo" select. While "Cliente" is "Todos" each farm adds its
 * client, so two farms with the same name can be told apart.
 */
export function farmOptions(options: LotScopeOptionsDTO, scope: LotScope): ScopeOption[] {
  return farmChoices(options, scope).map((farm) => {
    const client = scope.clientId ? undefined : options.clients.find((item) => item.id === farm.clientId);
    return { value: farm.id, label: client ? `${farm.name} · ${client.name}` : farm.name };
  });
}

/** Options of the "Lote" select: while "Campo" is "Todos" each lot adds its farm. */
export function lotOptions(options: LotScopeOptionsDTO, scope: LotScope): ScopeOption[] {
  return lotChoices(options, scope).map((lot) => {
    const farm = scope.farmId ? undefined : options.farms.find((item) => item.id === lot.farmId);
    return { value: lot.id, label: farm ? `${lot.name} · ${farm.name}` : lot.name };
  });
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

/**
 * `Filtros: cliente X · campo Y · lote Z` (active levels only), or `null` with
 * no filter. A level whose id the options do not know is left out: a raw id
 * never reaches the sheet.
 */
export function describeScope(scope: LotScope, options: LotScopeOptionsDTO): string | null {
  const parts: string[] = [];
  const client = scope.clientId ? options.clients.find((item) => item.id === scope.clientId) : undefined;
  const farm = scope.farmId ? options.farms.find((item) => item.id === scope.farmId) : undefined;
  const lot = scope.lotId ? options.lots.find((item) => item.id === scope.lotId) : undefined;
  if (client) parts.push(`cliente ${client.name}`);
  if (farm) parts.push(`campo ${farm.name}`);
  if (lot) parts.push(`lote ${lot.name}`);
  return parts.length > 0 ? `Filtros: ${parts.join(" · ")}` : null;
}

/**
 * Name of the most specific active level (lot, else farm, else client) for the
 * export file name; `null` with no filter or when the options do not know it.
 */
export function scopeFileLabel(scope: LotScope, options: LotScopeOptionsDTO): string | null {
  if (scope.lotId) return options.lots.find((item) => item.id === scope.lotId)?.name ?? null;
  if (scope.farmId) return options.farms.find((item) => item.id === scope.farmId)?.name ?? null;
  if (scope.clientId) return options.clients.find((item) => item.id === scope.clientId)?.name ?? null;
  return null;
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
