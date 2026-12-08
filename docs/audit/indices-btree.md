# B-tree index coverage — Sprint 5

Complemento de `docs/audit/prisma-auditoria.md` (T2 de `odd/tasks/prisma-geo-index-audit.md`).
Pregunta que responde: **¿los índices declarados sirven a las consultas que el backend emite?**

`S` = `packages/backend/prisma/schema.prisma`.
`E/<area>/<archivo>` = `packages/backend/src/entities/<area>/adapters/outbound/<archivo>`.

## Método y límite

- El mapeo consulta → índice es **estático**: sale de leer los repositorios, no de un plan de
  ejecución. "Cubierto" significa que el prefijo de columnas declarado coincide con el filtro y,
  cuando corresponde, con el orden. No afirma que el planner lo elija.
- Excepción: los tres índices que se agregaron en esta tarea **sí** están verificados contra una
  base real, con plan de ejecución, por `packages/backend/test/indexes.integration.cjs`.
- Un índice no puede servir a un filtro que Prisma traduce a un `JOIN` (`where: { client: { tenantId } }`).
  Esos casos se marcan `filtro por relación` y no se cuentan como índices faltantes: la solución no
  es un btree sobre la tabla hija.

## Lo que se agregó, y qué lo justifica

Una migración, `20261202153555_add_list_query_indexes`. Tres índices, cada uno con un consumidor
que estaba pagando un sort completo de las filas de su empresa o cliente.

| Índice | Consulta que lo usa | Antes |
|---|---|---|
| `Expense("companyId", date)` | `Expense.findAll`: `where companyId, deletedAt null [, lotId] [, categoryId] [, rango de fechas]`, `orderBy date desc, createdAt desc` (`E/expense/prisma-expense.repository.ts:57-77`) | el único índice de fecha era `(companyId, lotId, date)`: servía solo cuando se filtraba por lote. El dashboard filtra por empresa. |
| `MachineActivity("companyId", date)` | `MachineActivity.findAllByCompany`: `where companyId`, `orderBy date desc, id asc` (`E/machine-activity/prisma-machine-activity.repository.ts:69-75`) | solo `(companyId)`: el orden por fecha se resolvía ordenando todas las filas de la empresa. |
| `Reception("clientId", date)` | `Reception.findAllByClient`: `where clientId`, `orderBy date desc, id asc` (`E/reception/prisma-reception.repository.ts:69-76`) | solo `(clientId)`, mismo caso. |

Los dos últimos **reemplazan** al índice de una columna en lugar de sumarse: `(companyId, date)`
cubre todo lo que `(companyId)` cubría, por prefijo. Dejar los dos habría sido duplicación con
costo de escritura y cero beneficio.

El `id asc` de desempate no se replica en el índice a propósito: solo desambigua filas de la misma
fecha, y Postgres resuelve eso con un *incremental sort* sobre el índice de fecha. Incluirlo
agregaría una columna de índice para un puñado de filas.

`Reception.findAllByTenant` (`E/reception/prisma-reception.repository.ts:78-86`) filtra
`client: { tenantId }`, o sea por relación, y ordena por fecha. Ningún índice directo lo arregla;
queda documentado, no resuelto.

## Cobertura por modelo

| Modelo | Consulta observada | Declarado | Veredicto |
|---|---|---|---|
| Company | `where tenantId` (`E/company/prisma-company.repository.ts:16`) | `[tenantId]` `S:72` | cubierto |
| User | `where tenantId` (`E/user/prisma-user.repository.ts:17`) | `[tenantId]` `S:120` | cubierto |
| UserCompany | `where userId, active`, orden por `company.name` (`E/machine-report/prisma-machine-report.repository.ts:10-13`) | unique `[userId, companyId]` `S:87` | filtro cubierto, orden por relación |
| RefreshToken | `where revokedAt null, expiresAt > now` | `[userId]` `S:132` | **sin índice por vencimiento** (no se agregó: no se leyó el consumidor, ver nota final) |
| Client | `where tenantId, deleted false`, `orderBy name asc` (`E/field-catalog/prisma-field-catalog.repository.ts:21,48-51`) | `[tenantId]` `S:172` | filtro cubierto, orden sin cubrir |
| InputCategory | mismo patrón (`E/field-catalog/…:94-97`) | unique `[tenantId, name]` `S:189` | cubierto, `deleted` residual |
| Input | `where tenantId`, `orderBy name asc` (`E/field-catalog/…:99-108`); `count(filters)` (`E/input-category/prisma-input-category.repository.ts:30`) | `[tenantId]` `S:212`, `[tenantId, categoryId]` `S:213` | filtro cubierto, orden sin cubrir |
| LaborType | `where tenantId, deleted false`, `orderBy name asc` (`E/field-catalog/…:63-66`) | unique `[tenantId, name]` `S:238` | cubierto, `deleted` residual |
| LaborTypeCategory | `where laborTypeId`, orden por `category.name` (`E/labor-type/prisma-labor-type-category.repository.ts:14-17`) | `@@id([laborTypeId, categoryId])` `S:249` | filtro cubierto, orden por relación |
| Farm | `where clientId` (`E/farm/prisma-farm.repository.ts:21-23`) | `[clientId]` `S:271` | cubierto |
| Farm | `where deleted false, client:{…}` (`E/field-catalog/…:21-22,53-56`) | — | filtro por relación |
| Lot | `where farm:{clientId}` (`E/lot/prisma-lot.repository.ts:35-38`) | `[farmId]` `S:300` | filtro por relación |
| Task | `where lotId IN, status, finishedAt != null` (`E/lot/prisma-lot-history.reader.ts:36-47`) | `[lotId]` `S:329`, `[status]` `S:331` | filtro combinado sin cubrir |
| Task | `where prescriptionStatus, lot:{…}`, `orderBy startedAt` (`E/recipe/prisma-task-prescription.adapter.ts:71-86`) | `[prescriptionStatus]` `S:332` | filtro cubierto, orden sin cubrir |
| Recipe | `where lotId`, `orderBy date desc` (`E/recipe/prisma-recipe.repository.ts:144-147`) | `[lotId, date]` `S:360` | cubierto |
| Recipe | `where status, lot:{…}`, `orderBy date desc` (`E/field-catalog/…:117-136`) | — | filtro por relación |
| RecipeItem | sin `find*` directo | `[recipeId]` `S:375`, `[inputId]` `S:376` | se lee anidado (`items`, `loadOrder asc`) |
| DailyReport | `where companyId`, `orderBy date desc` (`E/daily-report/prisma-daily-report.repository.ts:81-84`) | `[companyId, date]` `S:405` | cubierto |
| DailyReport | `where companyId, status, valuation null`, `orderBy date asc`, `take` (`E/valuation/prisma-daily-report.reader.ts:45-64`) | `[companyId, date]` `S:405` | company+date cubierto, `status` residual |
| DailyReport | `where lotId IN, status != X` (`E/lot/prisma-lot-history.reader.ts:27-29`) | `[lotId]` `S:408` | cubierto |
| DailyReportItem | `where dailyReport:{status, lot:{…}}` (`E/stock/prisma-stock-balance-summary.reader.ts:41-53`) | `[dailyReportId]` `S:422` | filtro por relación |
| Reception | `where status` (`E/reception/…`) | `[status]` `S:446` | cubierto |
| ReceptionItem | `where reception:{clientId, status}, validatedQuantity != null` (`E/stock/…:29-39`) | `[receptionId]` `S:466` | filtro por relación |
| Stock | `where clientId`, `orderBy inputId asc`; `where clientId, inputId` (`E/stock/prisma-stock.repository.ts:43-59`) | unique `[clientId, inputId]` `S:484` | cubierto |
| Machine | `where companyId`, `orderBy name asc` (`E/maintenance-threshold/prisma-alert.readers.ts:13-16`) | `[companyId]` `S:510` | filtro cubierto, orden sin cubrir |
| MaintenanceThreshold | `where companyId`, `orderBy machineType` (`E/maintenance-threshold/prisma-threshold.repository.ts:14-16`) | unique `[companyId, machineType]` `S:524` | cubierto |
| MachineUsage | `where machine:{companyId}, task:{…}` (`E/machine-usage/prisma-machine-usage.repository.ts:17-21`); `where machineId IN` (`E/machine-report/…:36-39`) | `[machineId]` `S:543` | primer caso por relación, segundo cubierto |
| MachineActivity | `where companyId IN` (`E/machine-report/…:20-24`) | `[companyId, date]` `S:573` | cubierto |
| Invoice | `where companyId, deleted false`, `orderBy issueDate desc` (`E/invoice/prisma-invoice.repository.ts:103-106`) | `[companyId, issueDate]` `S:616` | cubierto |
| InvoiceItem | sin `find*` directo | `[invoiceId]` `S:636`, `[taskId]` `S:637` | se lee anidado |
| Payment | `where companyId[, kind]`, `orderBy date desc` (`E/payment/prisma-payment.adapter.ts:211-213`) | `[companyId, date]` `S:662` | cubierto |
| Cheque | `where companyId[, status]`, `orderBy dueDate asc` (`E/cheque/prisma-cheque.repository.ts:76-78`) | `[companyId, dueDate]` `S:697` | cubierto |
| Echeq | `where companyId[, status]`, `orderBy dueDate asc` (`E/echeq/prisma-echeq.repository.ts:71-73`) | `[companyId, dueDate]` `S:729` | cubierto |
| InstrumentStatusChange | `where companyId, instrument, instrumentId`, `orderBy changedAt, id` (`E/cheque/prisma-cheque.repository.ts:128-130`) | `[companyId, instrument, instrumentId, changedAt, id]` `S:749` | cubierto |
| Photo | `where entityType, entityId`, `orderBy orderIndex, createdAt, id` (`E/photo/prisma-photo.repository.ts:11-28`) | `[entityType, entityId]` `S:766` | filtro cubierto, orden sin cubrir |
| Livestock | `where companyId` (`E/livestock/prisma-livestock.repository.ts:15-17`) | `[companyId]` `S:795` | cubierto |
| LivestockEvent | `where livestock:{companyId}` (`E/livestock-event/…:21-23`) | `[livestockId]` `S:813` | filtro por relación |
| WeightRecord | idem (`E/weight-record/…:19-21`) | `[livestockId]` `S:827` | filtro por relación |
| LivestockMovement | idem (`E/livestock-movement/…:14-18`) | `[livestockId]` `S:841` | filtro por relación |
| Tariff | `where companyId`, `orderBy createdAt asc` (`E/tariff/prisma-tariff.repository.ts:22-24`) | unique `[companyId, laborTypeId]` `S:1005` | filtro cubierto, orden sin cubrir |
| Expense | ver arriba | `[companyId, date]` `S:1120` **nuevo** | cubierto y verificado con plan |
| DailyReportValuation | `where companyId, lotId, dailyReport:{rango}`, `orderBy dailyReport.date` (`E/profitability/prisma-profitability.reader.ts:206-213`) | `[companyId, lotId]` `S:1052` | filtros cubiertos, orden por relación |
| ExpenseCategory | `where tenantId`, `orderBy name asc` (`E/expense-category/…:33-35`) | unique `[tenantId, name]` `S:1085` | cubierto |
| ExpenseSuggestion | `where companyId[, status][, suggestedBy]`, `orderBy createdAt desc` (`E/expense/prisma-expense-suggestion.repository.ts:68-74`) | `[companyId, status]` `S:1144`, `[suggestedBy]` `S:1145` | filtros cubiertos, orden sin cubrir |

## Prefijos duplicados (deuda documentada, no eliminada)

Un índice cuyas columnas son prefijo estricto de otro índice del mismo modelo no aporta nada: el
compuesto ya responde a toda consulta que use el prefijo.

| Modelo | Redundante | Lo cubre |
|---|---|---|
| UserCompany | `[userId]` `S:88` | unique `[userId, companyId]` `S:87` |
| InputCategory | `[tenantId]` `S:190` | unique `[tenantId, name]` `S:189` |
| Input | `[tenantId]` `S:212` | `[tenantId, categoryId]` `S:213` |
| LaborType | `[tenantId]` `S:239` | unique `[tenantId, name]` `S:238` |
| Recipe | `[lotId]` `S:359` | `[lotId, date]` `S:360` |
| ExpenseCategory | `[tenantId]` `S:1086` | unique `[tenantId, name]` `S:1085` |

No se eliminan en esta tarea: quitar índices es una decisión con su propio PR, y el beneficio
(escritura) es menor que el riesgo de reseñar seis tablas en caliente sin medir. El candidato obvio
es `InputCategory`, donde la duplicación está declarada dos líneas seguidas.

## Lo que queda sin resolver, a propósito

1. **`RefreshToken`** busca por `revokedAt null` + `expiresAt > now` sin índice que lo cubra.
   Aparece como candidato fuerte, pero no se verificó el consumidor y no se indexa por lo que
   parece: es el próximo que hay que leer antes de decidir.
2. **Los filtros por relación** (11 casos en la tabla) no se arreglan con un btree sobre la tabla
   hija. Prisma los traduce a `JOIN`, y el planner parte de la tabla padre. Antes de tocar nada
   hace falta un plan real con datos.
3. **El orden sin cubrir** (`orderBy name asc` sobre catálogos) es irrelevante a la escala actual:
   los catálogos por empresa son de decenas de filas. Indexarlos sería ruido.
4. **Ninguna de estas conclusiones sale de datos reales.** El siguiente paso honesto, ya fuera de
   esta tarea, es `pg_stat_statements` o `EXPLAIN (ANALYZE, BUFFERS)` sobre la base de desarrollo
   con volumen, y recién entonces decidir. Lo que hay acá es el mapa de dónde mirar.
