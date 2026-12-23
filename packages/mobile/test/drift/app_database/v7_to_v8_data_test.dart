import 'package:drift/drift.dart';
import 'package:drift_dev/api/migrations_native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/data/services/app_database.dart';

import 'generated/schema.dart';

/// Runs one statement on the raw database a schema snapshot builds.
typedef _Select = Iterable<Map<String, Object?>> Function(String sql);

List<String> _tables(_Select select) => select(
      "SELECT name FROM sqlite_master WHERE type = 'table' "
      "AND name NOT LIKE 'sqlite_%' ORDER BY name",
    ).map((row) => row['name']! as String).toList();

/// One row per table. Every TEXT column is 'x', so each text foreign key
/// points at the parent row whose id is 'x'.
void _seedEveryTable(_Select select, void Function(String) execute) {
  for (final table in _tables(select)) {
    final columns = select('PRAGMA table_info("$table")').toList();
    final names = columns.map((c) => '"${c['name']}"').join(', ');
    final values = columns.map((c) {
      final type = (c['type']! as String).toUpperCase();
      if (type.contains('TEXT')) return "'x'";
      if (type.contains('REAL')) return '1.5';
      if (type.contains('BLOB')) return "x'00'";
      return '1';
    }).join(', ');
    execute('INSERT INTO "$table" ($names) VALUES ($values)');
  }
}

Map<String, List<Map<String, Object?>>> _dump(_Select select) => {
      for (final table in _tables(select))
        table: select('SELECT * FROM "$table" ORDER BY rowid')
            .map(Map<String, Object?>.of)
            .toList(),
    };

Future<Object?> _pragma(AppDatabase db, String name) async =>
    (await db.customSelect('PRAGMA $name').getSingle()).data[name];

/// H77: version 8 drops the never-written `stocks` table. These tests start
/// from the saved version 7 snapshot, with a row in every table and foreign
/// keys on, as a real install would be.
void main() {
  driftRuntimeOptions.dontWarnAboutMultipleDatabases = true;
  final verifier = SchemaVerifier(GeneratedHelper());

  test('no version 7 table references stocks as a parent', () async {
    final schema = await verifier.schemaAt(7);
    final raw = schema.rawDatabase;
    _Select select = raw.select;

    for (final table in _tables(select)) {
      final foreignKeys = select('PRAGMA foreign_key_list("$table")');
      expect(
        foreignKeys.where((fk) => fk['table'] == 'stocks'),
        isEmpty,
        reason: table,
      );
    }
  });

  test('a version 7 database with a row in every table keeps every non-stocks '
      'row on upgrade to the current version', () async {
    final schema = await verifier.schemaAt(7);
    final raw = schema.rawDatabase;
    _Select select = raw.select;
    _seedEveryTable(select, raw.execute);
    raw.execute('PRAGMA foreign_keys = ON');
    expect(select('PRAGMA foreign_key_check'), isEmpty);
    expect(select('SELECT COUNT(*) AS c FROM stocks').single['c'], 1);
    final before = _dump(select)..remove('stocks');

    final db = AppDatabase.forTesting(schema.newConnection());
    addTearDown(db.close);

    expect(await _pragma(db, 'user_version'), 9);
    expect(await _pragma(db, 'foreign_keys'), 1);
    expect(
      select("SELECT name FROM sqlite_master WHERE name LIKE '%stock%'"),
      isEmpty,
    );
    // Version 9 only adds the empty table of the service counters.
    expect(_dump(select), {...before, 'machine_service_counters': isEmpty});
    expect(select('PRAGMA foreign_key_check'), isEmpty);
    await db.validateDatabaseSchema();
  });

  test('a version 7 database without a stocks table still upgrades', () async {
    final schema = await verifier.schemaAt(7);
    schema.rawDatabase.execute('DROP TABLE stocks');

    final db = AppDatabase.forTesting(schema.newConnection());
    addTearDown(db.close);

    expect(await _pragma(db, 'user_version'), 9);
    await db.validateDatabaseSchema();
  });

  test('a version 8 database keeps every row on upgrade to version 9', () async {
    final schema = await verifier.schemaAt(8);
    final raw = schema.rawDatabase;
    _Select select = raw.select;
    _seedEveryTable(select, raw.execute);
    raw.execute('PRAGMA foreign_keys = ON');
    final before = _dump(select);

    final db = AppDatabase.forTesting(schema.newConnection());
    addTearDown(db.close);

    expect(await _pragma(db, 'user_version'), 9);
    expect(_dump(select), {...before, 'machine_service_counters': isEmpty});
    await db.validateDatabaseSchema();
  });

  for (var from = 1; from < 7; from++) {
    test('a version 7 shaped database stamped version $from, with rows and '
        'foreign keys on, is rebuilt as the current version', () async {
      final schema = await verifier.schemaAt(7);
      final raw = schema.rawDatabase;
      _Select select = raw.select;
      _seedEveryTable(select, raw.execute);
      raw.execute('PRAGMA foreign_keys = ON');
      raw.execute('PRAGMA user_version = $from');

      final db = AppDatabase.forTesting(schema.newConnection());
      addTearDown(db.close);

      expect(await _pragma(db, 'user_version'), 9);
      expect(await _pragma(db, 'foreign_keys'), 1);
      expect(
        select("SELECT name FROM sqlite_master WHERE name LIKE '%stock%'"),
        isEmpty,
      );
      await db.validateDatabaseSchema();
    });
  }
}
