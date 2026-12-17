import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/data/services/app_database.dart';

import '../../data/repositories/drift_test_helper.dart';

/// Covers what the schema declares: the categories and their labour link,
/// task-linked machine usage, the operator on receptions and activities, and
/// the fact that foreign keys are enforced at runtime.
///
/// Upgrades are covered in `app_database_upgrade_test.dart`.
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

  test('the schema keeps a nullable operator on receptions and activities '
      '(added in version 7)',
      () async {
    expect(db.schemaVersion, 8);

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
