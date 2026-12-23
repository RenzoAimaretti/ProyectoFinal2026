import 'package:connectivity_plus/connectivity_plus.dart';

import '../app/auth/login_view_model.dart';
import '../app/home/weather_view_model.dart';
import '../app/machinery/machine_activities_view_model.dart';
import '../app/machinery/machine_activity_form_view_model.dart';
import '../app/machinery/machine_usage_form_view_model.dart';
import '../app/receptions/reception_form_view_model.dart';
import '../app/receptions/receptions_view_model.dart';
import '../app/reports/daily_report_form_view_model.dart';
import '../app/reports/daily_reports_view_model.dart';
import '../app/session/session_controller.dart';
import '../app/session/session_flow.dart';
import '../app/sync/rejected_sync_view_model.dart';
import '../app/tasks/tasks_view_model.dart';
import '../data/repositories/drift_catalog_readers.dart';
import '../data/repositories/drift_daily_report_repository.dart';
import '../data/repositories/drift_demo_catalog_seeder.dart';
import '../data/repositories/drift_field_catalog_repository.dart';
import '../data/repositories/drift_local_data_repository.dart';
import '../data/repositories/drift_machine_activity_repository.dart';
import '../data/repositories/drift_machine_service_counter_repository.dart';
import '../data/repositories/drift_machine_usage_repository.dart';
import '../data/repositories/drift_photo_repository.dart';
import '../data/repositories/drift_reception_repository.dart';
import '../data/repositories/drift_rejected_sync_repository.dart';
import '../data/repositories/drift_session_repository.dart';
import '../data/repositories/drift_sync_queue_repository.dart';
import '../data/repositories/drift_task_reader.dart';
import '../data/repositories/drift_unsent_record_reader.dart';
import '../data/repositories/drift_weather_cache_repository.dart';
import '../data/repositories/http_auth_repository.dart';
import '../data/repositories/http_daily_report_repository.dart';
import '../data/repositories/http_machine_activity_repository.dart';
import '../data/repositories/http_machine_usage_repository.dart';
import '../data/repositories/http_photo_repository.dart';
import '../data/repositories/http_reception_repository.dart';
import '../data/repositories/http_weather_repository.dart';
import '../data/repositories/io_picked_photo_files.dart';
import '../data/repositories/path_provider_photo_storage_repository.dart';
import '../data/services/app_database.dart';
import '../data/services/auth_api_service.dart';
import '../data/services/field_catalog_api_service.dart';
import '../data/services/machine_service_counter_api_service.dart';
import '../data/services/photo_picker_service.dart';
import '../data/services/secure_token_vault.dart';
import '../data/services/system_clock.dart';
import '../data/services/weather_api_service.dart';
import '../data/sync/daily_report_sync_handler.dart';
import '../data/sync/flutter_sync_delayer.dart';
import '../data/sync/machine_activity_sync_handler.dart';
import '../data/sync/machine_usage_sync_handler.dart';
import '../data/sync/photo_sync_handler.dart';
import '../data/sync/reception_sync_handler.dart';
import '../data/sync/sync_queue_writer.dart';
import '../data/sync/token_refresher.dart';
import '../domain/models/catalogs.dart' as domain;
import '../domain/repositories/session_repository.dart';
import '../domain/repositories/token_vault.dart';
import '../domain/services/sync_engine.dart';
import '../domain/usecases/add_photo_usecase.dart';
import '../domain/usecases/create_daily_report_usecase.dart';
import '../domain/usecases/create_reception_usecase.dart';
import '../domain/usecases/demo_login_usecase.dart';
import '../domain/usecases/discard_rejected_sync_usecase.dart';
import '../domain/usecases/get_weather_usecase.dart';
import '../domain/usecases/list_assigned_tasks_usecase.dart';
import '../domain/usecases/list_daily_reports_usecase.dart';
import '../domain/usecases/list_machine_activities_usecase.dart';
import '../domain/usecases/list_machine_history_usecase.dart';
import '../domain/usecases/list_receptions_usecase.dart';
import '../domain/usecases/login_usecase.dart';
import '../domain/usecases/logout_usecase.dart';
import '../domain/usecases/pick_photo_usecase.dart';
import '../domain/usecases/refresh_field_catalog_usecase.dart';
import '../domain/usecases/refresh_machine_service_counters_usecase.dart';
import '../domain/usecases/register_machine_activity_usecase.dart';
import '../domain/usecases/register_machine_usage_usecase.dart';
import '../domain/usecases/resolve_weather_location_usecase.dart';
import '../domain/usecases/restore_session_usecase.dart';
import '../domain/usecases/retry_rejected_sync_usecase.dart';
import '../domain/usecases/watch_maintenance_notices_usecase.dart';
import '../domain/usecases/watch_recent_machine_history_usecase.dart';
import '../domain/usecases/watch_rejected_sync_usecase.dart';
import '../domain/validation/recipe_requirement.dart';

/// Composition root: builds every adapter, use case and view model from the
/// [AppDatabase] and the [TokenVault], and the [SessionFlow] that drives them.
/// Widgets never instantiate repositories or services.
class AppDependencies {
  /// Uses [database] when given (tests) and opens the app database otherwise;
  /// keeps the session tokens in [tokenVault], or in the platform secure
  /// storage when null (H30).
  AppDependencies({AppDatabase? database, TokenVault? tokenVault})
    : _database = database ?? AppDatabase(),
      _ownsDatabase = database == null {
    final db = _database;

    final authApiService = AuthApiService();
    _closeHttpClients.add(authApiService.close);
    final authRepository = HttpAuthRepository(apiService: authApiService);
    // Session data in SQLite, its tokens in the secure storage (H30). One
    // instance for the whole app.
    final SessionRepository sessionRepository = DriftSessionRepository(
      db,
      tokenVault: tokenVault ?? SecureTokenVault(),
    );
    // One refresher for every caller (catalog, sync handlers, weather): its
    // single-flight guard only works if they share it (H37).
    final tokenRefresher = TokenRefresher(authApiService, sessionRepository);
    // Device time for the domain date rules (clock port, H45).
    const clock = SystemClock();

    // Photos (CUU05/06): files on the device, also emptied on logout (H41).
    final photoStorage = PathProviderPhotoStorageRepository();
    final addPhotoUseCase = AddPhotoUseCase(
      DriftPhotoRepository(db),
      photoStorage,
    );
    // Every pick is checked before a form adds it: JPG, PNG or WEBP, at most
    // 6 MB (S8.4, S8.5).
    final photoPickerService = PickPhotoUseCase(
      PhotoPickerService(),
      IoPickedPhotoFiles(),
    );

    // Session (CUU00).
    loginViewModel = LoginViewModel(
      loginUseCase: LoginUseCase(authRepository, sessionRepository),
      demoLoginUseCase: DemoLoginUseCase(
        sessionRepository,
        DriftDemoCatalogSeeder(db),
        clock,
      ),
    );
    // Single source of the session on screen and of the firm filter (H42).
    // Closures, so the view models built below are read only when a session
    // arrives.
    _sessionController = SessionController(
      sessionRepository: sessionRepository,
      companyFilters: [
        (companyId) => dailyReportsViewModel.setCompany(companyId),
        (companyId) => machineActivitiesViewModel.setCompany(companyId),
      ],
    );

    // Catalog readers for the pickers of CUU05/06/08.
    final companyReader = DriftCompanyReader(db);
    final clientReader = DriftClientReader(db);
    final lotReader = DriftLotReader(db);
    final laborTypeReader = DriftLaborTypeReader(db);
    final inputReader = DriftInputReader(db);
    final laborTypeCategoryReader = DriftLaborTypeCategoryReader(db);
    final recipeReader = DriftRecipeReader(db);
    final machineReader = DriftMachineReader(db);
    final taskReader = DriftTaskReader(db);

    // Global firm selector (after login): the firms of the catalog.
    companies = companyReader.watchAll();

    // Tasks (CUU08).
    tasksViewModel = TasksViewModel(
      ListAssignedTasksUseCase(taskReader),
      taskReader,
    );

    // Weather (spec A12): HTTP service → drift cache → repository → use case.
    final weatherApiService = WeatherApiService();
    _closeHttpClients.add(weatherApiService.close);
    final weatherRepository = HttpWeatherRepository(
      apiService: weatherApiService,
      cache: DriftWeatherCacheRepository(db),
      sessionRepository: sessionRepository,
      tokenRefresher: tokenRefresher,
    );
    final resolveWeatherLocation = ResolveWeatherLocationUseCase(
      sessionRepository: sessionRepository,
      taskReader: taskReader,
      weatherRepository: weatherRepository,
    );
    weatherViewModel = WeatherViewModel(
      GetWeatherUseCase(weatherRepository),
      resolveLocation: () async {
        final lotId = await resolveWeatherLocation.execute();
        return lotId == null ? null : WeatherLocation(lotId: lotId);
      },
    );

    // Daily report (CUU05): it takes lot and labor from the task (R007) and
    // the firm from the global selector.
    final dailyReportRepository = DriftDailyReportRepository(db);
    dailyReportsViewModel = DailyReportsViewModel(
      ListDailyReportsUseCase(dailyReportRepository),
    );
    // Each form screen builds its own view model when it opens and disposes
    // it when it closes (H50); the use cases and readers are shared.
    final createDailyReportUseCase = CreateDailyReportUseCase(
      dailyReportRepository,
      recipeReader,
      taskReader,
      clock,
    );
    final recipeRequirement = RecipeRequirement(recipeReader);
    newDailyReportFormViewModel = () => DailyReportFormViewModel(
      createUseCase: createDailyReportUseCase,
      inputReader: inputReader,
      lotReader: lotReader,
      laborTypeReader: laborTypeReader,
      laborTypeCategoryReader: laborTypeCategoryReader,
      recipeRequirement: recipeRequirement,
      addPhotoUseCase: addPhotoUseCase,
      photoPickerService: photoPickerService,
    );

    // Input reception (CUU06): read-only list plus the capture form.
    final receptionRepository = DriftReceptionRepository(db);
    receptionsViewModel = ReceptionsViewModel(
      ListReceptionsUseCase(receptionRepository),
    );
    final createReceptionUseCase = CreateReceptionUseCase(
      receptionRepository,
      clock,
    );
    newReceptionFormViewModel = ({required String operatorId}) =>
        ReceptionFormViewModel(
          createUseCase: createReceptionUseCase,
          clientReader: clientReader,
          inputReader: inputReader,
          addPhotoUseCase: addPhotoUseCase,
          photoPickerService: photoPickerService,
          operatorId: operatorId,
        );

    // Machinery activities (CUU08) and usage per task (R021).
    final machineActivityRepository = DriftMachineActivityRepository(db);
    final listMachineActivitiesUseCase = ListMachineActivitiesUseCase(
      machineActivityRepository,
    );
    final machineUsageRepository = DriftMachineUsageRepository(db);
    final unsentRecordReader = DriftUnsentRecordReader(db);
    final serviceCounterRepository = DriftMachineServiceCounterRepository(db);
    machineActivitiesViewModel = MachineActivitiesViewModel(
      listMachineActivitiesUseCase,
      WatchRecentMachineHistoryUseCase(
        ListMachineHistoryUseCase(
          listMachineActivitiesUseCase,
          machineUsageRepository,
          machineReader,
        ),
        unsentRecordReader,
        clock,
      ),
      WatchMaintenanceNoticesUseCase(
        serviceCounterRepository,
        machineUsageRepository,
        unsentRecordReader,
      ),
    );
    final registerMachineActivityUseCase = RegisterMachineActivityUseCase(
      machineActivityRepository,
      clock,
    );
    newMachineActivityFormViewModel = ({required String operatorId}) =>
        MachineActivityFormViewModel(
          registerUseCase: registerMachineActivityUseCase,
          machineReader: machineReader,
          companyReader: companyReader,
          operatorId: operatorId,
        );
    final registerMachineUsageUseCase = RegisterMachineUsageUseCase(
      machineUsageRepository,
      taskReader,
      clock,
    );
    newMachineUsageFormViewModel =
        ({required String operatorId, String? companyId}) =>
            MachineUsageFormViewModel(
              registerUseCase: registerMachineUsageUseCase,
              taskReader: taskReader,
              machineReader: machineReader,
              lotReader: lotReader,
              laborTypeReader: laborTypeReader,
              operatorId: operatorId,
              companyId: companyId,
            );

    // Outbox badges: pending rows, and rows the server rejected (H28) with
    // the "Envíos con error" list. A retry does not change the queue size, so
    // it starts the cycle itself.
    pendingSyncCount = db.syncQueueDao.watchPendingCount();
    final rejectedSyncRepository = DriftRejectedSyncRepository(db);
    rejectedSyncCount = rejectedSyncRepository.watchRejectedCount();
    rejectedSyncViewModel = RejectedSyncViewModel(
      watchUseCase: WatchRejectedSyncUseCase(rejectedSyncRepository),
      retryUseCase: RetryRejectedSyncUseCase(
        rejectedSyncRepository,
        runSync: () => sessionFlow.runSync(),
      ),
      discardUseCase: DiscardRejectedSyncUseCase(
        rejectedSyncRepository,
        photoStorage,
      ),
    );

    // Field catalog pull (tasks, machines and the tenant taxonomy).
    final fieldCatalogApiService = FieldCatalogApiService();
    _closeHttpClients.add(fieldCatalogApiService.close);
    final refreshFieldCatalogUseCase = RefreshFieldCatalogUseCase(
      remoteRepository: fieldCatalogApiService,
      repository: DriftFieldCatalogRepository(db),
      sessionRepository: sessionRepository,
      tokenRefresher: tokenRefresher,
    );

    // Service counters behind the maintenance notices (R021).
    final serviceCounterApiService = MachineServiceCounterApiService(
      clock: clock,
    );
    _closeHttpClients.add(serviceCounterApiService.close);
    final refreshMachineServiceCountersUseCase =
        RefreshMachineServiceCountersUseCase(
          remoteRepository: serviceCounterApiService,
          repository: serviceCounterRepository,
          sessionRepository: sessionRepository,
          tokenRefresher: tokenRefresher,
        );

    // Connectivity is only a trigger heuristic: any network counts as online.
    final connectivity = Connectivity();
    bool anyNetwork(List<ConnectivityResult> results) =>
        results.any((r) => r != ConnectivityResult.none);

    sessionFlow = SessionFlow(
      sessionController: _sessionController,
      restoreSessionUseCase: RestoreSessionUseCase(sessionRepository),
      logoutUseCase: LogoutUseCase(
        authRepository,
        sessionRepository,
        DriftLocalDataRepository(db),
        photoStorage,
      ),
      syncEngine: _buildSyncEngine(sessionRepository, tokenRefresher),
      refreshFieldCatalogUseCase: refreshFieldCatalogUseCase,
      refreshMachineServiceCountersUseCase:
          refreshMachineServiceCountersUseCase,
      queuedSyncRows: db.syncQueueDao.watchQueuedCount(),
      connectivityChanges: connectivity.onConnectivityChanged.map(anyNetwork),
      checkOnline: () async =>
          anyNetwork(await connectivity.checkConnectivity()),
      logoutResets: [
        // The weather card must not show the previous user's reading (the
        // logout already deleted the local cache).
        weatherViewModel.reset,
        // The login form renders empty: no credential of the previous user
        // may remain in its view model (H36).
        loginViewModel.reset,
      ],
    );
  }

  final AppDatabase _database;
  final bool _ownsDatabase;
  late final SessionController _sessionController;

  /// Closes the HTTP clients this composition root created (H48).
  final _closeHttpClients = <void Function()>[];

  late final SessionFlow sessionFlow;
  late final LoginViewModel loginViewModel;
  late final TasksViewModel tasksViewModel;
  late final DailyReportsViewModel dailyReportsViewModel;
  late final ReceptionsViewModel receptionsViewModel;
  late final MachineActivitiesViewModel machineActivitiesViewModel;

  /// Form view model factories (H50): the screen that calls one owns the
  /// result and disposes it when it closes. They take the session's current
  /// operator (and firm, for the usage form) at that moment.
  late final DailyReportFormViewModel Function() newDailyReportFormViewModel;
  late final ReceptionFormViewModel Function({required String operatorId})
  newReceptionFormViewModel;
  late final MachineActivityFormViewModel Function({
    required String operatorId,
  })
  newMachineActivityFormViewModel;
  late final MachineUsageFormViewModel Function({
    required String operatorId,
    String? companyId,
  })
  newMachineUsageFormViewModel;
  late final WeatherViewModel weatherViewModel;
  late final RejectedSyncViewModel rejectedSyncViewModel;
  late final Stream<int> pendingSyncCount;
  late final Stream<int> rejectedSyncCount;
  late final Stream<List<domain.Company>> companies;

  /// The outbox engine: drift queue store, one HTTP handler per entity and
  /// the real delayer. `SyncEngine` itself is generic and lives in `domain/`.
  SyncEngine _buildSyncEngine(
    SessionRepository sessionRepository,
    TokenRefresher tokenRefresher,
  ) {
    final db = _database;
    final dailyReportRemote = HttpDailyReportRepository();
    final machineUsageRemote = HttpMachineUsageRepository();
    final receptionRemote = HttpReceptionRepository();
    final machineActivityRemote = HttpMachineActivityRepository();
    final photoRemote = HttpPhotoRepository();
    _closeHttpClients.addAll([
      dailyReportRemote.close,
      machineUsageRemote.close,
      receptionRemote.close,
      machineActivityRemote.close,
      photoRemote.close,
    ]);
    return SyncEngine(
      queue: DriftSyncQueueRepository(db),
      handlers: {
        SyncEntity.dailyReport: DailyReportSyncHandler(
          db: db,
          remoteRepository: dailyReportRemote,
          sessionRepository: sessionRepository,
          tokenRefresher: tokenRefresher,
        ),
        SyncEntity.machineUsage: MachineUsageSyncHandler(
          db: db,
          remoteRepository: machineUsageRemote,
          sessionRepository: sessionRepository,
          tokenRefresher: tokenRefresher,
        ),
        SyncEntity.reception: ReceptionSyncHandler(
          db: db,
          remoteRepository: receptionRemote,
          sessionRepository: sessionRepository,
          tokenRefresher: tokenRefresher,
        ),
        SyncEntity.machineActivity: MachineActivitySyncHandler(
          db: db,
          remoteRepository: machineActivityRemote,
          sessionRepository: sessionRepository,
          tokenRefresher: tokenRefresher,
        ),
        // Photos of receptions and daily reports, CREATE rows only (S8.1).
        SyncEntity.photo: PhotoSyncHandler(
          db: db,
          remoteRepository: photoRemote,
          sessionRepository: sessionRepository,
          tokenRefresher: tokenRefresher,
        ),
      },
      delayer: FlutterSyncDelayer(),
    );
  }

  /// Stops the triggers, disposes the view models, closes the database when
  /// this root opened it, and closes the HTTP clients.
  void dispose() {
    sessionFlow.dispose();
    _sessionController.dispose();
    loginViewModel.dispose();
    dailyReportsViewModel.dispose();
    machineActivitiesViewModel.dispose();
    weatherViewModel.dispose();
    if (_ownsDatabase) _database.close();
    for (final close in _closeHttpClients) {
      close();
    }
  }
}
