// Run from packages/backend with DATABASE_URL pointing to a disposable PostgreSQL server.
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { createRequire } = require('node:module');
const path = require('node:path');
const { Client } = createRequire(require.resolve('@prisma/adapter-pg'))('pg');

const viewport = `SELECT "id" FROM "Lot"
  WHERE "polygonBBox" && box(point(0::float8, 0::float8), point(1::float8, 1::float8))`;
const polygon = (x, y, size = 1) => JSON.stringify({
  type: 'Polygon',
  coordinates: [[[x, y], [x + size, y], [x + size, y + size], [x, y + size], [x, y]]],
});

async function main() {
  const source = process.env.DATABASE_URL;
  if (!source) throw new Error('DATABASE_URL is required');
  const name = `sprint5_bbox_${randomBytes(6).toString('hex')}`;
  const scratch = new URL(source);
  scratch.pathname = `/${name}`;
  const admin = new Client({ connectionString: source });
  let created = false;
  let db;
  await admin.connect();
  try {
    await admin.query(`CREATE DATABASE "${name}"`);
    created = true;
    const prismaCli = path.join(path.dirname(require.resolve('prisma/package.json')), 'build', 'index.js');
    const migrate = spawnSync(process.execPath, [prismaCli, 'migrate', 'deploy'], {
      cwd: path.join(__dirname, '..'),
      env: { ...process.env, DATABASE_URL: scratch.toString() },
      encoding: 'utf8', timeout: 180000,
    });
    if (migrate.status !== 0) throw new Error(`Scratch migration failed (${migrate.status}): ${migrate.stderr || migrate.stdout}`);

    db = new Client({ connectionString: scratch.toString() });
    await db.connect();
    const { rows: indexes } = await db.query(`SELECT indexname, indexdef FROM pg_indexes WHERE tablename = 'Lot' AND indexname = 'Lot_polygonBBox_idx'`);
    assert.match(indexes[0]?.indexdef || '', /USING gist \("polygonBBox"\)/i);

    await db.query(`INSERT INTO "Tenant" ("id", "name", "updatedAt") VALUES ('tenant-1', 'Test', now())`);
    await db.query(`INSERT INTO "Client" ("id", "tenantId", "name", "updatedAt") VALUES ('client-1', 'tenant-1', 'Test', now())`);
    await db.query(`INSERT INTO "Farm" ("id", "clientId", "name", "surface", "updatedAt") VALUES ('farm-1', 'client-1', 'Test', 1, now())`);
    const insert = async (id, shape) => db.query(
      `INSERT INTO "Lot" ("id", "farmId", "name", "area", "polygon", "updatedAt") VALUES ($1, 'farm-1', $1, 1, $2::jsonb, now())`,
      [id, shape],
    );
    await insert('inside', polygon(0.2, 0.2, 0.2));
    await insert('touch', polygon(1, 0.2, 0.2));
    await insert('outside', polygon(2, 2, 0.2));
    await insert('mutable', polygon(3, 3));
    const bounds = async () => (await db.query(`SELECT "polygonBBox"::text AS bbox FROM "Lot" WHERE "id" = 'mutable'`)).rows[0].bbox;
    assert.equal(await bounds(), '(4,4),(3,3)', 'trigger fills bounds on insert');
    await db.query(`UPDATE "Lot" SET "polygon" = $1::jsonb WHERE "id" = 'mutable'`, [polygon(5, 5)]);
    assert.equal(await bounds(), '(6,6),(5,5)', 'trigger refreshes bounds on polygon update');
    await db.query(`UPDATE "Lot" SET "polygon" = NULL WHERE "id" = 'mutable'`);
    assert.equal(await bounds(), null, 'trigger clears bounds on NULL polygon');
    const result = await db.query(`${viewport} ORDER BY "id"`);
    assert.deepEqual(result.rows.map((row) => row.id), ['inside', 'touch']);

    await db.query('SET enable_seqscan = off');
    const capable = (await db.query(`EXPLAIN ${viewport}`)).rows.map((row) => row['QUERY PLAN']).join('\n');
    assert.match(capable, /Lot_polygonBBox_idx/, `GiST index is not usable:\n${capable}`);

    // Several thousand disjoint rows make the cost comparison meaningful, not merely a capability test.
    await db.query(`INSERT INTO "Lot" ("id", "farmId", "name", "area", "polygon", "updatedAt")
      SELECT 'bulk-' || n, 'farm-1', 'bulk-' || n, 1,
        jsonb_build_object('type', 'Polygon', 'coordinates', jsonb_build_array(jsonb_build_array(
          jsonb_build_array(x, y), jsonb_build_array(x + 0.01, y),
          jsonb_build_array(x + 0.01, y + 0.01), jsonb_build_array(x, y + 0.01),
          jsonb_build_array(x, y)))), now()
      FROM (SELECT n, -100 + (n % 100) * 0.1 AS x, -50 + (n / 100) * 0.1 AS y
            FROM generate_series(1, 6000) AS n) AS coords`);
    await db.query('ANALYZE "Lot"');
    await db.query('SET enable_seqscan = on');
    await db.query('SET enable_indexscan = off');
    await db.query('SET enable_bitmapscan = off');
    const withoutIndex = (await db.query(`EXPLAIN (ANALYZE, BUFFERS) ${viewport}`)).rows.map((row) => row['QUERY PLAN']).join('\n');
    await db.query('SET enable_indexscan = on');
    await db.query('SET enable_bitmapscan = on');
    const withIndex = (await db.query(`EXPLAIN (ANALYZE, BUFFERS) ${viewport}`)).rows.map((row) => row['QUERY PLAN']).join('\n');
    assert.match(withIndex, /Lot_polygonBBox_idx/, `GiST index not selected:\n${withIndex}`);
    // Without this the comparison proves nothing: both plans would come from the same path.
    assert.doesNotMatch(withoutIndex, /Lot_polygonBBox_idx/, `Index used even with scans disabled:\n${withoutIndex}`);
    const sharedBuffers = (plan) => Number(/Buffers: shared hit=(\d+)/.exec(plan)?.[1]);
    assert.ok(
      sharedBuffers(withIndex) < sharedBuffers(withoutIndex),
      `The index did not reduce shared buffers: ${sharedBuffers(withoutIndex)} -> ${sharedBuffers(withIndex)}`,
    );
    console.log(`WITHOUT INDEX:\n${withoutIndex}\nWITH INDEX:\n${withIndex}`);
    console.log('lot-bbox.integration: trigger, viewport, GiST capability and seeded plans passed');
  } finally {
    if (db) await db.end().catch(() => {});
    if (created) await admin.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`).catch(() => {});
    await admin.end().catch(() => {});
  }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
