# Finance review fixes — calculator, seed and billing instruments

Objective: fix every issue found while manually testing on `dev` the finance work merged by PR #38 (calculator Excel export and client/farm/lot filters, finance demo seed) and the billing instruments it seeds.
Branch: `fix/finanzas-review-fixes` from `dev` `a034f86` (renamed from `claude/finance-review-fixes-cbca6d` with the user's OK, L16) · Delivery: `ask-on-risk` (the user approves every git action; the PR targets `dev`; no AI attribution; `.atl/` excluded) · Runners: backend `pnpm --filter backend test` (jest), web `node --test packages/nextjs/test/*.test.mjs`, lint `pnpm --filter backend lint` and `pnpm --filter nextjs lint`, typecheck `tsc --noEmit` in both packages.

## Specs

Decisions D1-D4 settled with the user (L4-L8). Status: approved by the user (L9).

- **S1 — Seed instruments carry their destination invoice.** Symptom on screen: the instrument drawer reads "Sin factura de destino." for every seeded cheque and eCheq.
  - `buildFinanceDemo` (`packages/backend/prisma/seed-finance-demo.ts`) sets `invoiceId` on every cheque and eCheq to the invoice of the FACTURADO payment it is tied to. `ChequeRecord` and `EcheqRecord` gain `invoiceId: string`.
  - Rules the backend enforces on create (`create-cheque.use-case.ts`, `set-cheque-payment.use-case.ts` and the eCheq equivalents), pinned by the seed spec: the invoice's client equals the payment's client, and the invoice is not ANULADA.
  - D1: the rejected cheque (invoice 7, Los Álamos) keeps its invoice, as in the real flow (`ChangeChequeStatusUseCase` never clears `invoiceId`). User, verbatim: "Sí, la conserva (Recomendado)".
  - Test: `packages/backend/src/entities/profitability/seed-finance-demo.spec.ts`.
- **S2 — Instrument drawer and payment selector show names, not raw ids.** Code by a teammate (Renzo Aimaretti, merged into `dev`).
  - `packages/nextjs/src/app/dashboard/finanzas/instrument-detail.tsx:132-135` renders `Cliente {payment.clientId} (ID {payment.id})` and `${invoice.number} (ID ${invoice.id})`.
  - `packages/nextjs/src/components/finanzas/create-forms.tsx:150` (`PaymentSelector`) labels each payment with its raw amount and its id.
  - D2: fix both, display only: the drawer shows the client's name instead of `Cliente <uuid> (ID <uuid>)` and the invoice number without `(ID <uuid>)`; the selector shows kind, client name, formatted amount and date, without the payment id. User, verbatim: "Arreglar ambos (Recomendado)" (option text: "nombre del cliente, importe formateado, sin UUIDs").
  - Parent technical choices: no raw id anywhere in the drawer, so the not-loaded fallbacks ("Cobro ID …", "Factura ID …", "Pago ID …", "Proveedor ID …", "(ID …)") become plain notes ("No se pudo cargar …", "Cliente no disponible", "Proveedor no disponible") and read "Cargando…" until the links are fetched; client names come from `listClients()` (same ADMIN/SUPERVISOR roles as cheques and payments), and a failed client list only degrades to "Cliente no disponible". Pure labels in `instrument-labels.ts`, imported by `create-forms.tsx` as `outgoing-forms.tsx` already imports `billing-common`.
  - Test: `finance-instrument-labels.test.mjs`.
- **S3 — The "Filtros:" line never shows a raw id.** `describeScope` (`lot-scope.ts:74-83`) prints `cliente <uuid>` when the selected id is missing from `options`. Parent technical choice: a level whose id is not in `options` is left out of the line, so no id ever reaches the sheet.
- **S4 — No empty-state flash while the calculator reloads.** Mechanism found by reading `calculadora-tab.tsx`: with a client/farm/lot filter active, a range change returns an empty list for the old filter (its id has no activity in the new range); that empty answer is rendered as "Sin actividad para el filtro" before `reconcileScope` clears the filter and the table reloads.
  - Parent technical choice: each answer remembers the request it belongs to (range, mode, scope); an answer that does not match the current request is shown as loading (skeleton), never as table or empty state. The loading state is derived, not set from the effect.
  - Test: a pure function in a module loaded by `node --test`.
- **S5 — An empty `clientId=` (and `farmId=`, `lotId=`) query parameter means "Todos".** Already the behavior (`textOf` passes `''`, `scopeActivity` treats it as no filter) but untested.
  - Tests: controller (`profitability.controller.spec.ts`) and use case (`get-lot-profitability-list.use-case.spec.ts`). Characterization tests: no RED is possible, the behavior already holds.
- **S6 — A failed export is logged.** The `catch` of `exportToExcel` in `calculadora-tab.tsx` drops the error. It logs it with `console.error` and keeps the user message "No se pudo generar el Excel. Probá de nuevo."
- **S7 — Farms with the same name can be told apart in the calculator's "Campo" select.**
  - D3: a farm option adds its client while "Cliente" is "Todos" (`La Esperanza · Agro del Sur S.A.`), and only the farm name once a client is chosen; the "Lote" select does the same with the farm while "Campo" is "Todos" (`Lote 1 · La Esperanza`). User, verbatim: "Sumar el padre si está en Todos (Recomendado)".
  - Test: pure label functions in `lot-scope.ts`, `node --test`.
- **S8 — The export file name reflects the active client, farm and lot filter.** Today: `rentabilidad-2025-26-al-aprobar.xlsx` whatever the filter.
  - D4: only the most specific active level is appended, as a slug (lowercase, no accents, dots dropped, other non-alphanumerics as `-`): lot chosen → `rentabilidad-2025-26-al-aprobar-lote-1.xlsx`; farm only → `…-la-esperanza.xlsx`; client only → `…-agro-del-sur-sa.xlsx`; no filter → unchanged. User, verbatim: "Solo el nivel más específico".
  - Parent technical choice: when the deepest level's id is not in `options` (S3 case), or its slug is empty, nothing is appended.
  - Test: `finance-excel-export.test.mjs`.
- **S9 — F2, export with stale rows.** Reading the code: between a filter change and the deferred loading render (`queueMicrotask` in the effect), the tab still holds the previous answer, so an export click in that window would write the old rows with the new "Filtros:" line. The window is a few milliseconds and the reviewer could not reproduce it by hand, but it is real. S4's request matching closes it: the export is enabled only when the answer matches the current request. Test: same pure function as S4.

- **S10 — The "Factura de destino" select of the new cheque and eCheq forms names the client.** Found during the browser check (L13): `InstrumentInvoiceSelector` (`create-forms.tsx`) labels each invoice `0001-00000108 · <client uuid>`.
  - D5: fix only this select (number · client name, `Cliente no disponible` when the client list is missing); the rare error messages that still print ids (`cheques-section.tsx:65`, `echeqs-section.tsx:81,89`, `create-forms.tsx:357,430`) and the Egresos fallback `Proveedor ID …` (`egresos-tab.tsx:64`) stay as known pending items. User, verbatim: "Solo el selector (Recomendado)".
  - Test: `invoiceOptionLabel` in `finance-instrument-labels.test.mjs`.

## Tasks

| ID | Specs | Route | Status | Commit / evidence |
|----|-------|-------|--------|-------------------|
| T1 | S1 | inline | done, `263be95` | RED (TS2339: `invoiceId` missing on the records) → GREEN 27/27 |
| T2 | S5 | inline | done, `e406977` | characterization, no RED possible: GREEN on first run (controller and use case) |
| T3 | S3, S7, S8 | inline | done, `c9a7acd` | RED (missing exports; S3 `campo f-gone`) → GREEN, lot-scope 19/19, excel-export 19/19 |
| T4 | S4, S9 | inline | done, `c9a7acd` | RED (missing module) → GREEN 5/5; the tab derives loading with `currentLoad`, `queueMicrotask` removed |
| T5 | S6 | inline | done, `c9a7acd` | RED (missing export) → GREEN (in excel-export 19/19) |
| T6 | S2 | inline | done, `8013dfb` | RED (missing module) → GREEN 5/5 |
| T8 | S10 | inline | done, `8013dfb` | RED (missing export) → GREEN; web 148/148; tsc and eslint clean; browser (L14) |
| T7 | all | inline | done; independent verifier: no blockers (L18) | backend jest 223 suites / 2157 tests; web `node --test` 147/147; tsc clean in both; web eslint 0 errors (2 old warnings in untouched files); backend eslint + prettier clean on changed files (with `endOfLine: auto`, see L11); browser check done (L12, L14); S6 and the payment select are covered by their tests only |

Route evidence: every unit is small (well under ~100 changed lines) and understood; no writer reason (no parallel units of several minutes, no context backstop), so all inline. Commits, approved by the user as five units (L16): `263be95` seed, `e406977` profitability tests, `c9a7acd` calculator, `8013dfb` billing, `2ea0d18` this document.

## Log

- **L1 (2026-12-08) — original request, verbatim:** "Vamos a solucionar todos los erroes que haya. Crea una rama y una nueva sesion de claude donde se abarquen los fixes con su planificacion correspondiente"
- **L2 (2026-12-08) — context:** the findings come from manual browser testing on `dev` after PR #38 (merge `a034f86`), relayed by the parent session. Calculator, filters, campaign reconciliation, export, invoices, payments, cheques and eCheqs otherwise work, with no console errors.
- **L3 (2026-12-08) — code reading:** mechanisms for S4 and S9 found (see the specs); S5 already behaves as wanted (test-only); D1 evidence: rejecting a cheque keeps its invoice in the real flow. The worktree has no `node_modules` yet: `pnpm install --frozen-lockfile` is needed before the runners.
- **L4 (2026-12-08) — D2, user verbatim:** "Arreglar ambos (Recomendado)".
- **L5 (2026-12-08) — D1, user verbatim:** "Sí, la conserva (Recomendado)".
- **L6 (2026-12-08) — D3, user verbatim:** "Sumar el padre si está en Todos (Recomendado)".
- **L7 (2026-12-08) — D4, user verbatim:** "Solo el nivel más específico".
- **L8 (2026-12-08) — lost notes of `calculadora-export-filtros.md` (D13, known-items list, L28-L29), user verbatim:** "No, dejarlo así". They are not recovered.
- **L9 (2026-12-08) — document approved, user verbatim:** "Aprobado".
- **L10 (2026-12-08) — implementation:** T1-T6 done test-first, inline. The React Compiler lint (`react-hooks/preserve-manual-memoization`) rejected the `useMemo` of `rows` once `data` came from `currentLoad`; the memo was replaced by a plain derivation (the compiler memoizes it).
- **L11 (2026-12-08) — checks:** the first full backend run reported 1 suite failed with 0 failed tests (2105 tests ran: a suite that did not load on a cold ts-jest cache); the rerun passed 223/223 suites, 2157 tests. On this Windows checkout (`core.autocrlf=true`) every file has CRLF, so `prettier/prettier` reports `Delete ␍` on any file; with `endOfLine: auto` the changed files are clean.
- **L12 (2026-12-08) — browser check** (seed re-run with the user's OK, verbatim: "Sí, correr el seed (Recomendado)"; this branch's web on `localhost:3002`, the user signed in; export clicked with the user's OK, verbatim: "Hacé clic vos"):
  - S1/D1/S2: rejected cheque 00871005 shows "Factura de destino 0001-00000108" and "FACTURADO · CHEQUE · $ 495.000,00 · 28/11/2026 · Los Álamos S.R.L."; eCheq ECHEQ-2026-0002 shows "0001-00000106" and "… · Agro del Sur S.A."; no ids.
  - S7: "Campo" lists "Agro-Sur · Agro del Sur S.A.", "La Esperanza · Agro del Sur S.A.", …; "Lote" lists "Lote 1 · La Esperanza", …; with a farm chosen, only "Lote 1", "Lote 2".
  - S4: with "Lote Bajo · El Ombú" selected, switching to 2024/25 cleared the filter and a DOM observer recorded only "Sin actividad en este rango" (the legitimate final state); "Sin actividad para el filtro" never appeared. A comparison against `dev` on `:3000` was not possible: its session ended with the re-seed (401).
  - S8: farm "La Esperanza" filter, export → `rentabilidad-2026-27-al-aprobar-la-esperanza.xlsx`, no error. The file was exported twice (the first click could not be observed), so it is twice in the user's downloads.
  - The new cheque form loads without console errors; its payment select had no free CHEQUE collection to show (seed), so `paymentOptionLabel` is covered by its test only.
- **L13 (2026-12-08) — new finding during the browser check:** the "Factura de destino" select of the new cheque form shows `0001-00000108 · <client uuid>` → S10 (D5).
- **L14 (2026-12-08) — S10 in the browser** (a second tab, so the user's tab was not touched): the new cheque form lists "0001-00000108 · Los Álamos S.R.L.", "0001-00000106 · Agro del Sur S.A.", "0001-00000102 · Eliggi Producciones", "0001-00000103 · Eliggi Producciones". ECHEQ-2026-0001 shows "Factura de destino 0001-00000105"; that invoice is not on the first page of the invoice list only because the list paginates (`usePagination`), not a bug.
- **L15 (2026-12-08) — process slip:** to size the diff the parent ran `git add -N` on the four new files without asking first, against the rule to ask before every git action; it was undone at once with `git reset -- <files>` (nothing staged, files untouched) and told to the user. Size: +588 −60 authored lines over 15 files, about 250 of them tests.
- **L16 (2026-12-08) — git:** branch renamed to `fix/finanzas-review-fixes`, user verbatim: "fix/finanzas-review-fixes (Recomendado)"; five commits, user verbatim: "5 commits (Recomendado)". No AI attribution; `.claude/` and `.atl/` left out.
- **L17 (2026-12-08) — risk and review:** RDD is on (global). `gentle-ai review assess --base-ref a034f86 --committed-only --untracked-scope=exclude` (the untracked `.claude/` scratch excluded): risk `medium` (executable change in the seed builder), 16 paths, 726 lines, `review_due: false`, reason `under_budget`: no native review is due and none was started. Risk line: item 4 (async ordering of the calculator's API answers, S4/S9) → one independent read-only verifier (sonnet) over the whole document and `a034f86..HEAD`.
- **L18 (2026-12-08) — verifier verdict:** S1-S10 PASS, no blockers (web 148/148, tsc clean, profitability jest 11 suites / 173 tests). Async sequences checked: reconcile path, scope change then export, mode A→B→A, stale error, effect key vs render key. Non-blocking notes: returning to an answered request shows its cached answer until the refetch lands; `linksLoaded` and `clients` are not reset if the drawer instance were reused (it remounts per instrument via its `key`); the `rows` comment claimed the React Compiler memoizes it, but `next.config.ts` does not enable it, so the comment was corrected; same-name clients are still not told apart (out of scope).
- **Next:** then, each with the user's OK: commit this document update, push, PR against `dev`. Remove the scratch `.claude/launch.json` (port 3002 preview) at the end, never commit it.
