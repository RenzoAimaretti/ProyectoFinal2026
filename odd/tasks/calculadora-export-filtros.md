# Calculator fixes — Excel export and filters

Objective: after Sprint 4, let the ADMIN export the lot profitability calculator to Excel, then add more filters to it (client, lot, etc.), and finish with a general review.
Branch: `fix/calculadora-export-filtros` (from `dev` 2acc65c) · Delivery: `ask-on-risk` (user approves every commit, push and PR; PRs target `dev`) · Runners: backend `pnpm --filter backend test` (jest), `pnpm --filter backend test:e2e`; web `node --test packages/nextjs/test/*.test.mjs`, `pnpm --filter nextjs lint`.

## Specs

Planning in progress (grill-me, one decision per turn). Requirements are added here as decisions close.

- **S1 — Excel export.** User, verbatim: "la capacidad de exportar la calculadora de finanzas a un excel, por si se quiere compartir o algo".
  - D1 content: the table only — what the screen shows with the active filters (range and mode header, lot rows, firm total); no per-lot detail. User, verbatim: "Solo la tabla".
  - D2 format: a real `.xlsx` file (numbers stored as numbers, bold header, currency format, total row), built with `write-excel-file` (write-only, browser, single dependency `fflate`); `xlsx`/SheetJS on npm is discarded (frozen at 0.18.5 with known vulnerabilities). User, verbatim: "Excel real (.xlsx)".
  - D3 where: built in the browser from the data already on screen (`state.data`, current sort order included); no backend change and no new endpoint. User, verbatim: "En el navegador".
  - D4 columns: Campo, Lote, Cliente, Superficie (ha), Ingreso, Costo estándar, Gastos, Costo total, Margen bruto, Margen/ha, Rentabilidad (%) — field and lot split, cost broken down from `standardCostArs` and `expensesArs` already in each row; above the table a header with the range, the valuation mode and, when present, the unvalued-reports notice, as on screen. User, verbatim: "Separadas y con desglose".
  - D5 formalization: this feature document only, no openspec change. User, verbatim: "Solo el doc ODD".
  - Parent technical choices, presented to the user before D5 without objection:
    - an "Exportar a Excel" button in the filter bar, disabled while loading, on error or with no lots;
    - one sheet "Rentabilidad": title, notes (range, valuation, unvalued-reports notice), a blank row, the column header in bold, the lots in the screen's order and "Total de la firma" in bold;
    - amounts as numbers formatted `"$ "#,##0.00`, area `#,##0.00`, profitability ratio as a number formatted `0.0%`; a `null` figure is an empty cell, not "—";
    - the API totals carry no cost breakdown, so the total row of "Costo estándar" and "Gastos" is computed by the client (superseded by D7: no Excel formula);
    - file name `rentabilidad-<campaña o desde_hasta>-<modo>.xlsx`, e.g. `rentabilidad-2025-26-al-aprobar.xlsx`;
    - a pure builder tested with `node --test`; the tab only calls it and writes the file; `write-excel-file` is loaded on demand.
  - D7 breakdown totals: a fixed exact sum (BigInt over the decimal strings of the exported rows) written as a number, not an Excel `SUM` formula, so viewers that do not calculate (phone or mail previews) show it; it does not update if someone edits a row. User, verbatim: "Suma exacta fija".
- **S2 — More filters.** User, verbatim: "agregar algunos filtros mas para aplicar dentro de la calcualdora, puede ser por cliente, por lote, etc.".
  - D6 which: client, farm and lot, in cascade (choosing a client narrows the farms, a farm narrows the lots); they choose which lots appear and every lot keeps its full figures; labor and expense-category filters are out (they change what margin means). User, verbatim: "Cliente, campo y lote".
- **S3 — General review.** User, verbatim: "hartemos un repaso general de todo para ver si no tenemos que fixear algo mas antes de cerrarlo".

## Tasks

| ID | Specs | Route | Status | Commit / evidence |
|----|-------|-------|--------|-------------------|
| T1 | S1 | inline | done, uncommitted (awaiting the user's OK) | RED (missing module) → GREEN; D7 RED → GREEN; web 110/110; tsc clean; lint 0 errors; verifier: no blockers |
| T2 | S2 | tbd | planning | — |
| T3 | S3 | tbd | pending | — |

## Log

- **L1 (2026-11-29) — original request, verbatim:**
  > Reliazado el sprint 4 y habiendo charlado con mis compañeros quiero que apliquemos los siguiente scambios sobre este. Para esto vamos a crear una rama de fix/ donde lo que vamos a corregir primeramente es la capacidad de exportar la calculadora de finanzas a un excel, por si se quiere compartir o algo. Y luego, agregar algunos filtros mas para aplicar dentro de la calcualdora, puede ser por cliente, por lote, etc. Vamos a seguir las metodologias que usamos para desarrollar el sprint, donde mas vas a hacer varias preguntas y lo vamos a ir trabajando juintos. Luego hartemos un repaso general de todo para ver si no tenemos que fixear algo mas antes de cerrarlo.
- **L2 (2026-11-29) — survey:**
  - Branch `fix/calculadora-export-filtros` cut from `dev` (2acc65c, equal to `origin/dev`).
  - Calculator web: `packages/nextjs/src/app/dashboard/finanzas/calculadora-tab.tsx`. Filters today: campaign or custom range, and valuation mode (`AL_APROBAR` / `A_VALOR_HOY`). Table of 8 columns plus a totals row; the per-lot detail is a drawer that calls a second endpoint.
  - Calculator API: `GET /profitability/lots` and `GET /profitability/lots/:lotId`, ADMIN only; query `campaign`, `from`, `to`, `mode` (`profitability.controller.ts`).
  - No Excel or CSV library in any package; the only file download is `downloadFuelReceipt` (`packages/nextjs/src/api/client.ts:1108`).
- **L3 (2026-11-29) — D1:** asked what the Excel holds (table only vs table plus per-lot detail, which needs N calls or a new endpoint); user: "Solo la tabla".
- **L4 (2026-11-29) — D2:** asked CSV vs real `.xlsx` (API amounts are dot-decimal strings, which an es-AR Excel misreads in a CSV); npm checked: `write-excel-file` 4.1.1, `exceljs` 4.4.0, `xlsx` 0.18.5. User: "Excel real (.xlsx)".
- **L5 (2026-11-29) — D3:** asked browser vs a new backend endpoint; user: "En el navegador".
- **L6 (2026-11-29) — D4:** asked screen columns vs split columns with the cost breakdown; user: "Separadas y con desglose". Found: the sprint 4 openspec change (`openspec/changes/sprint4-rentabilidad-indexacion/`) is still unarchived; its spec R-FIN-12..14 describes the calculator.
- **L7 (2026-11-29) — D5 and T1 start:** offered the export plan plus a choice between this document only and an openspec change; user: "Solo el doc ODD". Route T1: inline (one unit, about 300 lines; no writer reason).
- **L8 (2026-11-29) — T1 result:**
  - **Dependency:** `pnpm --filter nextjs add write-excel-file@^4.1.1`. `packages/nextjs/package.json` gains it; `pnpm-lock.yaml` adds `write-excel-file@4.1.1` (its `fflate@0.8.3` was already in the lock) and re-keys the `eslint-import-resolver-typescript`/`eslint-plugin-import` peer strings with the same versions.
  - **Code:** new `finanzas/excel-export.ts` (`buildProfitabilityWorkbook`, `profitabilityFileName`; type-only imports); `format.ts` gains `describeValuationNote`, and the calculator's note under the filters now uses it (same text, pinned by a test); `calculadora-tab.tsx` gains the button, an error alert and the on-demand import of `write-excel-file/browser`.
  - **Tests:** `test/finance-excel-export.test.mjs`, 9 tests. RED observed: module not found. GREEN: 9/9, including a run of `write-excel-file/node` over the workbook.
  - **Checks:** web `node --test test/*.test.mjs` 106/106 (baseline 97); web tsc clean; `nextjs lint` 0 errors, 2 pre-existing warnings.
  - **Real file:** a sample generated in the scratchpad and unzipped: sheet `Rentabilidad`, formulas `SUM(F6:F7)` and `SUM(G6:G7)` on the right rows, formats `"$ "#,##0.00`, `#,##0.00`, `0.0%`.
  - **Not checked:** the button in a running app, and opening the file in Excel (formulas have no cached value; Excel computes them on open).
  - **Risk:** item 5 (new runtime dependency) → independent verifier (sonnet).
- **L9 (2026-11-29) — T1 verification:**
  - **Verifier (sonnet, read-only):** no blockers. D1-D5 and every parent technical choice PASS. The lockfile only adds `write-excel-file@4.1.1` (its `fflate@0.8.3` was already locked) plus eslint peer-string re-keying with identical versions; `write-excel-file/browser` is a valid export, loaded with a dynamic import; `excel-export.ts` keeps type-only imports; the note refactor is character-identical in both modes; the export only uses the ADMIN-only data already on screen. Its own runs: web 106/106, tsc clean, lint 0 errors.
  - **Non-blocking notes:** (1) the two `SUM` cells carry no cached value (the library has no option for it, checked in `write-excel-file/modules/xlsx/files/sheet.xml/cell.js`), so viewers that do not calculate (some phone or mail previews) show them empty; (2) "Costo total" comes from the API while its two parts are summed by Excel; (3) the export `catch` does not log.
  - **Probes:** its three probes were added as regression pins (third note shifts the rows and sums; no lots gives plain zeros; sorted rows with API totals). They passed first run, no production change. Export tests 12/12; web 109/109.
  - **Open:** note (1) is a product decision for the user (formula vs. a literal exact sum), queued after the pending filters question. Verifier and parent scratch removed.
- **L10 (2026-11-29) — D6:** asked client/farm/lot cascade vs also labor and expense category; user: "Cliente, campo y lote".
- **L11 (2026-11-29) — D7 and its change:** asked keep the `SUM` formula vs a fixed exact sum (the verifier's note 1); user: "Suma exacta fija". Tests first: the total-row test now expects numbers, a new exactness test (`0.10 + 0.20 = 0.3`, `-0.30 + 0.10 = -0.2`), and the row-shift probe asserts rows only. RED: 2 failures. GREEN: `sumDecimals` in `excel-export.ts` (BigInt, `null` on a malformed value), no `Formula` cell left. Export tests 13/13; web 110/110; tsc clean; lint 0 errors. Risk: none beyond T1's item 5, already verified; no new verifier.
