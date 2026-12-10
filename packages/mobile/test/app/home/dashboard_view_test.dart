import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/app/home/dashboard_view.dart';
import 'package:mobile/app/home/weather_view_model.dart';
import 'package:mobile/app/machinery/machine_activities_view_model.dart';
import 'package:mobile/app/machinery/machine_activity_form_view_model.dart';
import 'package:mobile/app/machinery/machine_usage_form_view_model.dart';
import 'package:mobile/app/receptions/reception_form_view_model.dart';
import 'package:mobile/app/receptions/receptions_view_model.dart';
import 'package:mobile/app/reports/daily_report_form_view_model.dart';
import 'package:mobile/app/reports/daily_reports_view_model.dart';
import 'package:mobile/app/sync/rejected_sync_view_model.dart';
import 'package:mobile/app/tasks/tasks_view_model.dart';
import 'package:mobile/core/theme/app_theme.dart';
import 'package:mobile/domain/models/catalogs.dart';
import 'package:mobile/domain/models/session.dart';
import 'package:mobile/domain/models/weather_reading.dart';
import 'package:mobile/domain/repositories/weather_repository.dart';
import 'package:mobile/domain/usecases/add_photo_usecase.dart';
import 'package:mobile/domain/usecases/create_daily_report_usecase.dart';
import 'package:mobile/domain/usecases/create_reception_usecase.dart';
import 'package:mobile/domain/usecases/discard_rejected_sync_usecase.dart';
import 'package:mobile/domain/usecases/get_weather_usecase.dart';
import 'package:mobile/domain/usecases/list_assigned_tasks_usecase.dart';
import 'package:mobile/domain/usecases/list_daily_reports_usecase.dart';
import 'package:mobile/domain/usecases/list_machine_activities_usecase.dart';
import 'package:mobile/domain/usecases/list_machine_history_usecase.dart';
import 'package:mobile/domain/usecases/list_receptions_usecase.dart';
import 'package:mobile/domain/usecases/register_machine_activity_usecase.dart';
import 'package:mobile/domain/usecases/register_machine_usage_usecase.dart';
import 'package:mobile/domain/usecases/retry_rejected_sync_usecase.dart';
import 'package:mobile/domain/usecases/watch_rejected_sync_usecase.dart';

import '../../domain/usecases/fakes.dart';

/// H57 — `DashboardView` with the real view models over hand-written fakes.
class _NoWeatherRepository implements WeatherRepository {
  @override
  Future<WeatherReading?> lastReading() async => null;

  @override
  Future<WeatherReading> fetchCurrent({
    required double lat,
    required double lon,
  }) => throw UnimplementedError();

  @override
  Future<WeatherReading> fetchForLot({required String lotId}) =>
      throw UnimplementedError();

  @override
  Future<String?> defaultLotId() async => null;
}

Company _company(String id, String name) => Company(
  id: id,
  name: name,
  cuit: '30-00000000-0',
  active: true,
  createdAt: DateTime(2026),
  updatedAt: DateTime(2026),
  version: 1,
  deleted: false,
);

Session _session({String? companyId = 'c-1'}) => Session(
  userId: 'op-1',
  email: 'op@firma.com',
  fullName: 'op',
  role: 'OPERARIO',
  token: 'token',
  companyId: companyId,
  lastAccessedAt: DateTime(2026),
);

void main() {
  late List<String> firmChanges;

  Future<void> pumpDashboard(
    WidgetTester tester, {
    Session? session,
    int pending = 0,
    int rejected = 0,
  }) async {
    final taskReader = FakeTaskReader();
    final reportRepository = FakeDailyReportRepository();
    final receptionRepository = FakeReceptionRepository();
    final activityRepository = FakeMachineActivityRepository();
    final usageRepository = FakeMachineUsageRepository();
    final machineReader = FakeMachineReader();
    final companyReader = FakeCompanyReader();
    final rejectedRepository = FakeRejectedSyncRepository();
    final photoPicker = FakePhotoPickerService();
    final addPhoto = AddPhotoUseCase(
      FakePhotoRepository(),
      FakePhotoStorageRepository(),
    );
    final listActivities = ListMachineActivitiesUseCase(activityRepository);

    final activitiesViewModel = MachineActivitiesViewModel(
      listActivities,
      ListMachineHistoryUseCase(listActivities, usageRepository, machineReader),
    );
    final dailyReportsViewModel = DailyReportsViewModel(
      ListDailyReportsUseCase(reportRepository),
    );
    final weatherViewModel = WeatherViewModel(
      GetWeatherUseCase(_NoWeatherRepository()),
    );
    addTearDown(activitiesViewModel.dispose);
    addTearDown(dailyReportsViewModel.dispose);
    addTearDown(weatherViewModel.dispose);

    // Taller than the default 800x600 surface: the dashboard stacks firms,
    // weather and a list. Kept 800 wide because the test font's square
    // glyphs overflow buttons on phone widths.
    tester.view.physicalSize = const Size(800, 1280);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.lightTheme,
        home: DashboardView(
          session: session ?? _session(),
          companies: Stream.value([
            _company('c-1', 'Agro Norte SA'),
            _company('c-2', 'Campos del Sur'),
          ]),
          onFirmChanged: firmChanges.add,
          pendingSyncCount: Stream.value(pending),
          rejectedSyncCount: Stream.value(rejected),
          rejectedSyncViewModel: RejectedSyncViewModel(
            watchUseCase: WatchRejectedSyncUseCase(rejectedRepository),
            retryUseCase: RetryRejectedSyncUseCase(
              rejectedRepository,
              runSync: () async {},
            ),
            discardUseCase: DiscardRejectedSyncUseCase(
              rejectedRepository,
              FakePhotoStorageRepository(),
            ),
          ),
          onLogout: ({required bool discardPending}) async {},
          tasksViewModel: TasksViewModel(
            ListAssignedTasksUseCase(taskReader),
            taskReader,
          ),
          dailyReportsViewModel: dailyReportsViewModel,
          dailyReportFormViewModel: DailyReportFormViewModel(
            createUseCase: CreateDailyReportUseCase(
              reportRepository,
              FakeRecipeReader(),
              taskReader,
            ),
            inputReader: FakeInputReader(),
            lotReader: FakeLotReader(),
            laborTypeReader: FakeLaborTypeReader(),
            laborTypeCategoryReader: FakeLaborTypeCategoryReader(),
            addPhotoUseCase: addPhoto,
            photoPickerService: photoPicker,
          ),
          receptionsViewModel: ReceptionsViewModel(
            ListReceptionsUseCase(receptionRepository),
          ),
          receptionFormViewModel: ReceptionFormViewModel(
            createUseCase: CreateReceptionUseCase(receptionRepository),
            clientReader: FakeClientReader(),
            inputReader: FakeInputReader(),
            addPhotoUseCase: addPhoto,
            photoPickerService: photoPicker,
            operatorId: 'op-1',
          ),
          machineActivitiesViewModel: activitiesViewModel,
          machineActivityFormViewModel: MachineActivityFormViewModel(
            registerUseCase: RegisterMachineActivityUseCase(activityRepository),
            machineReader: machineReader,
            companyReader: companyReader,
            operatorId: 'op-1',
          ),
          weatherViewModel: weatherViewModel,
          machineUsageFormViewModel: MachineUsageFormViewModel(
            registerUseCase: RegisterMachineUsageUseCase(
              usageRepository,
              taskReader,
            ),
            taskReader: taskReader,
            machineReader: machineReader,
            operatorId: 'op-1',
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
  }

  Finder navDestination(String label) => find.descendant(
    of: find.byType(NavigationBar),
    matching: find.text(label),
  );

  Future<void> openTab(WidgetTester tester, String label) async {
    await tester.tap(navDestination(label));
    await tester.pumpAndSettle();
  }

  setUp(() => firmChanges = []);

  testWidgets('renders the app bar, firms, weather and the Tareas tab', (
    tester,
  ) async {
    await pumpDashboard(tester);

    expect(find.text('Agrolify'), findsOneWidget);
    expect(find.byTooltip('Cerrar sesión'), findsOneWidget);
    for (final label in ['Tareas', 'Partes', 'Recepciones', 'Maquinaria']) {
      expect(navDestination(label), findsOneWidget);
    }
    expect(find.text('Razón social / Firma'), findsOneWidget);
    expect(find.text('Agro Norte SA'), findsOneWidget);
    expect(find.text('Campos del Sur'), findsOneWidget);
    expect(find.text('Clima y viento'), findsOneWidget);
    expect(find.text('Sin datos de clima'), findsOneWidget);
    expect(find.text('No tenés tareas asignadas'), findsOneWidget);
  });

  testWidgets('shows the pending and rejected sync badges', (tester) async {
    await pumpDashboard(tester, pending: 2, rejected: 1);

    expect(find.text('2 pendientes'), findsOneWidget);
    expect(find.text('1 con error'), findsOneWidget);
  });

  testWidgets('with nothing to sync shows no badges', (tester) async {
    await pumpDashboard(tester);

    expect(find.textContaining('pendiente'), findsNothing);
    expect(find.textContaining('con error'), findsNothing);
  });

  testWidgets('switching tabs shows each module; weather only on Tareas', (
    tester,
  ) async {
    await pumpDashboard(tester);

    await openTab(tester, 'Partes');
    expect(find.text('Aún no hay partes diarios'), findsOneWidget);
    expect(find.text('No tenés tareas asignadas'), findsNothing);
    expect(find.text('Clima y viento'), findsNothing);

    await openTab(tester, 'Recepciones');
    expect(find.text('Aún no hay recepciones'), findsOneWidget);
    expect(find.text('Aún no hay partes diarios'), findsNothing);

    await openTab(tester, 'Maquinaria');
    expect(find.text('Aún no hay actividades de maquinaria'), findsOneWidget);

    await openTab(tester, 'Tareas');
    expect(find.text('No tenés tareas asignadas'), findsOneWidget);
    expect(find.text('Clima y viento'), findsOneWidget);
  });

  testWidgets('tapping a firm calls onFirmChanged with its id', (tester) async {
    await pumpDashboard(tester);

    await tester.tap(find.text('Campos del Sur'));
    await tester.pump();

    expect(firmChanges, ['c-2']);
  });

  testWidgets('the FAB on Recepciones opens the reception form', (
    tester,
  ) async {
    await pumpDashboard(tester);

    await openTab(tester, 'Recepciones');
    await tester.tap(find.byType(FloatingActionButton));
    await tester.pumpAndSettle();

    expect(find.text('Recepción de Insumos'), findsOneWidget);
  });

  testWidgets('the FAB on Maquinaria offers usage or fuel/maintenance', (
    tester,
  ) async {
    await pumpDashboard(tester);

    await openTab(tester, 'Maquinaria');
    await tester.tap(find.byType(FloatingActionButton));
    await tester.pumpAndSettle();

    expect(find.text('Uso por tarea'), findsOneWidget);
    expect(find.text('Combustible o mantenimiento'), findsOneWidget);
  });

  testWidgets('the red badge opens the rejected records screen', (
    tester,
  ) async {
    await pumpDashboard(tester, rejected: 1);

    await tester.tap(find.text('1 con error'));
    // The fake rejected stream has not emitted, so the screen keeps its
    // spinner: pump past the route transition instead of settling.
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));

    expect(find.text('Envíos con error'), findsOneWidget);
  });
}
