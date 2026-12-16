import 'dart:async';

import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter/material.dart';

import 'app/auth/login_view.dart';
import 'app/auth/login_view_model.dart';
import 'app/home/dashboard_view.dart';
import 'app/home/weather_view_model.dart';
import 'app/machinery/machine_activities_view_model.dart';
import 'app/machinery/machine_activity_form_view_model.dart';
import 'app/machinery/machine_usage_form_view_model.dart';
import 'app/receptions/reception_form_view_model.dart';
import 'app/receptions/receptions_view_model.dart';
import 'app/reports/daily_report_form_view_model.dart';
import 'app/reports/daily_reports_view_model.dart';
import 'app/session/session_controller.dart';
import 'app/sync/rejected_sync_view_model.dart';
import 'app/tasks/tasks_view_model.dart';
import 'core/config/app_locale.dart';
import 'core/theme/app_colors.dart';
import 'core/theme/app_theme.dart';
import 'data/repositories/daily_report_sync_handler.dart';
import 'data/repositories/drift_catalog_readers.dart';
import 'data/repositories/drift_daily_report_repository.dart';
import 'data/repositories/drift_machine_activity_repository.dart';
import 'data/repositories/drift_field_catalog_repository.dart';
import 'data/repositories/drift_machine_usage_repository.dart';
import 'data/repositories/drift_photo_repository.dart';
import 'data/repositories/drift_reception_repository.dart';
import 'data/repositories/drift_rejected_sync_repository.dart';
import 'data/repositories/drift_session_repository.dart';
import 'data/repositories/drift_sync_queue_store.dart';
import 'data/repositories/machine_activity_sync_handler.dart';
import 'data/repositories/machine_usage_sync_handler.dart';
import 'data/repositories/reception_sync_handler.dart';
import 'data/repositories/drift_task_reader.dart';
import 'data/repositories/drift_weather_cache_repository.dart';
import 'data/repositories/flutter_sync_delayer.dart';
import 'data/repositories/http_auth_repository.dart';
import 'data/repositories/http_daily_report_repository.dart';
import 'data/repositories/http_machine_activity_repository.dart';
import 'data/repositories/http_reception_repository.dart';
import 'data/repositories/http_weather_repository.dart';
import 'data/repositories/http_machine_usage_repository.dart';
import 'data/repositories/path_provider_photo_storage_repository.dart';
import 'data/repositories/sync_queue_writer.dart';
import 'data/repositories/token_refresher.dart';
import 'data/services/app_database.dart';
import 'data/services/auth_api_service.dart';
import 'data/repositories/drift_local_data_repository.dart';
import 'data/services/field_catalog_api_service.dart';
import 'data/services/photo_picker_service.dart';
import 'data/services/secure_token_vault.dart';
import 'data/services/weather_api_service.dart';
import 'domain/models/catalogs.dart' as domain;
import 'domain/models/session.dart';
import 'domain/repositories/photo_picker.dart';
import 'domain/repositories/session_repository.dart';
import 'domain/repositories/task_reader.dart';
import 'domain/repositories/token_vault.dart';
import 'domain/repositories/weather_repository.dart';
import 'domain/usecases/add_photo_usecase.dart';
import 'domain/usecases/create_daily_report_usecase.dart';
import 'domain/usecases/create_reception_usecase.dart';
import 'domain/usecases/delete_photo_usecase.dart';
import 'domain/usecases/demo_login_usecase.dart';
import 'domain/usecases/discard_rejected_sync_usecase.dart';
import 'domain/usecases/get_weather_usecase.dart';
import 'domain/usecases/list_assigned_tasks_usecase.dart';
import 'domain/usecases/list_daily_reports_usecase.dart';
import 'domain/usecases/list_machine_activities_usecase.dart';
import 'domain/usecases/list_machine_history_usecase.dart';
import 'domain/usecases/list_receptions_usecase.dart';
import 'domain/usecases/login_usecase.dart';
import 'domain/usecases/logout_usecase.dart';
import 'domain/services/sync_engine.dart';
import 'domain/usecases/register_machine_activity_usecase.dart';
import 'domain/services/outbox_sync_trigger.dart';
import 'domain/usecases/refresh_field_catalog_usecase.dart';
import 'domain/usecases/register_machine_usage_usecase.dart';
import 'domain/usecases/restore_session_usecase.dart';
import 'domain/usecases/retry_rejected_sync_usecase.dart';
import 'domain/usecases/watch_rejected_sync_usecase.dart';
import 'presentation/preview/components_preview_screen.dart';

/// Flag para validación de prototipos (showroom). En `false` (default) muestra
/// el flujo real: login / demo → dashboard. En `true` muestra el showroom de
/// componentes.
const bool kShowDesignSystem = false;

void main() {
  runApp(const MyApp());
}

class MyApp extends StatefulWidget {
  const MyApp({super.key, this.database, this.tokenVault});

  final AppDatabase? database;

  /// Where the session tokens are kept; the platform secure storage when
  /// null (H30).
  final TokenVault? tokenVault;

  @override
  State<MyApp> createState() => _MyAppState();
}

class _MyAppState extends State<MyApp> with WidgetsBindingObserver {
  late final AppDatabase _database;
  late final SessionController _sessionController;
  late final LoginViewModel _loginViewModel;
  late final LogoutUseCase _logoutUseCase;
  late final TasksViewModel _tasksViewModel;
  late final DailyReportsViewModel _dailyReportsViewModel;
  late final DailyReportFormViewModel _dailyReportFormViewModel;
  late final ReceptionsViewModel _receptionsViewModel;
  late final ReceptionFormViewModel _receptionFormViewModel;
  late final MachineActivitiesViewModel _machineActivitiesViewModel;
  late final MachineActivityFormViewModel _machineActivityFormViewModel;
  late final WeatherViewModel _weatherViewModel;
  late final MachineUsageFormViewModel _machineUsageFormViewModel;
  late final RestoreSessionUseCase _restoreSessionUseCase;

  /// Catálogo de campo autenticado (tareas, máquinas y taxonomía del tenant).
  RefreshFieldCatalogUseCase? _refreshFieldCatalogUseCase;

  /// Motor de sincronización (Sprint 2) + gate de conectividad.
  SyncEngine? _syncEngine;
  late final Connectivity _connectivity;
  StreamSubscription<List<ConnectivityResult>>? _connectivitySubscription;

  /// Online state for the dashboard status strip (H17). Created once and
  /// replays the last value, because the dashboard is rebuilt on each login.
  final _onlineController = StreamController<bool>.broadcast();
  bool? _lastOnline;
  late final Stream<bool> _online = Stream<bool>.multi((controller) {
    final last = _lastOnline;
    if (last != null) controller.add(last);
    final sub = _onlineController.stream.listen(controller.add);
    controller.onCancel = sub.cancel;
  });

  void _publishOnline(List<ConnectivityResult> results) {
    final online = results.any((r) => r != ConnectivityResult.none);
    _lastOnline = online;
    _onlineController.add(online);
  }
  StreamSubscription<int>? _outboxTriggerSubscription;

  /// Pendientes de sincronización (badge del dashboard).
  late final Stream<int> _pendingSyncCount;

  /// Records the server rejected: red badge and "Envíos con error" screen.
  late final Stream<int> _rejectedSyncCount;
  late final RejectedSyncViewModel _rejectedSyncViewModel;

  /// Razones sociales reales (catálogo) para el selector global de firma.
  late final Stream<List<domain.Company>> _companies;

  /// Dependencias de fotos (CUU05/06), cableadas aquí para que los formularios
  /// de Phase 7 las consuman. Públicas porque aún no tienen consumidor y el
  /// linter no marca como no usados los campos públicos.
  late final AddPhotoUseCase addPhotoUseCase;
  late final DeletePhotoUseCase deletePhotoUseCase;
  late final PhotoPicker photoPickerService;

  /// Closes the HTTP clients this composition root created (H48).
  final _closeHttpClients = <void Function()>[];

  /// The session on screen; [_sessionController] owns it (H42, H64).
  Session? get _session => _sessionController.session;

  /// true mientras se resuelve la restauración de sesión al arranque (CUU00).
  bool _restoringSession = true;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    // Composition root: AppDatabase singleton → adapters → use cases → VMs.
    // Los widgets NO instancian repositorios ni servicios.
    _database = widget.database ?? AppDatabase();
    final authApiService = AuthApiService();
    _closeHttpClients.add(authApiService.close);
    final authRepository = HttpAuthRepository(apiService: authApiService);
    // Session data in SQLite, its tokens in the Android Keystore-backed
    // secure storage (H30). One instance for the whole app.
    final sessionRepository = DriftSessionRepository(
      _database,
      tokenVault: widget.tokenVault ?? SecureTokenVault(),
    );
    // Single source of the session on screen and of the firm filter (H42):
    // restore, login, firm change and logout all go through it. Closures, so
    // the view models created below are read only when a session arrives.
    _sessionController = SessionController(
      sessionRepository: sessionRepository,
      companyFilters: [
        (companyId) => _dailyReportsViewModel.setCompany(companyId),
        (companyId) => _machineActivitiesViewModel.setCompany(companyId),
        (companyId) => _machineUsageFormViewModel.setCompany(companyId),
      ],
    )..addListener(_onSessionChanged);
    // One refresher for every caller (catalog, sync handlers, weather): its
    // single-flight guard only works if they share it (H37).
    final tokenRefresher = TokenRefresher(authApiService, sessionRepository);

    final loginUseCase = LoginUseCase(authRepository, sessionRepository);
    final demoLoginUseCase = DemoLoginUseCase(
      sessionRepository,
      DriftDemoCatalogSeeder(_database),
    );
    // Fotos (CUU05/06): storage físico, also emptied on logout (H41).
    final photoStorage = PathProviderPhotoStorageRepository();
    _logoutUseCase = LogoutUseCase(
      authRepository,
      sessionRepository,
      DriftLocalDataRepository(_database),
      photoStorage,
    );
    _loginViewModel = LoginViewModel(
      loginUseCase: loginUseCase,
      demoLoginUseCase: demoLoginUseCase,
    );

    // Restauración de sesión (CUU00): si hay sesión local arranca directo en el
    // dashboard; si no, en login. Corre en background para no bloquear el UI.
    _restoreSessionUseCase = RestoreSessionUseCase(sessionRepository);
    unawaited(_restoreSession());

    // Badge "pendientes de sincronización": el stream se construye en data
    // (SyncQueueDao) y se inyecta aquí; el badge solo recibe Stream<int>.
    _pendingSyncCount = _database.syncQueueDao.watchPendingCount();

    // Sync al guardar: una fila nueva en el outbox dispara un ciclo (el gate
    // de `_maybeRunSync` sigue exigiendo token y conectividad).
    _outboxTriggerSubscription = OutboxSyncTrigger(
      queuedRows: _database.syncQueueDao.watchQueuedCount(),
      runSync: _maybeRunSync,
    ).start();

    // Motor de sincronización (Sprint 2): composition root del outbox.
    _setupSyncEngine(sessionRepository, tokenRefresher);

    // Gate/trigger de conectividad: al recuperar señal dispara un ciclo de push
    // y un pull del catálogo. La conectividad es heurística de trigger; la
    // sonda real es el intento HTTP.
    _connectivity = Connectivity();
    unawaited(
      _connectivity.checkConnectivity().then(
        _publishOnline,
        onError: (Object _) {},
      ),
    );
    _connectivitySubscription = _connectivity.onConnectivityChanged.listen(
      (results) {
        _publishOnline(results);
        if (results.any((r) => r != ConnectivityResult.none)) {
          unawaited(_maybeRunSync());
          unawaited(_refreshFieldCatalog());
        }
      },
      onError: (Object _) {
        // Sin plugin de plataforma (tests) o error transitorio: ignorar.
      },
    );

    // Fotos (CUU05/06): persistencia drift + use cases sobre `photoStorage`.
    final photoRepository = DriftPhotoRepository(_database);
    addPhotoUseCase = AddPhotoUseCase(photoRepository, photoStorage);
    deletePhotoUseCase = DeletePhotoUseCase(photoRepository, photoStorage);
    photoPickerService = PhotoPickerService();

    // Server rejections (H28): red badge + list with Reintentar / Descartar.
    // A retry does not change the queue size, so it starts the cycle itself.
    final rejectedSyncRepository = DriftRejectedSyncRepository(_database);
    _rejectedSyncCount = rejectedSyncRepository.watchRejectedCount();
    _rejectedSyncViewModel = RejectedSyncViewModel(
      watchUseCase: WatchRejectedSyncUseCase(rejectedSyncRepository),
      retryUseCase: RetryRejectedSyncUseCase(
        rejectedSyncRepository,
        runSync: _maybeRunSync,
      ),
      discardUseCase: DiscardRejectedSyncUseCase(
        rejectedSyncRepository,
        photoStorage,
      ),
    );

    // Catálogos (readers drift) para los selectores de CUU05/06/08.
    final companyReader = DriftCompanyReader(_database);
    final clientReader = DriftClientReader(_database);
    final lotReader = DriftLotReader(_database);
    final laborTypeReader = DriftLaborTypeReader(_database);
    final inputReader = DriftInputReader(_database);
    final laborTypeCategoryReader = DriftLaborTypeCategoryReader(_database);
    final recipeReader = DriftRecipeReader(_database);
    final machineReader = DriftMachineReader(_database);

    // Tareas (CUU08): lector drift + use case + ViewModel.
    final taskReader = DriftTaskReader(_database);
    final listAssignedTasksUseCase = ListAssignedTasksUseCase(taskReader);
    _tasksViewModel = TasksViewModel(listAssignedTasksUseCase, taskReader);

    // Clima y viento (spec A12): servicio HTTP → cache drift → repositorio →
    // use case → ViewModel. Los widgets NO instancian nada de esto.
    final weatherApiService = WeatherApiService();
    _closeHttpClients.add(weatherApiService.close);
    final weatherCache = DriftWeatherCacheRepository(_database);
    final weatherRepository = HttpWeatherRepository(
      apiService: weatherApiService,
      cache: weatherCache,
      sessionRepository: sessionRepository,
      tokenRefresher: tokenRefresher,
    );
    final getWeatherUseCase = GetWeatherUseCase(weatherRepository);
    _weatherViewModel = WeatherViewModel(
      getWeatherUseCase,
      resolveLocation: () => _resolveWeatherLocation(
        taskReader,
        sessionRepository,
        weatherRepository,
      ),
    );

    // Selector global de firma (post-login): stream de razones sociales reales.
    _companies = companyReader.watchAll();

    // Parte diario (CUU05): repositorio + use cases + ViewModels. El parte
    // hereda lote/labor de la tarea (R007) y la firma del selector global.
    final dailyReportRepository = DriftDailyReportRepository(_database);
    final listDailyReportsUseCase = ListDailyReportsUseCase(dailyReportRepository);
    final createDailyReportUseCase = CreateDailyReportUseCase(
      dailyReportRepository,
      recipeReader,
      taskReader,
    );

    _dailyReportsViewModel = DailyReportsViewModel(listDailyReportsUseCase);
    _dailyReportFormViewModel = DailyReportFormViewModel(
      createUseCase: createDailyReportUseCase,
      inputReader: inputReader,
      lotReader: lotReader,
      laborTypeReader: laborTypeReader,
      laborTypeCategoryReader: laborTypeCategoryReader,
      addPhotoUseCase: addPhotoUseCase,
      photoPickerService: photoPickerService,
    );

    // Recepción de insumos (CUU06): solo lectura en el móvil. El alta sigue
    // disponible; la validación es responsabilidad del web.
    final receptionRepository = DriftReceptionRepository(_database);
    final listReceptionsUseCase = ListReceptionsUseCase(receptionRepository);
    final createReceptionUseCase = CreateReceptionUseCase(receptionRepository);

    _receptionsViewModel = ReceptionsViewModel(listReceptionsUseCase);
    _receptionFormViewModel = ReceptionFormViewModel(
      createUseCase: createReceptionUseCase,
      clientReader: clientReader,
      inputReader: inputReader,
      addPhotoUseCase: addPhotoUseCase,
      photoPickerService: photoPickerService,
      // El operario de la sesión se fija al iniciar; el demo usa su propio id.
      operatorId: _session?.userId ?? 'demo-operario',
    );

    // Actividades de maquinaria (CUU08): repositorio + use cases + ViewModels.
    final machineActivityRepository =
        DriftMachineActivityRepository(_database);
    final listMachineActivitiesUseCase =
        ListMachineActivitiesUseCase(machineActivityRepository);
    final registerMachineActivityUseCase =
        RegisterMachineActivityUseCase(machineActivityRepository);

    final machineUsageRepository = DriftMachineUsageRepository(_database);
    _machineActivitiesViewModel = MachineActivitiesViewModel(
      listMachineActivitiesUseCase,
      ListMachineHistoryUseCase(
        listMachineActivitiesUseCase, machineUsageRepository, machineReader,
      ),
    );
    _machineActivityFormViewModel = MachineActivityFormViewModel(
      registerUseCase: registerMachineActivityUseCase,
      machineReader: machineReader,
      companyReader: companyReader,
      operatorId: _session?.userId ?? 'demo-operario',
    );

    // Uso por tarea (R021): persistencia local + cola MACHINE_USAGE idempotente.
    final registerMachineUsageUseCase = RegisterMachineUsageUseCase(
      machineUsageRepository,
      taskReader,
    );
    _machineUsageFormViewModel = MachineUsageFormViewModel(
      registerUseCase: registerMachineUsageUseCase,
      taskReader: taskReader,
      machineReader: machineReader,
      lotReader: lotReader,
      laborTypeReader: laborTypeReader,
      // El operario de la sesión se fija al iniciar; el demo usa su propio id.
      operatorId: _session?.userId ?? 'demo-operario',
    );

    final fieldCatalogApiService = FieldCatalogApiService();
    _closeHttpClients.add(fieldCatalogApiService.close);
    _refreshFieldCatalogUseCase = RefreshFieldCatalogUseCase(
      source: fieldCatalogApiService,
      store: DriftFieldCatalogRepository(_database),
      sessionRepository: sessionRepository,
      tokenRefresher: tokenRefresher,
    );
  }

  /// Resuelve la ubicación con la que se pide el clima (spec A12).
  ///
  /// El móvil no tiene GPS ni lote seleccionado: se usa el lote de la primera
  /// tarea asignada al operario. Las tareas locales todavía salen del seed demo
  /// (el down-sync de catálogos quedó fuera del Sprint 2), así que sin tareas
  /// se cae al primer lote con coordenadas del backend, igual que el dashboard
  /// web. Si nada resuelve, devuelve `null` y la tarjeta queda con el cache
  /// local.
  Future<WeatherLocation?> _resolveWeatherLocation(
    TaskReader taskReader,
    SessionRepository sessionRepository,
    WeatherRepository weatherRepository,
  ) async {
    try {
      final session = await sessionRepository.current();
      if (session == null) return null;
      final tasks = await taskReader.watchAssignedTo(session.userId).first;
      for (final task in tasks) {
        if (task.lotId.isNotEmpty) {
          return WeatherLocation(lotId: task.lotId);
        }
      }
    } catch (_) {
      // Sin tareas locales o sin plugin de plataforma: probar el backend.
    }
    try {
      final lotId = await weatherRepository.defaultLotId();
      if (lotId != null) return WeatherLocation(lotId: lotId);
    } catch (_) {
      // Sin red o sin sesión: la tarjeta queda con el cache local.
    }
    return null;
  }

  /// Composition root del motor de sincronización (Sprint 2).
  ///
  /// `SyncEngine` es genérico y vive en `domain/`; aquí se cablea el store
  /// drift, el handler concreto `DAILY_REPORT` y el delayer real.
  void _setupSyncEngine(
    DriftSessionRepository sessionRepository,
    TokenRefresher tokenRefresher,
  ) {
    final store = DriftSyncQueueStore(_database);
    final remoteRepository = HttpDailyReportRepository();
    final machineUsageRemote = HttpMachineUsageRepository();
    final receptionRemote = HttpReceptionRepository();
    final machineActivityRemote = HttpMachineActivityRepository();
    _closeHttpClients.addAll([
      remoteRepository.close,
      machineUsageRemote.close,
      receptionRemote.close,
      machineActivityRemote.close,
    ]);
    final dailyReportHandler = DailyReportSyncHandler(
      db: _database,
      remoteRepository: remoteRepository,
      sessionRepository: sessionRepository,
      tokenRefresher: tokenRefresher,
    );
    final machineUsageHandler = MachineUsageSyncHandler(
      db: _database,
      remoteRepository: machineUsageRemote,
      sessionRepository: sessionRepository,
      tokenRefresher: tokenRefresher,
    );
    final receptionHandler = ReceptionSyncHandler(
      db: _database,
      remoteRepository: receptionRemote,
      sessionRepository: sessionRepository,
      tokenRefresher: tokenRefresher,
    );
    final machineActivityHandler = MachineActivitySyncHandler(
      db: _database,
      remoteRepository: machineActivityRemote,
      sessionRepository: sessionRepository,
      tokenRefresher: tokenRefresher,
    );
    _syncEngine = SyncEngine(
      queue: store,
      handlers: {
        SyncEntity.dailyReport: dailyReportHandler,
        SyncEntity.machineUsage: machineUsageHandler,
        SyncEntity.reception: receptionHandler,
        SyncEntity.machineActivity: machineActivityHandler,
      },
      delayer: FlutterSyncDelayer(),
    );
  }

  /// Gate por ciclo: sesión con token no vacío (el demo `''` no dispara) y
  /// conectividad != none. Un fallo de red deja la fila PENDING (spec A5).
  Future<void> _maybeRunSync() async {
    final session = _session;
    if (session == null || session.token.isEmpty) return;
    if (!await _isConnected()) return;
    // Every caller fires this with `unawaited`: an error the engine cannot
    // pin on a row (for example the local database failing) is logged here
    // instead of escaping as an uncaught error. Rows left PROCESSING are
    // recovered at the start of the next cycle (H39).
    try {
      await _syncEngine?.runCycle();
    } catch (e, stack) {
      debugPrint('Sync cycle failed: $e\n$stack');
    }
  }

  Future<bool> _isConnected() async {
    try {
      final results = await _connectivity.checkConnectivity();
      return results.any((r) => r != ConnectivityResult.none);
    } catch (_) {
      // Error de plataforma (tests sin plugin): dejamos que el intento HTTP
      // real decida; asumimos conectado para no bloquear el flujo real.
      return true;
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      unawaited(_maybeRunSync());
      unawaited(_refreshFieldCatalog());
    }
  }

  /// Restaura la sesión local al arranque (CUU00). Al resolver desactiva
  /// `_restoringSession` para que `build` pase de la pantalla de carga a
  /// login (sin sesión) o al dashboard (con sesión).
  Future<void> _restoreSession() async {
    Session? session;
    try {
      session = await _restoreSessionUseCase.execute();
    } catch (e) {
      // The secure storage or the database could not be read (H30): start at
      // login instead of staying on the loading screen.
      debugPrint('Session restore failed: $e');
    }
    if (mounted) {
      if (session != null) {
        _sessionController.adopt(session);
        _receptionFormViewModel.setOperator(session.userId);
        _machineActivityFormViewModel.setOperator(session.userId);
        _machineUsageFormViewModel.setOperator(session.userId);
      }
      setState(() => _restoringSession = false);
    }
    unawaited(_maybeRunSync());
    unawaited(_refreshFieldCatalog());
  }

  /// Pull best-effort del catálogo de campo: una falla de red no bloquea la app,
  /// que sigue operando con lo ya cacheado.
  Future<void> _refreshFieldCatalog() async {
    try {
      await _refreshFieldCatalogUseCase?.execute();
    } catch (e) {
      debugPrint('Actualización de catálogo de campo falló: $e');
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _connectivitySubscription?.cancel();
    _onlineController.close();
    _outboxTriggerSubscription?.cancel();
    _sessionController
      ..removeListener(_onSessionChanged)
      ..dispose();
    _loginViewModel.dispose();
    _dailyReportsViewModel.dispose();
    _machineActivitiesViewModel.dispose();
    _dailyReportFormViewModel.dispose();
    _receptionFormViewModel.dispose();
    _machineActivityFormViewModel.dispose();
    _weatherViewModel.dispose();
    _machineUsageFormViewModel.dispose();
    if (widget.database == null) {
      _database.close();
    }
    for (final close in _closeHttpClients) {
      close();
    }
    super.dispose();
  }

  /// Rebuilds the app when [_sessionController] adopts, changes or drops the
  /// session.
  void _onSessionChanged() {
    if (mounted) setState(() {});
  }

  /// Cambio de firma global (post-login): persiste `Session.companyId` sobre la
  /// sesión guardada (H64) y refresca las listas filtradas por firma (H42).
  /// Persistencia best-effort: no bloquea la UI.
  void _handleFirmChanged(String companyId) {
    unawaited(_changeFirm(companyId));
  }

  Future<void> _changeFirm(String companyId) async {
    try {
      await _sessionController.changeCompany(companyId);
    } catch (e, stack) {
      debugPrint('Firm change failed: $e\n$stack');
    }
  }

  /// Logout (CUU00): con pendientes sin confirmar el use case lanza
  /// `PendingSyncOnLogoutException`, que `LogoutButton` convierte en el aviso
  /// "Descartar y salir".
  Future<void> _handleLogout({required bool discardPending}) async {
    await _logoutUseCase.execute(discardPending: discardPending);
    // La tarjeta de clima no debe mostrarle al próximo usuario la lectura del
    // anterior (el cache local ya lo borró el logout).
    _weatherViewModel.reset();
    // The login form renders empty: no credential of the previous user may
    // remain in its view model (H36).
    _loginViewModel.reset();
    // Drops the session and resets the firm filters for the next user (H42).
    _sessionController.clear();
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Agrolify',
      debugShowCheckedModeBanner: false,
      // Argentine Spanish for Material widgets (date picker, dialogs) (H65).
      locale: appLocale,
      supportedLocales: appSupportedLocales,
      localizationsDelegates: appLocalizationsDelegates,
      theme: AppTheme.lightTheme,
      home: kShowDesignSystem
          ? const ComponentsPreviewScreen()
          : _restoringSession
              ? const _SessionLoadingView()
              : _session != null
                  ? DashboardView(
                      online: _online,
                      session: _session!,
                      companies: _companies,
                      onFirmChanged: _handleFirmChanged,
                      pendingSyncCount: _pendingSyncCount,
                      rejectedSyncCount: _rejectedSyncCount,
                      rejectedSyncViewModel: _rejectedSyncViewModel,
                      onLogout: _handleLogout,
                      tasksViewModel: _tasksViewModel,
                      dailyReportsViewModel: _dailyReportsViewModel,
                      dailyReportFormViewModel: _dailyReportFormViewModel,
                      receptionsViewModel: _receptionsViewModel,
                      receptionFormViewModel: _receptionFormViewModel,
                      machineActivitiesViewModel: _machineActivitiesViewModel,
                      machineActivityFormViewModel: _machineActivityFormViewModel,
                      weatherViewModel: _weatherViewModel,
                      machineUsageFormViewModel: _machineUsageFormViewModel,
                    )
                  : LoginView(
                      viewModel: _loginViewModel,
                      onLoginSuccess: () {
                        final session = _loginViewModel.session;
                        if (session != null) {
                          _sessionController.adopt(session);
                          _receptionFormViewModel.setOperator(session.userId);
                          _machineActivityFormViewModel
                              .setOperator(session.userId);
                          _machineUsageFormViewModel.setOperator(session.userId);
                          unawaited(_maybeRunSync());
                          unawaited(_refreshFieldCatalog());
                        }
                      },
                    ),
    );
  }
}

/// Pantalla de arranque mientras se restaura la sesión local (CUU00). Evita el
/// "flash" del login antes de saber si hay sesión persistida.
class _SessionLoadingView extends StatelessWidget {
  const _SessionLoadingView();

  @override
  Widget build(BuildContext context) {
    return const Scaffold(
      backgroundColor: AppColors.surface,
      body: Center(
        child: CircularProgressIndicator(color: AppColors.primary),
      ),
    );
  }
}
