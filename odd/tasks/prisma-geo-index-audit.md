# ODD — prisma-geo-index-audit

> Organic Driven Development feature document.
> Engram mirror: `odd/prisma-geo-index-audit/tasks`
> Branch: `feat/prisma-geo-index-audit`, cut from `dev` = `a79ffef` (in sync with `origin/dev`).
> Notion task: "Auditoría Prisma, Índices Geoespaciales, CI/CD & Despliegue Staging" — Sprint 5,
> Fase 5: Consolidación & Pruebas, Responsable: Renzo - Dev 3 (Arquitectura). The Notion page is
> otherwise empty: the title is the only input.

## Specs

**S1 — Scope of the task.** The task title is the only requirement:

> "Auditoría Prisma, Índices Geoespaciales, CI/CD & Despliegue Staging"

Delivered as: (a) a Prisma schema/migration/client audit, (b) geospatial indexing implemented
for `Lot.polygon`, (c) a CI/CD + staging deployment proposal. No other requirement is assumed.

**S2 — CI/CD is documentation only in this task.** User decision:

> "Auditoría + índices; CI/CD aparte"

So: no CI workflow file, no Dockerfile, no staging environment and no deploy are created here.
The CI/CD deliverable is a written proposal, reviewable on its own, that another task can implement.

**S3 — Geospatial strategy.** User decision:

> "B — box nativo + GIST, con consulta real"

Meaning, literally: a native PostgreSQL `box` column holding the lot polygon's bounding box,
maintained by a trigger, indexed with GiST — plus an actual query that uses it. Explicitly
out of scope for this strategy: PostGIS, `CREATE EXTENSION`, and any change to the `polygon`
column or to the JSONB contract consumed by `packages/nextjs` and `packages/mobile`.

**S4 — Deliverable location.** User decision:

> "En el repo (docs/audit/)"

The audit report and the CI/CD proposal live under `docs/audit/`, versioned on the feature branch.

**S5 — Branch and review flow.** User instruction:

> "Trabajaremos en un branch que parta de la rama dev"

`feat/prisma-geo-index-audit`, cut from an up-to-date `dev`. Per `AGENTS.md`, the pull request
targets `dev`, never `main`, and stays scoped to this single task.

**S6 — Planning mode.** User instruction:

> "estaremos en modo de planificacion hasta que te lo indique"

Until the user says otherwise: no source edit, no migration, no report file beyond this document.
Planning output is discussion plus this document.

## Tasks

Each task is one reviewable commit on `feat/prisma-geo-index-audit`. Commit messages in English,
Conventional Commits.

- **T1 — Confirmed findings, verified and written.**
  Write `docs/audit/prisma-auditoria.md` covering, with evidence for each claim:
  (1) reproducibility from an empty database — `prisma migrate deploy` against a scratch database
  followed by `prisma migrate diff --from-migrations --to-schema-datamodel`, which must report no
  difference, otherwise the checked-in migrations do not describe the schema;
  (2) migration ordering — existing folders are dated in the future (`20261124130000_*`),
  and Prisma applies migrations by lexicographic folder order, so the next `migrate dev`
  timestamp sorts *before* them;
  (3) the generated Prisma client is versioned in git (`packages/backend/prisma/generated/*`
  appears in `git ls-files`) with a project-local `output` in a `prisma-client` generator;
  (4) `db:reset` / `db:seed` safety and idempotency; (5) datasource URL handling through
  `prisma.config.ts`. Severity and remediation cost per finding, no fixes here.
  Specs: S1, S4. Route: inline. Risk: none (documentation only).

- **T2 — B-tree index audit and the missing indexes as a migration.**
  Cross every `@@index` / `@@unique` in `packages/backend/prisma/schema.prisma` against the
  `where` / `orderBy` actually issued by the Prisma repositories, and produce a table:
  query → index that serves it → verdict (covered / missing / redundant). Known redundant
  shapes: a lone `@@index([tenantId])` next to `@@unique([tenantId, name])`, whose composite
  already covers the prefix. Ship one migration adding only the indexes with a demonstrated
  consumer, plus a test that applies the migrations to a scratch database and asserts each new
  index exists.
  Specs: S1, S4. Route: inline. Commit: one. Risk: item 1 (schema migration).

- **T3 — Geospatial index with its consumer query.** Separate commit, because it is high risk.
  Migration: `box` column for the polygon bbox, a `BEFORE INSERT OR UPDATE OF "polygon"` trigger
  computing it from the GeoJSON outer ring, and a GiST index. The column stays out of the Prisma
  model; the spatial read goes through `$queryRaw`. The migration is not shipped alone: it ships
  with a real consumer — a viewport-filtered lot query ("lots whose bbox overlaps this map
  viewport") — because an index without a caller is unverifiable. Evidence required: `EXPLAIN
  (ANALYZE, BUFFERS)` of that query before and after, showing the index scan. Tests: bbox is
  populated and refreshed on polygon update, bbox is cleared when the polygon is cleared, and the
  viewport query returns exactly the overlapping lots (boundary case: touching edges).
  `Lot.polygon` keeps its JSONB shape and its current consumers.
  Specs: S1, S3. Route: inline. Commit: one. Risk: item 1 (schema change over stored rows);
  item 3 is not triggered because the existing `polygon` contract is untouched.

- **T4 — CI/CD and staging proposal.** `docs/audit/ci-cd-propuesta.md`: what a pipeline would run
  per package with the current reality (backend Jest specs + 6 e2e + 1 integration, `nextjs` has 7
  `*.test.mjs` files but **no `test` script**, `mobile` 76 Dart tests, `web` 1), a PostgreSQL
  service container for the migration and e2e steps, and the ordering constraint that the Prisma
  client must be generated before any build. Plus an explicit staging decision matrix — VPS with
  Compose, PaaS, or Vercel + PaaS — scored on effort, cost, PostGIS availability and rollback, with
  the missing artifacts named (app Dockerfiles, env inventory, healthcheck). Ends with one
  recommended option and what the next task must do. No infrastructure is created.
  Specs: S1, S2, S4. Route: inline. Risk: none (documentation only).

## Log

**L1** — User, verbatim:

> "Conectate con el mcp de notion a esta tarea https://app.notion.com/p/Auditor-a-Prisma-ndices-Geoespaciales-CI-CD-Despliegue-Staging-3c15961aad4681eaa7bfce9105593430?v=4e3c495931864171855483e9d64d9476&source=copy_link
> Vamos a desarrollar y planear como llevarla a cabo de manera correcta pues no tenemos mas informacion que el titulo de la misma.
> Trabajaremos en un branch que parta de la rama dev y estaremos en modo de planificacion hasta que te lo indique"

**L2** — Notion read: page body is empty. Properties only: `Fase 5: Consolidación & Pruebas`,
`Sprint 5`, `Responsable: Renzo - Dev 3 (Arquitectura)`, `Estado: Sin empezar`.

**L3** — Scope decision: user selected "Auditoría + índices; CI/CD aparte" over the three other
options offered (full audit + CI/CD + live staging; audit + CI/CD with documented deploy; audit only).

**L4** — Deliverable location: user selected "En el repo (docs/audit/)".

**L5** — Staging platform: user answered "Todavía no lo sé", and asked that the plan compare the
options with cost, risk and effort. Resolved by making it a decision matrix inside T4 (S2 already
excludes building any infrastructure here).

**L6** — Geospatial strategy: user asked for each option to be explained and analysed, then selected
"B — box nativo + GIST, con consulta real". Ground truth behind that decision: `Lot.polygon` is
`JSONB` (`migrations/20261012153549_add_lot_polygon/migration.sql:2`), validated in the domain by
`LotPolygon` (GeoJSON Polygon, ≥3 distinct positions, closed ring, no self-intersection, lng/lat
ranges, derived area), consumed as JSON by `packages/nextjs` (`lib/lot-map.ts`) and by the weather
reader, and never filtered by a spatial predicate anywhere in the backend.

**L7** — Ground truth gathered by a read-only explorer: Prisma `^7.8.0`, `prisma-client` generator
with `output = "./generated"`, 41 models, 25 migrations, no `prisma:*` scripts (only `db:seed`,
`db:reset`), no PostGIS/`ST_*`/`geometry`/GiST anywhere, no CI workflow in the project (the two
workflow files found live inside a vendored skill), no app Dockerfile, no deploy docs, single
`docker-compose.yml` with `postgres:16-alpine` only.

**L8** — Slice boundary: this branch is cut from `dev` (`a79ffef`), which carries 79 commits that
`origin/main` does not have. A size report measured against `origin/main` therefore reads as tens
of thousands of lines; the authored slice of this feature is the commits above the branch point and
nothing else. Review scope is `git diff a79ffef...HEAD`. Recorded here because the size warning
appeared during T1.

**L9** — Correction to T1, after its first commit (`60435ec`). The report claimed 8 migrations were
dated in the future and that this broke application order. It was wrong: the `2026-10-08` date came
from Notion's `page_last_edited_at`, read as if it were the current date. The system clock and every
commit say 2026-12-02, so those folders are in the past. Rewritten as a verified negative: for all 25
migrations the folder order matches the order they entered the repository (`git log --diff-filter=A`),
so there is no ordering hazard. Kept in the Log because the report states the correction openly.

**L10** — Two T2 deviations from the plan, both deliberate. (a) The index coverage table lives in its
own document, `docs/audit/indices-btree.md`, instead of a section of the Prisma report: it is a
42-row table and burying it mid-document hurts review. (b) For `MachineActivity` and `Reception` the
new composite replaced the existing single-column index instead of being added next to it — the
composite covers the prefix, so keeping both would have been pure duplication. `Expense` needed a
genuinely new index because `(companyId, lotId, date)` does not serve `(companyId, date)`.

**L11** — T3 outcome. `Lot.polygon` untouched; a `box` column derived by a `BEFORE INSERT OR UPDATE OF
"polygon"` trigger, a GiST index, and `GET /lots?bbox=` on the existing route. Declared as
`Unsupported("box")?` so the drift check stays empty. Measured on 6004 seeded lots: 299 buffers /
0.999 ms without the index against 3 buffers / 0.131 ms with it. 152 lot tests green, integration
script green. Explicit limitation, recorded in `docs/audit/geoespacial.md`: the Next.js map still
requests every lot, so the win is available, not realized — adopting it is front work.

**L12** — Line-ending trap, worth the ink. The repo blobs are LF; the system gitconfig sets
`core.autocrlf=true`, so a checkout delivers CRLF and any file rewritten by tooling round-trips to
CRLF. Two consequences found the hard way: `git show <ref>:<path>` applies the smudge filter and
makes LF blobs *look* CRLF, so measure endings with `git cat-file blob` instead; and `git diff`
displayed 345 changed lines for a file whose real content diff was 24. Staging with
`-c core.autocrlf=false` preserved CRLF and made it worse; `-c core.autocrlf=input` fixed it. One
real casualty: commit `da8c840` (T2) carries a whole-file rewrite of `schema.prisma` (1187 lines each
way) because of this. The three index lines are correct, but a reviewer sees 2373 lines. Disclosed
rather than rewritten, since rewriting a pushed-branch commit is not this task's call.

**L9** — Rebased onto `dev` after #35 (tenant scoping) and #34 (outgoing payments) merged. Three
conflicts, all mechanical and all resolved in favour of keeping both sides' intent:

- `prisma/schema.prisma`: `--ours` (dev, now carrying the outgoing-payments models) and the three
  btree indexes plus the `polygonBBox Unsupported("box")?` field and its GiST index re-applied on top.
  Taking one side wholesale was never an option — the file's whole-file rewrite from `da8c840` is what
  made it conflict at all.
- `lot.service.ts`: the two changes met in the same two functions. `findAllForUser` and
  `readLotsForClientUser` now take `(userId, tenantId, bbox?)`, and the client lookup keeps the scoped
  `{ userId, tenantId }` form from #35 while the bbox reaches `executeByClient`.
- `prisma/generated/internal/class.ts`: resolved to dev's copy, then regenerated from the merged
  schema, which is the only correct way to resolve a generated file.

After the rebase: `prisma validate` ok, `tsc --noEmit` clean, all migrations (both branches') apply to
an empty database, and `migrate diff` reports no difference. The three Dec-2 migration folders still
sort after #34's Nov-24 one, so application order matches authoring order.
