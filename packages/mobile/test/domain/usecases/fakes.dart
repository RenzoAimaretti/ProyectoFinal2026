import 'dart:async';

import 'package:mobile/domain/models/catalogs.dart';
import 'package:mobile/domain/models/daily_report.dart';
import 'package:mobile/domain/models/daily_report_summary.dart';
import 'package:mobile/domain/models/enums.dart';
import 'package:mobile/domain/models/machine_activity.dart';
import 'package:mobile/domain/models/machine_activity_summary.dart';
import 'package:mobile/domain/models/machine_usage.dart';
import 'package:mobile/domain/models/photo.dart';
import 'package:mobile/domain/models/reception.dart';
import 'package:mobile/domain/models/reception_summary.dart';
import 'package:mobile/domain/models/rejected_sync_item.dart';
import 'package:mobile/domain/models/session.dart';
import 'package:mobile/domain/models/stock.dart';
import 'package:mobile/domain/models/task.dart';
import 'package:mobile/domain/repositories/auth_repository.dart';
import 'package:mobile/domain/repositories/daily_report_repository.dart';
import 'package:mobile/domain/repositories/machine_activity_repository.dart';
import 'package:mobile/domain/repositories/machine_usage_repository.dart';
import 'package:mobile/domain/repositories/photo_repository.dart';
import 'package:mobile/domain/repositories/photo_storage_repository.dart';
import 'package:mobile/domain/repositories/client_reader.dart';
import 'package:mobile/domain/repositories/company_reader.dart';
import 'package:mobile/domain/repositories/farm_reader.dart';
import 'package:mobile/domain/repositories/input_reader.dart';
import 'package:mobile/domain/repositories/labor_type_reader.dart';
import 'package:mobile/domain/repositories/labor_type_category_reader.dart';
import 'package:mobile/domain/repositories/lot_reader.dart';
import 'package:mobile/domain/repositories/machine_reader.dart';
import 'package:mobile/domain/repositories/reception_repository.dart';
import 'package:mobile/domain/repositories/rejected_sync_repository.dart';
import 'package:mobile/domain/repositories/recipe_reader.dart';
import 'package:mobile/data/services/photo_picker_service.dart';
import 'package:mobile/domain/repositories/session_repository.dart';
import 'package:mobile/domain/repositories/stock_repository.dart';
import 'package:mobile/domain/repositories/task_reader.dart';
import 'package:mobile/domain/repositories/demo_catalog_seeder.dart';
import 'package:mobile/domain/repositories/local_data_repository.dart';

/// Fakes en memoria para tests unitarios de use cases.
///
/// Cada fake implementa el puerto de dominio con almacenamiento in-memory.
/// No usan drift ni Flutter — solo Dart puro.

class FakeLaborTypeCategoryReader implements LaborTypeCategoryReader {
  final Map<String, Set<String>> categories = {};

  @override
  Stream<Set<String>> watchCategoryIds(String laborTypeId) =>
      Stream.value(categories[laborTypeId] ?? <String>{});
}

// ─── Auth ────────────────────────────────────────────────────────────────────

class FakeAuthRepository implements AuthRepository {
  Session? loginResult;
  Exception? loginError;
  bool logoutCalled = false;
  String? logoutRefreshToken;
  Exception? logoutError;

  @override
  Future<Session> login({required String email, required String password}) {
    if (loginError != null) throw loginError!;
    return Future.value(loginResult!);
  }

  @override
  Future<void> logout({String? refreshToken}) async {
    logoutCalled = true;
    logoutRefreshToken = refreshToken;
    if (logoutError != null) throw logoutError!;
  }
}

// ─── Session ─────────────────────────────────────────────────────────────────

class FakeSessionRepository implements SessionRepository {
  @override
  Future<bool> clearIfCurrent({
    required String userId,
    required String? refreshToken,
  }) async {
    final stored = await current();
    if (stored == null ||
        stored.userId != userId ||
        stored.refreshToken != refreshToken) {
      return false;
    }
    await clear();
    return true;
  }

  @override
  Future<Session?> replaceIfCurrent(
    Session Function(Session stored) update, {
    required String userId,
    required String? refreshToken,
  }) async {
    final stored = await current();
    if (stored == null ||
        stored.userId != userId ||
        stored.refreshToken != refreshToken) {
      return null;
    }
    final updated = update(stored);
    await save(updated);
    return updated;
  }

  Session? _session;
  bool saveCalled = false;
  bool clearCalled = false;

  @override
  Future<void> save(Session session) async {
    saveCalled = true;
    _session = session;
  }

  @override
  Future<Session?> current() async => _session;

  @override
  Future<void> clear() async {
    clearCalled = true;
    _session = null;
  }
}

class FakeLocalDataRepository implements LocalDataRepository {
  int pending = 0;
  int rejected = 0;
  bool clearAllCalled = false;

  @override
  Future<int> countPendingSync() async => pending;

  @override
  Future<int> countRejectedSync() async => rejected;

  @override
  Future<void> clearAll() async {
    clearAllCalled = true;
    pending = 0;
    rejected = 0;
  }
}

class FakeRejectedSyncRepository implements RejectedSyncRepository {
  final _items = StreamController<List<RejectedSyncItem>>.broadcast();
  final List<String> retried = [];
  final List<String> discarded = [];

  /// Photo paths [discard] returns, per queue row id.
  final Map<String, List<String>> photoPathsByQueueId = {};

  void emit(List<RejectedSyncItem> items) => _items.add(items);

  @override
  Stream<List<RejectedSyncItem>> watchRejected() => _items.stream;

  @override
  Stream<int> watchRejectedCount() =>
      _items.stream.map((items) => items.length);

  @override
  Future<void> retry(String queueId) async => retried.add(queueId);

  /// When set, [discard] throws it instead of deleting.
  Object? discardError;

  @override
  Future<List<String>> discard(String queueId) async {
    final error = discardError;
    if (error != null) throw error;
    discarded.add(queueId);
    return photoPathsByQueueId[queueId] ?? const [];
  }
}

class FakeDemoCatalogSeeder implements DemoCatalogSeeder {
  int seedCalls = 0;

  @override
  Future<void> seed() async => seedCalls++;
}

// ─── DailyReport ─────────────────────────────────────────────────────────────

class FakeDailyReportRepository implements DailyReportRepository {
  /// [photos], when given, receives the photo rows saved with a report, like
  /// the shared local database does.
  FakeDailyReportRepository({FakePhotoRepository? photos}) : _photos = photos;

  final FakePhotoRepository? _photos;
  final List<DailyReport> _reports = [];
  final List<List<DailyReportItem>> _items = [];
  int _idCounter = 0;

  @override
  Future<String> create(DailyReport report, List<DailyReportItem> items) async {
    final id = 'dr-${++_idCounter}';
    _reports.add(DailyReport(
      id: id,
      operatorId: report.operatorId,
      companyId: report.companyId,
      taskId: report.taskId,
      lotId: report.lotId,
      laborTypeId: report.laborTypeId,
      date: report.date,
      hectares: report.hectares,
      hours: report.hours,
      status: report.status,
    ));
    _items.add(items);
    return id;
  }

  final Map<String, List<String>> _photoPaths = {};

  /// Goes through [create] so subclasses that override it still see the save.
  @override
  Future<String> createWithPhotos(
    DailyReport report,
    List<DailyReportItem> items,
    List<String> photoPaths,
  ) async {
    final id = await create(report, items);
    _photoPaths[id] = List.of(photoPaths);
    await _photos?._addAllFor(PhotoEntityType.DAILY_REPORT, id, photoPaths);
    return id;
  }

  /// Stored photo paths saved with the report [id], in order.
  List<String> photoPathsOf(String id) => _photoPaths[id] ?? const [];

  @override
  Stream<List<DailyReport>> watchPending() {
    return Stream.value(
      _reports
          .where((r) => r.status == DailyReportStatus.PENDING_APPROVAL)
          .toList(),
    );
  }

  @override
  Stream<List<DailyReport>> watchByFilter({
    DailyReportStatus? status,
    DateTime? from,
    DateTime? to,
  }) {
    return Stream.value(_reports.where((r) {
      if (status != null && r.status != status) return false;
      if (from != null && r.date.isBefore(from)) return false;
      if (to != null && r.date.isAfter(to)) return false;
      return true;
    }).toList());
  }

  @override
  Stream<List<DailyReport>> watchByCompany(String companyId) {
    return Stream.value(
      _reports.where((r) => r.companyId == companyId).toList(),
    );
  }

  @override
  Stream<List<DailyReportSummary>> watchSummaries({String? companyId}) {
    return Stream.value(
      _reports
          .where((r) => companyId == null || r.companyId == companyId)
          .map(
            (r) => DailyReportSummary(
              id: r.id!,
              lotId: r.lotId,
              lotName: r.lotId,
              laborName: r.laborTypeId,
              date: r.date,
              hectares: r.hectares,
              status: r.status,
            ),
          )
          .toList(),
    );
  }

  @override
  Future<void> updateStatus(
    String id,
    DailyReportStatus status, {
    String? rejectionReason,
    String? approvedBy,
  }) async {
    // No-op for unit tests.
  }

  List<DailyReport> get reports => List.unmodifiable(_reports);
}

// ─── Reception ───────────────────────────────────────────────────────────────

class FakeReceptionRepository implements ReceptionRepository {
  /// [photos], when given, receives the photo rows saved with a reception,
  /// like the shared local database does.
  FakeReceptionRepository({FakePhotoRepository? photos}) : _photos = photos;

  final FakePhotoRepository? _photos;
  final List<Reception> _receptions = [];
  int _idCounter = 0;

  @override
  Future<String> create(Reception reception, List<ReceptionItem> items) async {
    final id = 'rec-${++_idCounter}';
    _receptions.add(Reception(
      id: id,
      operatorId: reception.operatorId,
      clientId: reception.clientId,
      date: reception.date,
      status: reception.status,
    ));
    return id;
  }

  final Map<String, List<String>> _photoPaths = {};

  /// Goes through [create] so subclasses that override it still see the save.
  @override
  Future<String> createWithPhotos(
    Reception reception,
    List<ReceptionItem> items,
    List<String> photoPaths,
  ) async {
    final id = await create(reception, items);
    _photoPaths[id] = List.of(photoPaths);
    await _photos?._addAllFor(PhotoEntityType.RECEPTION, id, photoPaths);
    return id;
  }

  /// Stored photo paths saved with the reception [id], in order.
  List<String> photoPathsOf(String id) => _photoPaths[id] ?? const [];

  @override
  Stream<List<Reception>> watchAll() {
    return Stream.value(List.unmodifiable(_receptions));
  }

  @override
  Stream<List<ReceptionSummary>> watchSummaries() {
    return Stream.value(
      _receptions
          .map(
            (r) => ReceptionSummary(
              id: r.id!,
              clientId: r.clientId,
              clientName: 'Cliente ${r.clientId}',
              date: r.date,
              status: r.status,
            ),
          )
          .toList(),
    );
  }

  /// Helper para tests del flujo de alta (no forma parte del puerto): devuelve
  /// solo las recepciones en `PENDING_VALIDATION`.
  Stream<List<Reception>> watchPending() {
    return Stream.value(
      _receptions
          .where((r) => r.status == ReceptionStatus.PENDING_VALIDATION)
          .toList(),
    );
  }
}

// ─── Stock ───────────────────────────────────────────────────────────────────

class FakeStockRepository implements StockRepository {
  final List<Stock> _stocks = [];

  @override
  Future<void> upsertIncrement(
      String clientId, String inputId, double delta) async {
    final idx = _stocks.indexWhere(
        (s) => s.clientId == clientId && s.inputId == inputId);
    if (idx >= 0) {
      final old = _stocks[idx];
      _stocks[idx] = Stock(
        id: old.id,
        clientId: old.clientId,
        inputId: old.inputId,
        quantity: old.quantity + delta,
        updatedAt: DateTime.now(),
      );
    } else {
      _stocks.add(Stock(
        id: 'stock-${_stocks.length + 1}',
        clientId: clientId,
        inputId: inputId,
        quantity: delta,
        updatedAt: DateTime.now(),
      ));
    }
  }

  @override
  Stream<List<Stock>> watchByClient(String clientId) {
    return Stream.value(
        _stocks.where((s) => s.clientId == clientId).toList());
  }

  @override
  Stream<List<Stock>> watchAll() => Stream.value(List.unmodifiable(_stocks));
}

// ─── MachineActivity ─────────────────────────────────────────────────────────

class FakeMachineActivityRepository implements MachineActivityRepository {
  final List<MachineActivity> _activities = [];

  @override
  Future<void> create(MachineActivity activity) async {
    _activities.add(activity);
  }

  @override
  Stream<List<MachineActivity>> watchByMachine(
    String machineId, {
    DateTime? from,
    DateTime? to,
  }) {
    return Stream.value(
      _activities.where((a) => a.machineId == machineId).toList(),
    );
  }

  @override
  Stream<List<MachineActivity>> watchByCompany(String companyId) {
    return Stream.value(
      _activities.where((a) => a.companyId == companyId).toList(),
    );
  }

  @override
  Stream<List<MachineActivity>> watchAll() =>
      Stream.value(List.unmodifiable(_activities));

  @override
  Stream<List<MachineActivitySummary>> watchSummaries({String? companyId}) {
    return Stream.value(
      _activities
          .where((a) => companyId == null || a.companyId == companyId)
          .map(
            (a) => MachineActivitySummary(
              id: a.id ?? '',
              machineId: a.machineId,
              machineName: a.machineId,
              type: a.type,
              date: a.date,
            ),
          )
          .toList(),
    );
  }
}

// ─── Photo ───────────────────────────────────────────────────────────────────

class FakePhotoRepository implements PhotoRepository {
  final List<Photo> _photos = [];
  int _idCounter = 0;

  /// When non-null, [add] throws it and stores nothing.
  Object? addError;

  @override
  Future<void> add(Photo photo) async {
    final error = addError;
    if (error != null) throw error;
    _photos.add(Photo(
      id: 'photo-${++_idCounter}',
      entityType: photo.entityType,
      entityId: photo.entityId,
      localPath: photo.localPath,
      orderIndex: photo.orderIndex,
      createdAt: DateTime.now(),
    ));
  }

  @override
  Stream<List<Photo>> watchByEntity(
      PhotoEntityType entityType, String entityId) {
    return Stream.value(
      _photos
          .where((p) => p.entityType == entityType && p.entityId == entityId)
          .toList(),
    );
  }

  @override
  Future<int> countByEntity(PhotoEntityType entityType, String entityId) async {
    return _photos
        .where((p) => p.entityType == entityType && p.entityId == entityId)
        .length;
  }

  @override
  Future<void> delete(String id) async {
    _photos.removeWhere((p) => p.id == id);
  }

  /// Photo rows saved together with their owner (`createWithPhotos`).
  Future<void> _addAllFor(
    PhotoEntityType entityType,
    String entityId,
    List<String> localPaths,
  ) async {
    for (var i = 0; i < localPaths.length; i++) {
      await add(Photo(
        entityType: entityType,
        entityId: entityId,
        localPath: localPaths[i],
        orderIndex: i,
      ));
    }
  }
}

// ─── PhotoStorage ────────────────────────────────────────────────────────────

class FakePhotoStorageRepository implements PhotoStorageRepository {
  final List<String> copiedPaths = [];
  final List<String> deletedPaths = [];

  /// Copy failures by source path: copying a listed source throws its error.
  final Map<String, Object> copyErrors = {};

  int _copies = 0;

  /// Stored files that were copied and never deleted.
  List<String> get remainingPaths =>
      copiedPaths.where((path) => !deletedPaths.contains(path)).toList();

  @override
  Future<String> copyToAppDocs(String sourcePath) async {
    final error = copyErrors[sourcePath];
    if (error != null) throw error;
    // Unique like the real adapter, so a retry never reuses a deleted name.
    final stored = '/fake/app-docs/${++_copies}-${sourcePath.split('/').last}';
    copiedPaths.add(stored);
    return stored;
  }

  @override
  Future<void> deleteFile(String storedPath) async {
    deletedPaths.add(storedPath);
  }
}

// ─── RecipeReader ────────────────────────────────────────────────────────────

class FakeRecipeReader implements RecipeReader {
  final List<Recipe> _recipes = [];

  void seedRecipe(Recipe recipe) => _recipes.add(recipe);

  @override
  Stream<List<Recipe>> watchByLot(String lotId) {
    return Stream.value(
        _recipes.where((r) => r.lotId == lotId).toList());
  }

  @override
  Future<Recipe?> getById(String id) async {
    return _recipes.where((r) => r.id == id).firstOrNull;
  }
}

// ─── MachineReader ───────────────────────────────────────────────────────────

class FakeMachineReader implements MachineReader {
  final List<Machine> _machines = [];

  void seed(Machine machine) => _machines.add(machine);

  @override
  Stream<List<Machine>> watchAll() =>
      Stream.value(List.unmodifiable(_machines));

  @override
  Stream<List<Machine>> watchByCompany(String companyId) {
    return Stream.value(
      _machines.where((m) => m.companyId == companyId).toList(),
    );
  }

  @override
  Future<Machine?> getById(String id) async {
    return _machines.where((m) => m.id == id).firstOrNull;
  }
}

// ─── CompanyReader ───────────────────────────────────────────────────────────

class FakeCompanyReader implements CompanyReader {
  final List<Company> _companies = [];

  void seed(Company company) => _companies.add(company);

  @override
  Stream<List<Company>> watchAll() =>
      Stream.value(List.unmodifiable(_companies));

  @override
  Future<Company?> getById(String id) async {
    return _companies.where((c) => c.id == id).firstOrNull;
  }
}

// ─── ClientReader ────────────────────────────────────────────────────────────

class FakeClientReader implements ClientReader {
  final List<Client> _clients = [];

  void seed(Client client) => _clients.add(client);

  @override
  Stream<List<Client>> watchAll() =>
      Stream.value(List.unmodifiable(_clients));

  @override
  Future<Client?> getById(String id) async {
    return _clients.where((c) => c.id == id).firstOrNull;
  }
}

// ─── FarmReader ──────────────────────────────────────────────────────────────

class FakeFarmReader implements FarmReader {
  final List<Farm> _farms = [];

  void seed(Farm farm) => _farms.add(farm);

  @override
  Stream<List<Farm>> watchByClient(String clientId) {
    return Stream.value(
      _farms.where((f) => f.clientId == clientId).toList(),
    );
  }
}

// ─── LotReader ───────────────────────────────────────────────────────────────

class FakeLotReader implements LotReader {
  final List<Lot> _lots = [];

  void seed(Lot lot) => _lots.add(lot);

  @override
  Stream<List<Lot>> watchByFarm(String farmId) {
    return Stream.value(
      _lots.where((l) => l.farmId == farmId).toList(),
    );
  }

  @override
  Future<Lot?> getById(String id) async {
    return _lots.where((l) => l.id == id).firstOrNull;
  }
}

// ─── LaborTypeReader ─────────────────────────────────────────────────────────

class FakeLaborTypeReader implements LaborTypeReader {
  final List<LaborType> _laborTypes = [];

  void seed(LaborType laborType) => _laborTypes.add(laborType);

  @override
  Stream<List<LaborType>> watchAll() =>
      Stream.value(List.unmodifiable(_laborTypes));

  @override
  Future<LaborType?> getById(String id) async {
    return _laborTypes.where((l) => l.id == id).firstOrNull;
  }
}

// ─── InputReader ─────────────────────────────────────────────────────────────

class FakeInputReader implements InputReader {
  final List<Input> _inputs = [];

  void seed(Input input) => _inputs.add(input);

  @override
  Stream<List<Input>> watchAll() =>
      Stream.value(List.unmodifiable(_inputs));

  @override
  Future<Input?> getById(String id) async {
    return _inputs.where((i) => i.id == id).firstOrNull;
  }
}

// ─── PhotoPickerService ──────────────────────────────────────────────────────

class FakePhotoPickerService extends PhotoPickerService {
  String? cameraResult;
  String? galleryResult;

  FakePhotoPickerService() : super(picker: null);

  @override
  Future<String?> pickFromCamera() async => cameraResult;

  @override
  Future<String?> pickFromGallery() async => galleryResult;
}

// ─── TaskReader ──────────────────────────────────────────────────────────────

class FakeTaskReader implements TaskReader {
  final List<Task> _tasks = [];

  void seed(Task task) => _tasks.add(task);

  @override
  Stream<List<Task>> watchAssignedTo(String operatorId) {
    // A falta de una tabla de asignación en el fake, se devuelven todas; los
    // tests de este alcance solo dependen de `getById` (herencia lote/labor).
    return Stream.value(List.unmodifiable(_tasks));
  }

  @override
  Stream<List<Task>> watchAll() => Stream.value(List.unmodifiable(_tasks));

  @override
  Future<Task?> getById(String id) async {
    for (final task in _tasks) {
      if (task.id == id) return task;
    }
    return null;
  }
}

// ─── MachineUsage ────────────────────────────────────────────────────────────

class FakeMachineUsageRepository implements MachineUsageRepository {
  final List<MachineUsage> _usages = [];

  @override
  Future<void> create(MachineUsage usage) async {
    _usages.add(usage);
  }

  @override
  Stream<List<MachineUsage>> watchByTask(String taskId) {
    return Stream.value(_usages.where((u) => u.taskId == taskId).toList());
  }

  @override
  Stream<List<MachineUsage>> watchByMachine(String machineId) {
    return Stream.value(_usages.where((u) => u.machineId == machineId).toList());
  }

  @override
  Stream<List<MachineUsage>> watchAll() =>
      Stream.value(List.unmodifiable(_usages));

  List<MachineUsage> get usages => List.unmodifiable(_usages);
}
