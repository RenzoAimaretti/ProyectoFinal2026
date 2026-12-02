# ODD — tenant-client-scope

> Organic Driven Development feature document.
> Engram mirror: `odd/tenant-client-scope/tasks`
> Branch: `fix/tenant-client-scope`, cut from `dev` = `a79ffef`.
> Origin: finding F6 of `docs/audit/prisma-auditoria.md`, written during the Sprint 5 Prisma audit
> (PR #32). That branch is not merged into `dev`, so this branch does not contain it; the only
> shared file is `lot.service.ts` and the overlap is one line.

## Specs

**S1 — The rule.** A `PRODUCTOR` may only ever read data belonging to the client linked to their own
user **and to their own tenant**. If the link crosses tenants, the read returns nothing — it must not
fall back to the other tenant's data, and it must not throw something that reveals its existence.

The gap, as verified: `PrismaClientRepository.findClientIdByUserId` filters
`where: { userId }` alone (`packages/backend/src/entities/client/adapters/outbound/prisma-client.repository.ts:57-64`),
while every caller has the caller's `tenantId` in hand and drops it. Five callers:

| Módulo | Línea | `tenantId` disponible como |
|---|---|---|
| `farm` | `farm.service.ts:51` | parámetro `tenantId` |
| `lot` | `lot.service.ts:72` | parámetro `tenantId` |
| `photo` | `photo.controller.ts:118` | `user.tenantId` |
| `reception` | `reception.controller.ts:193` | `user.tenantId` |
| `stock` | `stock.controller.ts:98` | `req.user.tenantId` |

**S2 — Both layers, in this order.** User decision at planning time:

> "App + trigger en la base"

So: (1) the code filter, which is the path that exists; and (2) a database guard that rejects a
`Client` whose `userId` points at a `User` of a different tenant, so that any writer outside
`createWithAccess` — seed, script, manual `UPDATE`, future tooling — cannot recreate the condition.
Application filters alone can be bypassed by anything that writes SQL, and that is the whole point of
the second layer.

**S3 — No data migration.** No existing row is rewritten. The code change is additive; the database
guard is a new object. Before implementing, run the consistency query against real data and record the
answer:

```sql
SELECT count(*) FROM "Client" c
JOIN "User" u ON u.id = c."userId"
WHERE c."tenantId" <> u."tenantId";
```

Zero means a preventive fix. Anything else is an incident first, and stops this branch.

**S4 — Branch and review flow.** Branch from `dev`, PR against `dev`, never `main`, per `AGENTS.md`.

**S5 — Existing behaviour for consistent data must not change.** A `PRODUCTOR` whose link is correct
sees exactly what they saw before: same rows, same order, same error messages when unlinked
(`404 'El usuario autenticado no está vinculado a un cliente'`).

## Tasks

- **T1 — Filter the lookup by tenant, everywhere.** Change `ClientUserReaderPort.findClientIdByUserId`
  to take a scope object (`{ userId, tenantId }`) and filter by both in the adapter; thread the
  caller's tenant through the five callers above. Tests: one unit case per caller proving the scope
  object it passes, the adapter's `where` clause, and one integration test proving a lookup with a
  mismatched tenant returns nothing. Specs: S1, S5.
- **T2 — Structural guard in the database.** A migration adding **two** `BEFORE` triggers, wrapped in an
explicit transaction (Prisma does not wrap migrations on PostgreSQL):
  - on `"Client"`, for `INSERT OR UPDATE OF "userId", "tenantId"`, raising when the linked `User`
    belongs to another tenant;
  - on `"User"`, for `UPDATE OF "tenantId"`, raising when a `Client` is linked to that user and sits in
    another tenant.

  The second one is not symmetry for its own sake: the invariant is a relation between two rows, so a
guard on one side only leaves the other side free. Measured during design — see L5. Test: each guard
rejects its case, the consistent insert and update still work, a `Client` update that does not touch
the link does not fire, and a user without a linked client may still change tenant. Specs: S2.
- **T3 — Consistency check on real data.** Run the S3 query, record the result in the Log here and, if
  non-zero, stop and report before shipping anything. Specs: S3.

- **T4 — Scope the remaining client lookups.** Independent verification found four more places that resolve a
client from a `userId` alone: `PrismaClientRepository.findByUserId` (`:47`),
`findProfileByUserId` (`:192`) and `updateProfileForUserId` (`:235`), reached from the `/me` endpoints
at `client.controller.ts:78,88`. `updateProfileForUserId` **writes**, so this is a write path, not only
a read. Apply the same scope object and thread the caller's tenant through the use cases. Specs: S1, S5.

- **T5 — Serialize the guard.** The two triggers do not hold under concurrency. Verified: with
`Client` and `User` updated in two concurrent transactions under `READ COMMITTED`, both statements
report `UPDATE 1` and the cross-tenant row survives, because each trigger reads the other table's
state as of its own snapshot. Fix: both triggers take `pg_advisory_xact_lock(hashtext(...))` on the
same key before checking, which serializes exactly the writes that can break the invariant. Verified
by experiment: with the lock the second transaction blocks, then raises, and the row never exists.
Test: the interleaving, in the integration script, with two connections. Specs: S2.

## Log

**L1** — User, verbatim:

> "Listo subi la PR y trabajemos sobre la PR de tenants"

**L2** — User, on the shape of the fix: selected "App + trigger en la base" over "Solo app-level" and
"App ahora, trigger como deuda aparte".

**L3** — F6 severity was corrected down before this branch existed: `Client.userId` is `@unique` and
`createWithAccess` creates client and user with the same `tenantId` in one transaction, and it is the
only write that sets that column. So no application path produces the cross-tenant condition today;
the finding is defence in depth, not a live hole. Recorded in `docs/audit/prisma-auditoria.md` at
commit `88d5736` of the audit branch.

**L4** — T3 result, run against the development database (`proyecto-final-postgres-dev`, database
`proyectofinal`): `SELECT count(*) FROM "Client" c JOIN "User" u ON u.id = c."userId" WHERE
c."tenantId" <> u."tenantId"` → **0**. Context: 3 clients, 3 users, 1 client with a user link,
1 tenant. So the zero is real but nearly vacuous: with a single tenant the condition cannot be
expressed at all. It rules out an incident in this dataset and proves nothing about a multi-tenant
one. The query must be re-run per environment (staging, production) before that claim is made
anywhere else. Proceeding: preventive fix.

**L5** — T2 design prototyped on a disposable database before writing any migration, and the
prototype changed the design. A guard only on `"Client"` blocks a `Client` pointing at another
tenant's user, but leaves the other direction free: `UPDATE "User" SET "tenantId" = ...` on a user
that a `Client` links leaves exactly one inconsistent row, measured (`count = 1`), with no error.
The invariant relates two rows, so it needs both sides. With the second trigger on `"User"` the same
update is rejected, and a user **without** a linked client can still change tenant, which is correct.
Cases verified: consistent link accepted; cross-tenant link rejected on insert and update; changing
the client's own `tenantId` rejected; an update that does not touch the link does not fire;
unlinking accepted; the symmetric case rejected only once the second trigger exists.

**L6** — Independent verification reported two defects, both reproduced by the parent before acting.

1. **The guard does not hold under concurrency.** Two ordinary writers under `READ COMMITTED` leave a
   cross-tenant row with both triggers installed: A links a client to a user and stays open, B moves
   that user to another tenant while A is uncommitted. Each trigger reads the other table as of its own
   snapshot, so neither sees a violation. Reproduced: both statements return `UPDATE 1` and the join
   returns `ce|ta|tb`. Fixed with `pg_advisory_xact_lock(hashtext('client_user_same_tenant'))` taken by
   both triggers before checking, so the two writes serialize on one key: no lock ordering, therefore no
   deadlock. Re-ran the same interleaving: the second transaction blocks, then raises, final count 0.
   Cost: writes to `Client.userId`/`tenantId` and `User.tenantId` serialize globally. Those are
   onboarding and admin operations, not the hot path.
2. **Four more unscoped lookups**, so the earlier claim of "five callers, all covered" was wrong:
   `findByUserId`, `findProfileByUserId` and `updateProfileForUserId` in the same repository, reached
   from `GET /me` and `PUT /me`. The third one writes. Tracked as T4.

**L7** — Third defect from independent verification, reproduced before acting: **the guard deadlocked
legitimate writes.** Transaction A updated a non-link column of `Client` (holding that row lock) and
then queued for the advisory lock; transaction B held the advisory lock via `User` and then queued for
A's row. PostgreSQL answered `ERROR: deadlock detected`, naming both. Reproduced verbatim, with the
`DETAIL` pointing at the advisory lock.

The cause is placement, not the lock: acquiring a coarse lock *after* row locks is the classic
ordering mistake. Moving the advisory lock into a `BEFORE ... FOR EACH STATEMENT` trigger on each
table means it is taken before any row lock on either table, so the interleaving cannot form. Verified
with the same scenario: both transactions commit, no error, and the concurrency bypass is still
rejected. Kept the row-level checks where they were; only the lock moved.

Cost, stated plainly: writes to `Client` and `User` serialize among themselves — onboarding, admin and
profile writes plus login bookkeeping. Reads are unaffected, since an advisory lock excludes only
other takers of the same key. The alternative, dropping the database guard and leaving tenant scoping
to the code, was tested as an option and rejected: the failure it prevents is silent and cross-tenant,
while the cost it removes is a few milliseconds of write serialization on two administrative tables.

The structural alternative — a composite foreign key `(userId, tenantId) → User(id, tenantId)` — was
investigated and is blocked by the ORM: `tenantId` already belongs to the `tenant` relation, Prisma
does not let one scalar serve two relations, and a foreign key outside the schema would show up as
drift. Recorded so nobody spends an afternoon rediscovering it.
