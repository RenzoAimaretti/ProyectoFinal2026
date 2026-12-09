"use client";

import { useEffect, useMemo, useState } from "react";
import { Alert } from "@/components/ui/feedback";
import { SelectField, TextField } from "@/components/ui/form";
import { Button, Card, CardHeader, EmptyState, TabButton } from "@/components/ui/primitives";
import { TableSkeleton } from "@/components/ui/skeleton";
import { FinanceIcon } from "@/components/ui/icons";
import { Pager, usePagination } from "@/components/ui/pagination";
import {
  ApiError,
  getLotProfitability,
  type LotScopeOptionsDTO,
  type ProfitabilityFilter,
  type ValuationMode,
} from "@/api/client";
import {
  campaignOptions,
  currentCampaign,
  describeRange,
  rangeFilter,
  validateCustomRange,
  type RangeSelection,
} from "./campaign";
import { canExport, currentLoad, requestKey, type CalculatorAnswer } from "./calculator-request";
import { buildProfitabilityWorkbook, reportExportFailure } from "./excel-export";
import { LotDetailDrawer } from "./lot-detail-drawer";
import {
  EMPTY_SCOPE,
  describeScope,
  emptyStateCopy,
  farmOptions,
  isScopeActive,
  lotOptions,
  reconcileScope,
  scopeFileLabel,
  selectClient,
  selectFarm,
  selectLot,
  totalLabel,
  type LotScope,
} from "./lot-scope";
import {
  describePendingBanner,
  describeValuationNote,
  formatArs,
  formatDecimal,
  formatMarginArs,
  formatProfitability,
} from "./format";
import {
  MODES,
  MODE_LABELS,
  calculatorErrorMessage,
  nextSort,
  sortRows,
  type SortColumn,
  type SortState,
} from "./metrics";

const CAMPAIGNS_SHOWN = 6;
const CUSTOM = "custom";
const ALL = { value: "", label: "Todos" };
const NO_OPTIONS: LotScopeOptionsDTO = { clients: [], farms: [], lots: [] };

const COLUMNS: Array<{ column: SortColumn; label: string; numeric: boolean }> = [
  { column: "field", label: "Campo / lote", numeric: false },
  { column: "client", label: "Cliente", numeric: false },
  { column: "area", label: "Superficie", numeric: true },
  { column: "income", label: "Ingreso", numeric: true },
  { column: "cost", label: "Costo", numeric: true },
  { column: "margin", label: "Margen bruto", numeric: true },
  { column: "marginPerHa", label: "Margen / ha", numeric: true },
  { column: "profitability", label: "Rentabilidad", numeric: true },
];

/** Margin cells turn red when negative; a missing value stays neutral. */
function marginTone(value: string | null): string {
  return typeof value === "string" && value.startsWith("-") && !/^-0(\.0+)?$/.test(value)
    ? "text-danger"
    : "text-ink";
}

function SortHeader({
  column,
  label,
  numeric,
  sort,
  onSort,
}: {
  column: SortColumn;
  label: string;
  numeric: boolean;
  sort: SortState | null;
  onSort: (column: SortColumn) => void;
}) {
  const active = sort?.column === column;
  const arrow = active ? (sort.direction === "asc" ? "▲" : "▼") : "";
  return (
    <th
      scope="col"
      aria-sort={active ? (sort.direction === "asc" ? "ascending" : "descending") : "none"}
      className={`px-3 py-2 font-semibold ${numeric ? "text-right" : "text-left"}`}
    >
      <button
        type="button"
        onClick={() => onSort(column)}
        className="inline-flex items-center gap-1 font-semibold hover:text-ink"
      >
        {label}
        <span aria-hidden="true" className="w-3 text-[10px]">
          {arrow}
        </span>
      </button>
    </th>
  );
}

/**
 * Lot profitability calculator (ADMIN only; the backend enforces it with
 * `@Roles`). Income is accrued: it is the value of the approved daily reports,
 * not collections. Every figure comes from the API: the client only sorts and
 * formats it.
 */
export function CalculadoraTab() {
  const [now] = useState(() => new Date());
  const options = useMemo(() => campaignOptions(now, CAMPAIGNS_SHOWN), [now]);

  const [mode, setMode] = useState<ValuationMode>("AL_APROBAR");
  const [campaign, setCampaign] = useState<string>(() => currentCampaign(new Date()));
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [customError, setCustomError] = useState<string | null>(null);
  // The range the table was last asked for: a campaign, or an applied custom range.
  const [selection, setSelection] = useState<RangeSelection>(() => ({
    kind: "campaign",
    campaign: currentCampaign(new Date()),
  }));

  // Client / farm / lot of the table; the options are the last ones the API sent.
  const [scope, setScope] = useState<LotScope>(EMPTY_SCOPE);
  const [scopeOptions, setScopeOptions] = useState<LotScopeOptionsDTO>(NO_OPTIONS);

  // The last answer of the API, tagged with the request it belongs to.
  const [answer, setAnswer] = useState<CalculatorAnswer | null>(null);
  const [sort, setSort] = useState<SortState | null>(null);
  const [detailLot, setDetailLot] = useState<{ lotId: string; lotName: string } | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const filter: ProfitabilityFilter = useMemo(() => rangeFilter(selection), [selection]);
  const filterKey = JSON.stringify(filter);
  const scopeKey = JSON.stringify(scope);

  useEffect(() => {
    let active = true;
    const askedFilter = JSON.parse(filterKey) as ProfitabilityFilter;
    const askedScope = JSON.parse(scopeKey) as LotScope;
    const key = requestKey(askedFilter, mode, askedScope);

    getLotProfitability(askedFilter, mode, askedScope)
      .then((data) => {
        if (!active) return;
        setAnswer({ key, status: "ready", data });
        setScopeOptions(data.options);
        // A selection the new range no longer offers is dropped; the table then reloads without it.
        setScope((current) => reconcileScope(current, data.options));
      })
      .catch((err: unknown) => {
        if (active) {
          setAnswer({
            key,
            status: "error",
            message: calculatorErrorMessage(err instanceof ApiError ? err.status : null, mode),
          });
        }
      });

    return () => {
      active = false;
    };
  }, [filterKey, mode, scopeKey]);

  // An answer of an older request (range, mode or scope) shows as loading, never as its rows.
  const state = currentLoad(answer, requestKey(filter, mode, scope));
  const data = state.status === "ready" ? state.data : null;
  // Plain derivation: sorting the few lots of a firm on each render is cheap.
  const rows = data ? (sort ? sortRows(data.lots, sort) : data.lots) : [];

  const list = usePagination(rows);

  const isCustom = selection.kind === "range";
  const pendingText = data ? describePendingBanner(data.pending) : null;
  const filtered = isScopeActive(scope);
  const emptyCopy = emptyStateCopy(filtered);

  /** Downloads exactly the table on screen: same range, mode and sort order. */
  async function exportToExcel() {
    if (!data) return;
    setExporting(true);
    setExportError(null);
    try {
      const notes = [
        describeRange(data.range),
        `Valorización: ${MODE_LABELS[data.mode]}. ${describeValuationNote(data.mode, data.valuation)}`,
        ...(pendingText ? [pendingText] : []),
      ];
      const filtersNote = describeScope(scope, data.options);
      if (filtersNote) notes.push(filtersNote);
      const workbook = buildProfitabilityWorkbook(
        data,
        rows,
        notes,
        totalLabel(filtered),
        scopeFileLabel(scope, data.options),
      );
      // Loaded on demand so the library stays out of the page bundle.
      const { default: writeXlsxFile } = await import("write-excel-file/browser");
      await writeXlsxFile(workbook.data, { sheet: workbook.sheet, columns: workbook.columns }).toFile(
        workbook.fileName,
      );
    } catch (error: unknown) {
      setExportError(reportExportFailure(error));
    } finally {
      setExporting(false);
    }
  }

  function chooseCampaign(value: string) {
    setCustomError(null);
    if (value === CUSTOM) {
      setCampaign(CUSTOM);
      return;
    }
    setCampaign(value);
    setSelection({ kind: "campaign", campaign: value });
  }

  function applyCustomRange() {
    const problem = validateCustomRange(customFrom, customTo);
    setCustomError(problem);
    if (problem) return;
    setSelection({ kind: "range", from: customFrom, to: customTo });
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader
          title="Rentabilidad por lote"
          subtitle="Ingreso devengado por los partes aprobados, menos el costo estándar y los gastos del lote."
        />

        <div className="space-y-4 p-5">
          <div className="flex flex-wrap items-end gap-3">
            <SelectField
              label="Campaña"
              value={isCustom || campaign === CUSTOM ? CUSTOM : campaign}
              options={[...options, { value: CUSTOM, label: "Rango personalizado" }]}
              onChange={(e) => chooseCampaign(e.target.value)}
              className="min-w-48"
            />
            <SelectField
              label="Cliente"
              value={scope.clientId}
              options={[ALL, ...scopeOptions.clients.map((item) => ({ value: item.id, label: item.name }))]}
              onChange={(e) => setScope((current) => selectClient(current, e.target.value))}
              className="min-w-40"
            />
            <SelectField
              label="Campo"
              value={scope.farmId}
              options={[ALL, ...farmOptions(scopeOptions, scope)]}
              onChange={(e) => setScope((current) => selectFarm(current, e.target.value))}
              className="min-w-40"
            />
            <SelectField
              label="Lote"
              value={scope.lotId}
              options={[ALL, ...lotOptions(scopeOptions, scope)]}
              onChange={(e) => setScope((current) => selectLot(current, e.target.value))}
              className="min-w-40"
            />
            {(campaign === CUSTOM || isCustom) && (
              <>
                <TextField
                  label="Desde"
                  type="date"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                />
                <TextField
                  label="Hasta"
                  type="date"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                />
                <Button variant="secondary" onClick={applyCustomRange}>
                  Aplicar
                </Button>
              </>
            )}

            <div className="ml-auto flex gap-1" role="tablist" aria-label="Valorización">
              {MODES.map((value) => (
                <TabButton key={value} active={mode === value} onClick={() => setMode(value)}>
                  {MODE_LABELS[value]}
                </TabButton>
              ))}
            </div>

            <Button variant="secondary" onClick={exportToExcel} disabled={!canExport(state, exporting)}>
              {exporting ? "Generando…" : "Exportar a Excel"}
            </Button>
          </div>

          {customError && <Alert tone="error">{customError}</Alert>}
          {exportError && <Alert tone="error">{exportError}</Alert>}

          {data && (
            <p className="text-sm text-ink-soft">
              {describeRange(data.range)}. {describeValuationNote(data.mode, data.valuation)}
            </p>
          )}

          {pendingText && <Alert tone="warning">{pendingText}</Alert>}

          {state.status === "error" && <Alert tone="error">{state.message}</Alert>}

          {state.status === "loading" && <TableSkeleton rows={5} columns={COLUMNS.length} />}

          {data && data.lots.length === 0 && (
            <EmptyState
              icon={<FinanceIcon />}
              title={emptyCopy.title}
              subtitle={emptyCopy.subtitle}
            />
          )}

          {data && data.lots.length > 0 && (
            <div className="max-h-[32rem] overflow-auto rounded-lg border border-agro-border">
              <table className="text-numeric w-full border-collapse text-left text-sm">
                <thead className="sticky top-0 z-10 bg-base-subtle text-xs text-ink-soft">
                  <tr>
                    {COLUMNS.map((column) => (
                      <SortHeader
                        key={column.column}
                        column={column.column}
                        label={column.label}
                        numeric={column.numeric}
                        sort={sort}
                        onSort={(value) => setSort((current) => nextSort(current, value))}
                      />
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-agro-border">
                  {list.rows.map((row) => (
                    <tr
                      key={row.lotId}
                      className="cursor-pointer hover:bg-base-subtle/60"
                      onClick={() => setDetailLot({ lotId: row.lotId, lotName: row.lotName })}
                    >
                      <td className="px-3 py-2.5">
                        <button
                          type="button"
                          className="text-left font-medium text-ink underline-offset-2 hover:underline"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDetailLot({ lotId: row.lotId, lotName: row.lotName });
                          }}
                        >
                          {row.lotName}
                        </button>
                        <span className="block text-xs text-ink-soft">{row.farmName}</span>
                      </td>
                      <td className="px-3 py-2.5">{row.clientName}</td>
                      <td className="px-3 py-2.5 text-right">{formatDecimal(row.areaHa, 0, 2)} ha</td>
                      <td className="px-3 py-2.5 text-right">{formatArs(row.incomeArs)}</td>
                      <td className="px-3 py-2.5 text-right">{formatArs(row.costArs)}</td>
                      <td className={`px-3 py-2.5 text-right font-medium ${marginTone(row.marginArs)}`}>
                        {formatMarginArs(row.marginArs)}
                      </td>
                      <td className={`px-3 py-2.5 text-right ${marginTone(row.marginPerHaArs)}`}>
                        {formatMarginArs(row.marginPerHaArs)}
                      </td>
                      <td className={`px-3 py-2.5 text-right ${marginTone(row.profitability)}`}>
                        {formatProfitability(row.profitability)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="sticky bottom-0 z-10 border-t-2 border-agro-border-strong bg-card font-semibold text-ink">
                  <tr>
                    <td className="px-3 py-2.5" colSpan={2}>
                      {totalLabel(filtered)}
                    </td>
                    <td className="px-3 py-2.5 text-right">{formatDecimal(data.totals.areaHa, 0, 2)} ha</td>
                    <td className="px-3 py-2.5 text-right">{formatArs(data.totals.incomeArs)}</td>
                    <td className="px-3 py-2.5 text-right">{formatArs(data.totals.costArs)}</td>
                    <td className={`px-3 py-2.5 text-right ${marginTone(data.totals.marginArs)}`}>
                      {formatMarginArs(data.totals.marginArs)}
                    </td>
                    <td className={`px-3 py-2.5 text-right ${marginTone(data.totals.marginPerHaArs)}`}>
                      {formatMarginArs(data.totals.marginPerHaArs)}
                    </td>
                    <td className={`px-3 py-2.5 text-right ${marginTone(data.totals.profitability)}`}>
                      {formatProfitability(data.totals.profitability)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}

          <Pager {...list} loading={state.status === "loading"} />
        </div>
      </Card>

      <LotDetailDrawer lot={detailLot} filter={filter} mode={mode} onClose={() => setDetailLot(null)} />
    </div>
  );
}
