// Operational check: a Client's user must belong to the Client's tenant.
//
// The application enforces this on every read and on every write it performs, and that is tested.
// What code cannot cover is a writer that never passes through the application: a seed, a data fix,
// a migration, a manual UPDATE, future tooling. This check exists for those. It is the replacement
// for a database-level guard, which was implemented, measured, and removed — see
// `odd/tasks/tenant-client-scope.md`, L8.
//
// Run against any environment: `node test/tenant-consistency.check.cjs` with DATABASE_URL set.
// Exit code 0 means no cross-tenant link exists; 1 means at least one does, and the pairs are listed.
const { createRequire } = require('node:module');
const path = require('node:path');
const { Client } = createRequire(require.resolve('@prisma/adapter-pg'))('pg');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is required');

  const db = new Client({ connectionString: url });
  await db.connect();
  try {
    const { rows } = await db.query(`
      SELECT c."id" AS client_id, c."tenantId" AS client_tenant, u."id" AS user_id, u."tenantId" AS user_tenant
      FROM "Client" c
      JOIN "User" u ON u.id = c."userId"
      WHERE c."tenantId" <> u."tenantId"
      ORDER BY c."id"
    `);

    if (rows.length === 0) {
      console.log('tenant-consistency: no client is linked to a user of another tenant');
      return;
    }

    console.error(`tenant-consistency: ${rows.length} client(s) linked across tenants`);
    for (const row of rows) {
      console.error(
        `  client ${row.client_id} (tenant ${row.client_tenant}) -> user ${row.user_id} (tenant ${row.user_tenant})`,
      );
    }
    process.exitCode = 1;
  } finally {
    await db.end().catch(() => {});
  }
}

main().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
