import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/data/services/app_database.dart';

import '../../data/repositories/drift_test_helper.dart';

/// Covers what the version 4 schema declares: the two new tables, the new
/// nullable column on `inputs`, and the fact that foreign keys are enforced at
/// runtime.
///
/// NOT covered here: the `onUpgrade` step that moves an existing version 3
/// install to version 4. Reproducing a version 3 database faithfully needs
/// drift's schema-verification setup (`drift_dev schema` plus a `schema_dir`
/// and `SchemaVerifier`), which this project does not have configured, and a
/// hand-rolled rollback does not work: SQLite refuses `ALTER TABLE ... DROP
/// COLUMN` on a column that participates in a foreign key, which `category_id`
/// does. Rather than fake it, the gap is stated here. Setting that tooling up is
/// its own task.
void main() {
  late AppDatabase db;

  setUp(() => db = createTestDatabase());
  tearDown(() => db.close());

  Future<List<String>> tableNames() async {
    final rows = await db
        .customSelect(
          "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name",
        )
        .get();
    return rows.map((row) => row.data['name']! as String).toList();
  }

  test('version 4 declares the categories and the labour link', () async {
    expect(
      await tableNames(),
      containsAll(<String>['input_categories', 'labor_type_categories']),
    );

    final categoryColumns = await db
        .customSelect('PRAGMA table_info(input_categories)')
        .get();
    expect(
      categoryColumns.map((row) => row.data['name']),
      containsAll(<String>['id', 'name', 'active', 'version', 'deleted']),
    );

    final joinColumns = await db
        .customSelect('PRAGMA table_info(labor_type_categories)')
        .get();
    expect(
      joinColumns.map((row) => row.data['name']),
      containsAll(<String>['labor_type_id', 'category_id']),
    );
  });

  test('version 5 declares task-linked machine usage without touching history', () async {
    expect(await tableNames(), contains('machine_usages'));

    final columns = await db.customSelect('PRAGMA table_info(machine_usages)').get();
    final names = columns.map((row) => row.data['name']).toList();
    expect(
      names,
      containsAll(<String>[
        'id',
        'machine_id',
        'task_id',
        'operator_id',
        'usage_hours',
        'hectares',
        'work_date',
        'observations',
      ]),
    );

    final hours = columns.firstWhere((row) => row.data['name'] == 'usage_hours');
    final hectares = columns.firstWhere((row) => row.data['name'] == 'hectares');
    expect(hours.data['notnull'], 0);
    expect(hectares.data['notnull'], 0);

    // Historical standalone activities stay declared and readable.
    expect(await tableNames(), contains('machine_activities'));
  });

  test('version 7 declares a nullable operator on receptions and activities',
      () async {
    expect(db.schemaVersion, 7);

    for (final table in ['receptions', 'machine_activities']) {
      final columns =
          await db.customSelect('PRAGMA table_info($table)').get();
      final operator = columns.where(
        (row) => row.data['name'] == 'operator_id',
      );
      expect(operator, hasLength(1), reason: table);
      expect(operator.single.data['notnull'], 0, reason: table);
    }
  });

  test(
      'upgrade 6 -> 7 adds the operator columns and backfills them with the '
      'session user', () async {
    // A version 6 table has no operator column. `operator_id` has no foreign
    // key nor index, so SQLite can drop it to rebuild the version 6 shape.
    await db.customStatement('ALTER TABLE receptions DROP COLUMN operator_id');
    await db.customStatement(
      'ALTER TABLE machine_activities DROP COLUMN operator_id',
    );
    await db.customStatement(
      "INSERT INTO sessions (id, user_id, email, full_name, role, token, "
      "last_accessed_at) VALUES ('s-1', 'user-1', 'e@e.com', 'U', "
      "'OPERARIO', 'tok', 0)",
    );
    await db.customStatement(
      "INSERT INTO clients (id, name, active, created_at, updated_at) "
      "VALUES ('client-1', 'Cliente', 1, 0, 0)",
    );
    await db.customStatement(
      "INSERT INTO receptions (id, client_id, date, status, created_at, "
      "updated_at) VALUES ('rec-1', 'client-1', 0, 'PENDING_VALIDATION', 0, 0)",
    );
    await db.customStatement(
      "INSERT INTO companies (id, name, cuit, active, created_at, updated_at) "
      "VALUES ('company-1', 'Eliggi', '30-1-1', 1, 0, 0)",
    );
    await db.customStatement(
      "INSERT INTO machines (id, company_id, name, status, created_at, "
      "updated_at) VALUES ('machine-1', 'company-1', 'Tractor', 'ACTIVE', 0, 0)",
    );
    await db.customStatement(
      "INSERT INTO machine_activities (id, machine_id, type, date, created_at, "
      "updated_at) VALUES ('act-1', 'machine-1', 'FUEL', 0, 0, 0)",
    );

    await db.migration.onUpgrade(Migrator(db), 6, 7);

    final reception = await db
        .customSelect("SELECT operator_id FROM receptions WHERE id = 'rec-1'")
        .getSingle();
    final activity = await db
        .customSelect(
          "SELECT operator_id FROM machine_activities WHERE id = 'act-1'",
        )
        .getSingle();
    expect(reception.data['operator_id'], 'user-1');
    expect(activity.data['operator_id'], 'user-1');
  });

  test('upgrade 6 -> 7 without a session leaves the operator null', () async {
    await db.customStatement('ALTER TABLE receptions DROP COLUMN operator_id');
    await db.customStatement(
      'ALTER TABLE machine_activities DROP COLUMN operator_id',
    );
    await db.customStatement(
      "INSERT INTO clients (id, name, active, created_at, updated_at) "
      "VALUES ('client-1', 'Cliente', 1, 0, 0)",
    );
    await db.customStatement(
      "INSERT INTO receptions (id, client_id, date, status, created_at, "
      "updated_at) VALUES ('rec-1', 'client-1', 0, 'PENDING_VALIDATION', 0, 0)",
    );

    await db.migration.onUpgrade(Migrator(db), 6, 7);

    final reception = await db
        .customSelect("SELECT operator_id FROM receptions WHERE id = 'rec-1'")
        .getSingle();
    expect(reception.data['operator_id'], isNull);
  });

  test('a machine usage cannot reference an unknown task', () async {
    await expectLater(
      db.customStatement(
        "INSERT INTO machine_usages (id, machine_id, task_id, operator_id, work_date, created_at, updated_at) "
        "VALUES ('u-1', 'machine-x', 'task-x', 'op-1', 0, 0, 0)",
      ),
      throwsA(anything),
    );
  });

  test('an input category link is nullable, because cached rows predate it', () async {
    final columns = await db.customSelect('PRAGMA table_info(inputs)').get();
    final categoryId = columns.firstWhere(
      (row) => row.data['name'] == 'category_id',
    );

    expect(categoryId.data['notnull'], 0);
    expect(categoryId.data['dflt_value'], isNull);
  });

  test('an input cannot reference a category that does not exist', () async {
    await db.customStatement(
      "INSERT INTO inputs (id, name, unit, active, created_at, updated_at) "
      "VALUES ('in-1', 'Glifosato', 'L', 1, 0, 0)",
    );

    await expectLater(
      db.customStatement(
        "UPDATE inputs SET category_id = 'does-not-exist' WHERE id = 'in-1'",
      ),
      throwsA(anything),
    );
  });

  test('an input may keep a null category, which is the pre-upgrade state', () async {
    await db.customStatement(
      "INSERT INTO inputs (id, name, unit, active, created_at, updated_at) "
      "VALUES ('in-1', 'Glifosato', 'L', 1, 0, 0)",
    );

    final row = await db
        .customSelect("SELECT category_id FROM inputs WHERE id = 'in-1'")
        .getSingle();

    expect(row.data['category_id'], isNull);
  });
}
