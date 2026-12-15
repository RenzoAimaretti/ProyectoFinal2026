# Feature: Personal sin productores + buscador de campos

Two related back-office usability fixes requested from the running app.

## Objective

- The `Personal` module lists only firm staff; client accounts (role `PRODUCTOR`)
  belong to `Clientes` and must not appear there.
- The `Campos de clientes` (`mi-campo` for staff) establishment selector gains a
  search box (magnifier) that filters by farm name or client name, replacing the
  plain dropdown as the only way to switch farms.

## Problem

- `GET /users` returns every tenant user, including `PRODUCTOR` accounts created
  from client onboarding. `Personal` renders them, inflating the staff count and
  duplicating what `Clientes` already owns.
- The staff view of `mi-campo` switches establishments with a native `<select>`
  listing only farm names. With many farms the dropdown is hard to scan and it
  cannot be searched by client name.

## Scope

In scope:

- `packages/nextjs/src/app/dashboard/personal/page.tsx`: exclude `PRODUCTOR`
  users and the `PRODUCTOR` role from the create form.
- `packages/backend/src/entities/farm/application/farm.types.ts` and
  `packages/backend/src/entities/farm/adapters/outbound/prisma-farm.repository.ts`:
  include the client name in the tenant-wide farm list.
- `packages/nextjs/src/api/client.ts`: extend `FarmDTO` with `clientId` and
  `clientName`.
- `packages/nextjs/src/components/ui/searchable-select.tsx`: shared searchable
  select (magnifier, label + hint, closes on select/outside/Escape).
- `packages/nextjs/src/app/dashboard/mi-campo/page.tsx`: uses the shared picker
  for the staff establishment selector.
- `packages/nextjs/src/app/dashboard/produccion/page.tsx`: "Nueva tarea" modal
  uses the shared picker for the `Campo` field.

Out of scope:

- Changing `GET /users` contract or other consumers (production, recetas,
  dashboard already filter by role locally).
- Client onboarding, Prisma schema, migrations.
- Mobile/Flutter.

## Tasks

- [x] T1 [web] `Personal`: filter out `PRODUCTOR` users on load and from the
      create-role options; keep counts and tabs consistent.
- [x] T2 [backend] `FarmRecord.clientName` + Prisma repository includes
      `client.name` on `findAllByTenantId`.
- [x] T3 [web] `FarmDTO` gains `clientId`/`clientName`.
- [x] T4 [web] `Campos de clientes`: searchable farm picker with magnifier,
      filtering by farm or client name; closes on select/outside/Escape.
- [x] T5 [web] Extract `SearchableSelect`, reuse it in `mi-campo` and in the
      `Nueva tarea` modal's `Campo` field (producción).

## Progress / verification evidence

- Backend build (`nest build`) passes; `jest farm` passes (3 suites, 26 tests).
- Next.js `tsc --noEmit` passes; eslint on the changed files reports no errors
  (only a pre-existing warning in `api/client.ts` line 99).
- `Nueva tarea` (producción) `Campo` now opens the same magnifier picker with
  farm + client labels; `/dashboard/produccion` and `/dashboard/mi-campo` serve
  200 with no dev-server compile errors.
- `SearchableSelect` renders as a search input (magnifier + "Buscar campo o
  cliente…" placeholder) instead of a select-looking trigger. The popover uses
  `z-[1000]` so it sits above the Leaflet map panes (which use z-index 400-800)
  instead of disappearing underneath the SIG map.
- Runtime: `GET /farms` now returns `clientName` (e.g. `Agro-Sur` ->
  `Agro del Sur S.A.`). `GET /users` still returns 14 rows; the Personal filter
  leaves 3 staff (ADMIN, OPERARIO, INGENIERO), so 11 PRODUCTOR accounts are
  hidden.
- `/dashboard/personal` and `/dashboard/mi-campo` compile and serve 200 with no
  dev-server errors.
- Global `pnpm run lint` in `nextjs` now exits 0 (2 pre-existing
  `no-location-assign-relative-destination` warnings only). The previous
  `react-hooks/refs` errors were fixed by replacing the render-time ref in
  `components/ui/pagination.tsx` with a `getText` memo dependency.

## Acceptance criteria

- `Personal` never renders a `Productor` row, and its `Usuarios` counter matches
  the visible staff.
- `Campos de clientes` exposes a search input with a search icon. Typing a farm
  name or a client name narrows the establishment list; selecting a result
  switches the active farm and clears the search.

## Checks

- `pnpm --filter backend build` (or `nest build`) for the backend change.
- `pnpm --filter nextjs lint` plus a manual load of `/dashboard/personal` and
  `/dashboard/mi-campo` against the running dev servers.
