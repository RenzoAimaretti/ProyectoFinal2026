import 'package:drift/drift.dart';
import 'package:uuid/uuid.dart';

/// Foto genérica (polimórfica, sin FK — D5): (entityType, entityId) apunta a
/// la entidad dueña (DAILY_REPORT | RECEPTION).
@TableIndex(name: 'idx_photos_entity', columns: {#entityType, #entityId})
@DataClassName('Photo')
class Photos extends Table {
  TextColumn get id => text().clientDefault(() => const Uuid().v4())();
  TextColumn get entityType => text()();
  TextColumn get entityId => text()();
  TextColumn get localPath => text()();
  IntColumn get orderIndex => integer().withDefault(const Constant(0))();
  DateTimeColumn get createdAt => dateTime().withDefault(currentDateAndTime)();

  @override
  Set<Column> get primaryKey => {id};
}

/// Última lectura meteorológica (spec A12: offline). Una sola fila vigente con
/// clave fija `id = 'current'`; `stale` + `fetchedAt` viajan desde el backend
/// para que un valor degradado nunca se presente como fresco (spec A8).
@DataClassName('WeatherCacheRow')
class WeatherCache extends Table {
  TextColumn get id => text()();
  RealColumn get temperatureC => real()();
  RealColumn get windSpeedKnots => real()();
  RealColumn get windDirectionDeg => real()();
  RealColumn get precipitationMm => real()();
  RealColumn get precipitationProbabilityMax => real().nullable()();
  TextColumn get resolvedFrom => text()();
  BoolColumn get stale => boolean().withDefault(const Constant(false))();
  DateTimeColumn get fetchedAt => dateTime()();

  @override
  Set<Column> get primaryKey => {id};
}

/// Usage since the last maintenance of each machine with a limit (R021), as
/// last downloaded. Without foreign keys: it is refreshed apart from the
/// catalog, so a machine may be here before it is there.
@DataClassName('MachineServiceCounterRow')
class MachineServiceCounters extends Table {
  TextColumn get machineId => text()();
  TextColumn get companyId => text()();
  TextColumn get machineName => text()();
  RealColumn get hours => real()();
  RealColumn get hectares => real()();
  RealColumn get hoursLimit => real().nullable()();
  RealColumn get hectaresLimit => real().nullable()();
  DateTimeColumn get lastServiceDay => dateTime().nullable()();
  DateTimeColumn get updatedAt => dateTime()();

  @override
  Set<Column> get primaryKey => {machineId};
}

/// Cola outbox de sincronización (sin FK). Row class `SyncQueueEntry` para no
/// chocar con la clase `SyncQueue extends Table`.
@TableIndex(name: 'idx_sync_queue_status_created', columns: {#status, #createdAt})
@DataClassName('SyncQueueEntry')
class SyncQueue extends Table {
  TextColumn get id => text().clientDefault(() => const Uuid().v4())();
  TextColumn get entity => text()();
  TextColumn get entityId => text()();
  TextColumn get operation => text()();
  TextColumn get status => text().withDefault(const Constant('PENDING'))();
  IntColumn get attempts => integer().withDefault(const Constant(0))();
  TextColumn get lastError => text().nullable()();
  DateTimeColumn get createdAt => dateTime().withDefault(currentDateAndTime)();
  DateTimeColumn get updatedAt => dateTime().withDefault(currentDateAndTime)();

  @override
  Set<Column> get primaryKey => {id};
}
