import type { Cell, CellObject, Row, SheetData } from "write-excel-file/browser";
import type {
  LotProfitabilityListDTO,
  LotProfitabilityRowDTO,
  ProfitabilityRangeDTO,
  ValuationMode,
} from "@/api/client";

/**
 * Excel export of the calculator table. Pure: it turns the list the screen
 * already holds into the rows of one sheet; the tab writes the file with
 * `write-excel-file`. Figures go as numbers so the sheet can be summed and
 * filtered, and Excel shows them with the reader's own separators. No runtime
 * imports: this file is loaded directly by `node --test`.
 */

const SHEET_NAME = "Rentabilidad";
const TITLE = "Rentabilidad por lote";
const TOTAL_LABEL = "Total de la firma";
const EXPORT_FAILED = "No se pudo generar el Excel. Probá de nuevo.";

const MONEY_FORMAT = '"$ "#,##0.00';
const AREA_FORMAT = "#,##0.00";
const PERCENT_FORMAT = "0.0%";

const COLUMNS: Array<{ label: string; width: number }> = [
  { label: "Campo", width: 24 },
  { label: "Lote", width: 20 },
  { label: "Cliente", width: 24 },
  { label: "Superficie (ha)", width: 15 },
  { label: "Ingreso", width: 18 },
  { label: "Costo estándar", width: 18 },
  { label: "Gastos", width: 18 },
  { label: "Costo total", width: 18 },
  { label: "Margen bruto", width: 18 },
  { label: "Margen / ha", width: 16 },
  { label: "Rentabilidad (%)", width: 16 },
];

const DECIMAL_PATTERN = /^(-)?(\d+)(?:\.(\d+))?$/;

const MODE_SLUGS: Record<ValuationMode, string> = {
  AL_APROBAR: "al-aprobar",
  A_VALOR_HOY: "a-valor-hoy",
};

export type ProfitabilityWorkbook = {
  sheet: string;
  data: SheetData;
  columns: Array<{ width: number }>;
  fileName: string;
};

type Bold = Pick<CellObject, "fontWeight">;

/** A decimal string as a number cell; `null` (undefined figure) stays empty. */
function numberCell(value: string | null, format: string, style: Bold = {}): Cell {
  if (value === null) return null;
  return { value: Number(value), type: Number, format, ...style };
}

function textCell(value: string, style: Bold = {}): CellObject {
  return { value, type: String, ...style };
}

function lotRow(row: LotProfitabilityRowDTO): Row {
  return [
    textCell(row.farmName),
    textCell(row.lotName),
    textCell(row.clientName),
    numberCell(row.areaHa, AREA_FORMAT),
    numberCell(row.incomeArs, MONEY_FORMAT),
    numberCell(row.standardCostArs, MONEY_FORMAT),
    numberCell(row.expensesArs, MONEY_FORMAT),
    numberCell(row.costArs, MONEY_FORMAT),
    numberCell(row.marginArs, MONEY_FORMAT),
    numberCell(row.marginPerHaArs, MONEY_FORMAT),
    numberCell(row.profitability, PERCENT_FORMAT),
  ];
}

/**
 * Exact sum of decimal strings by BigInt arithmetic, so no cent drifts through
 * binary floats; `null` when a value is malformed. Used for the cost breakdown,
 * which the API totals do not carry. A fixed number (not an Excel formula) so
 * viewers that do not calculate, such as phone or mail previews, still show it.
 */
function sumDecimals(values: readonly string[]): string | null {
  const parsed = values.map((value) => DECIMAL_PATTERN.exec(value.trim()));
  if (parsed.some((match) => match === null)) return null;

  const scale = Math.max(0, ...parsed.map((match) => (match?.[3] ?? "").length));
  let total = BigInt(0);
  for (const match of parsed) {
    const [, sign, integer, fraction = ""] = match as RegExpExecArray;
    const units = BigInt(integer + fraction.padEnd(scale, "0"));
    total += sign ? -units : units;
  }

  const negative = total < BigInt(0);
  const digits = (negative ? -total : total).toString().padStart(scale + 1, "0");
  const text = scale > 0 ? `${digits.slice(0, -scale)}.${digits.slice(-scale)}` : digits;
  return negative ? `-${text}` : text;
}

/**
 * The sheet of the calculator: title, the notes shown above the table (range,
 * valuation, unvalued reports), a blank row, the column header, one row per
 * lot in the order given (the screen's sort) and the firm total. `scopeLabel`
 * is the most specific active filter, which ends the file name.
 */
export function buildProfitabilityWorkbook(
  list: LotProfitabilityListDTO,
  rows: readonly LotProfitabilityRowDTO[],
  notes: readonly string[],
  totalLabel: string = TOTAL_LABEL,
  scopeLabel: string | null = null,
): ProfitabilityWorkbook {
  const bold: Bold = { fontWeight: "bold" };
  const head: SheetData = [
    [{ value: TITLE, type: String, fontWeight: "bold", fontSize: 14 }],
    ...notes.map((note): Row => [textCell(note)]),
    [],
    COLUMNS.map((column) => textCell(column.label, bold)),
  ];

  const { totals } = list;

  const total: Row = [
    textCell(totalLabel, bold),
    null,
    null,
    numberCell(totals.areaHa, AREA_FORMAT, bold),
    numberCell(totals.incomeArs, MONEY_FORMAT, bold),
    numberCell(sumDecimals(rows.map((row) => row.standardCostArs)), MONEY_FORMAT, bold),
    numberCell(sumDecimals(rows.map((row) => row.expensesArs)), MONEY_FORMAT, bold),
    numberCell(totals.costArs, MONEY_FORMAT, bold),
    numberCell(totals.marginArs, MONEY_FORMAT, bold),
    numberCell(totals.marginPerHaArs, MONEY_FORMAT, bold),
    numberCell(totals.profitability, PERCENT_FORMAT, bold),
  ];

  return {
    sheet: SHEET_NAME,
    data: [...head, ...rows.map(lotRow), total],
    columns: COLUMNS.map(({ width }) => ({ width })),
    fileName: profitabilityFileName(list.range, list.mode, scopeLabel),
  };
}

/**
 * `rentabilidad-2025-26-al-aprobar.xlsx` or `rentabilidad-<from>_<to>-a-valor-hoy.xlsx`,
 * plus the slug of the most specific active filter when there is one
 * (`rentabilidad-2025-26-al-aprobar-lote-1.xlsx`).
 */
export function profitabilityFileName(
  range: ProfitabilityRangeDTO,
  mode: ValuationMode,
  scopeLabel?: string | null,
): string {
  const period = range.campaign ? range.campaign.replace("/", "-") : `${range.from}_${range.to}`;
  const scope = scopeLabel ? fileSlug(scopeLabel) : "";
  return `rentabilidad-${period}-${MODE_SLUGS[mode]}${scope ? `-${scope}` : ""}.xlsx`;
}

/** Lowercase, no accents, dots dropped (`S.A.` → `sa`), any other run of symbols as one `-`. */
function fileSlug(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\./g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * A failed export: the error goes to the console, so it can be diagnosed, and
 * the user gets the retry message.
 */
export function reportExportFailure(
  error: unknown,
  log: (...args: unknown[]) => void = console.error,
): string {
  log("Excel export failed", error);
  return EXPORT_FAILED;
}
