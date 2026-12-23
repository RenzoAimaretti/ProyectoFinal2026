import 'package:drift/drift.dart';
import 'package:drift_flutter/drift_flutter.dart';
import 'package:uuid/uuid.dart';

import 'daos/clients_dao.dart';
import 'daos/companies_dao.dart';
import 'daos/daily_reports_dao.dart';
import 'daos/farms_dao.dart';
import 'daos/inputs_dao.dart';
import 'daos/input_categories_dao.dart';
import 'daos/labor_type_categories_dao.dart';
import 'daos/labor_types_dao.dart';
import 'daos/lots_dao.dart';
import 'daos/machine_activities_dao.dart';
import 'daos/machine_usages_dao.dart';
import 'daos/machines_dao.dart';
import 'daos/photos_dao.dart';
import 'daos/receptions_dao.dart';
import 'daos/recipes_dao.dart';
import 'daos/sync_queue_dao.dart';
import 'daos/tasks_dao.dart';
import 'daos/weather_cache_dao.dart';

import 'tables/catalog_tables.dart';
import 'tables/infra_tables.dart';
import 'tables/machine_tables.dart';
import 'tables/production_tables.dart';
import 'tables/session_tables.dart';
import 'tables/stock_tables.dart';
import 'tables/task_tables.dart';

part 'app_database.g.dart';

@DriftDatabase(
  tables: [
    Companies,
    Clients,
    Farms,
    Lots,
    LaborTypes,
    InputCategories,
    LaborTypeCategories,
    Inputs,
    Machines,
    Sessions,
    Recipes,
    RecipeItems,
    DailyReports,
    DailyReportItems,
    Receptions,
    ReceptionItems,
    MachineActivities,
    MachineUsages,
    Photos,
    SyncQueue,
    Tasks,
    TaskOperators,
    WeatherCache,
    MachineServiceCounters,
  ],
  daos: [
    CompaniesDao,
    ClientsDao,
    FarmsDao,
    LotsDao,
    LaborTypesDao,
    InputCategoriesDao,
    LaborTypeCategoriesDao,
    InputsDao,
    MachinesDao,
    RecipesDao,
    DailyReportsDao,
    ReceptionsDao,
    MachineActivitiesDao,
    MachineUsagesDao,
    PhotosDao,
    SyncQueueDao,
    TasksDao,
    WeatherCacheDao,
  ],
)
class AppDatabase extends _$AppDatabase {
  AppDatabase() : super(_openConnection());

  /// Constructor para tests con `NativeDatabase.memory()` (Phase 8).
  AppDatabase.forTesting(super.executor);

  @override
  int get schemaVersion => 9;

  /// The oldest schema an upgrade starts from (H49). No real device ever ran
  /// a build older than version 7, and the steps that led to it were never
  /// tested (the version 1 step could not even run), so an older database is
  /// dropped and created again instead of migrated.
  static const _oldestSupportedVersion = 7;

  /// Drops every table an older build left, then creates the current schema.
  Future<void> _rebuild(Migrator m) async {
    // Dropping a parent table with child rows fails while foreign keys are
    // enforced. Drift runs upgrades outside a transaction, so the pragma
    // applies here; `beforeOpen` turns them back on.
    await customStatement('PRAGMA foreign_keys = OFF');
    final tables = await customSelect(
      "SELECT name FROM sqlite_master WHERE type = 'table' "
      "AND name NOT LIKE 'sqlite_%'",
    ).get();
    for (final table in tables) {
      await customStatement(
        'DROP TABLE IF EXISTS "${table.read<String>('name')}"',
      );
    }
    await m.createAll();
  }

  @override
  MigrationStrategy get migration => MigrationStrategy(
        onCreate: (m) => m.createAll(),
        onUpgrade: (m, from, to) async {
          if (from < _oldestSupportedVersion) {
            await _rebuild(m);
            return;
          }
          if (from < 8) {
            // H77: `stocks` was never written; dropping it also drops its
            // `unique_stocks_client_input` index.
            await m.deleteTable('stocks');
          }
          if (from < 9) {
            await m.createTable(machineServiceCounters);
          }
          // Steps for later versions go here, one `if (from < N)` each.
          // `createTable` does not create the table's `@TableIndex` indexes:
          // add an `m.createIndex` for each. After bumping `schemaVersion`,
          // run `dart run drift_dev make-migrations`: it saves the new
          // snapshot next to `drift_schemas/app_database/drift_schema_v9.json`
          // and generates upgrade tests under `test/drift/` that compare each
          // upgraded database with a fresh install.
        },
        beforeOpen: (details) async {
          await customStatement('PRAGMA foreign_keys = ON');
        },
      );
}

QueryExecutor _openConnection() => driftDatabase(
      name: 'agrolify',
      web: DriftWebOptions(
        sqlite3Wasm: Uri.parse('sqlite3.wasm'),
        driftWorker: Uri.parse('drift_worker.js'),
      ),
    );
