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
import 'daos/stocks_dao.dart';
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
    Stocks,
    MachineActivities,
    MachineUsages,
    Photos,
    SyncQueue,
    Tasks,
    TaskOperators,
    WeatherCache,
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
    StocksDao,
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
  AppDatabase.forTesting(QueryExecutor executor) : super(executor);

  @override
  int get schemaVersion => 7;

  @override
  MigrationStrategy get migration => MigrationStrategy(
        onCreate: (m) => m.createAll(),
        onUpgrade: (m, from, to) async {
          if (from < 2) {
            await m.createTable(tasks);
            await m.createTable(taskOperators);
            await m.addColumn(dailyReports, dailyReports.taskId);
          }
          if (from < 3) {
            await m.addColumn(sessions, sessions.refreshToken);
          }
          if (from < 4) {
            await m.createTable(inputCategories);
            await m.createTable(laborTypeCategories);
            await m.addColumn(inputs, inputs.categoryId);
          }
          if (from < 5) {
            // Uso ligado a tarea (R021). Las actividades historicas, incluidos
            // los USO_CAMPO antiguos, se conservan sin reescribirse.
            await m.createTable(machineUsages);
          }
          if (from < 6) {
            // Cache de clima (Sprint 3). Aditiva: tabla nueva, ninguna fila
            // existente se toca.
            await m.createTable(weatherCache);
          }
          if (from < 7) {
            // Creator of receptions and activities, so their sync handlers can
            // refuse another user's row (H20). Logout clears the outbox, so
            // the rows already on the device belong to the session's user.
            await m.addColumn(receptions, receptions.operatorId);
            await m.addColumn(machineActivities, machineActivities.operatorId);
            await customStatement(
              'UPDATE receptions SET operator_id = '
              '(SELECT user_id FROM sessions LIMIT 1) WHERE operator_id IS NULL',
            );
            await customStatement(
              'UPDATE machine_activities SET operator_id = '
              '(SELECT user_id FROM sessions LIMIT 1) WHERE operator_id IS NULL',
            );
          }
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
