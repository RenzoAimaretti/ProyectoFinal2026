import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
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
import 'package:mobile/data/services/system_clock.dart';
import 'package:mobile/domain/models/catalogs.dart';
import 'package:mobile/domain/models/session.dart';
import 'package:mobile/domain/models/weather_reading.dart';
import 'package:mobile/domain/models/enums.dart';
import 'package:mobile/domain/models/task.dart';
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
import 'package:mobile/domain/validation/recipe_requirement.dart';
import 'package:mobile/presentation/components/cards/list_item_tile.dart';
import 'package:mobile/presentation/components/empty_state.dart';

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

Session _session({String userId = 'op-1', String? companyId = 'c-1'}) =>
    Session(
  userId: userId,
  email: 'op@firma.com',
  fullName: 'op',
  role: 'OPERARIO',
  token: 'token',
  companyId: companyId,
  lastAccessedAt: DateTime(2026),
);

/// Reception form that records whether its owner disposed it (H50).
class _TrackedReceptionForm extends ReceptionFormViewModel {
  _TrackedReceptionForm({required super.operatorId})
    : super(
        createUseCase: CreateReceptionUseCase(
          FakeReceptionRepository(),
          const SystemClock(),
        ),
        clientReader: FakeClientReader(),
        inputReader: FakeInputReader(),
        addPhotoUseCase: AddPhotoUseCase(
          FakePhotoRepository(),
          FakePhotoStorageRepository(),
        ),
        photoPickerService: FakePhotoPickerService(),
      );

  bool disposed = false;

  @override
  void dispose() {
    disposed = true;
    super.dispose();
  }
}

/// The test font is too wide to tell whether a text fits: this loads the real
/// ones.
Future<void> loadAppFonts() async {
  for (final family in ['Inter', 'Fraunces']) {
    final font = File('assets/fonts/$family-Variable.ttf').readAsBytesSync();
    await (FontLoader(family)
          ..addFont(Future.value(ByteData.sublistView(font))))
        .load();
  }
}

void main() {
  late List<String> companyChanges;

  Future<void> pumpDashboard(
    WidgetTester tester, {
    Session? session,
    int pending = 0,
    int rejected = 0,
    List<Company>? companies,
    Stream<bool>? online,
    Size size = const Size(800, 1280),
    List<Task> tasks = const [],
    ReceptionFormViewModel Function({required String operatorId})?
    newReceptionForm,
    MachineUsageFormViewModel Function({
      required String operatorId,
      String? companyId,
    })?
    newUsageForm,
  }) async {
    final taskReader = FakeTaskReader();
    tasks.forEach(taskReader.seed);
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
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.lightTheme,
        home: DashboardView(
          session: session ?? _session(),
          companies: Stream.value(
            companies ??
                [
                  _company('c-1', 'Agro Norte SA'),
                  _company('c-2', 'Campos del Sur'),
                ],
          ),
          online: online,
          onCompanyChanged: companyChanges.add,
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
          newDailyReportFormViewModel: () => DailyReportFormViewModel(
            createUseCase: CreateDailyReportUseCase(
              reportRepository,
              FakeRecipeReader(),
              taskReader,
              const SystemClock(),
            ),
            inputReader: FakeInputReader(),
            lotReader: FakeLotReader(),
            laborTypeReader: FakeLaborTypeReader(),
            laborTypeCategoryReader: FakeLaborTypeCategoryReader(),
            recipeRequirement: RecipeRequirement(FakeRecipeReader()),
            addPhotoUseCase: addPhoto,
            photoPickerService: photoPicker,
          ),
          receptionsViewModel: ReceptionsViewModel(
            ListReceptionsUseCase(receptionRepository),
          ),
          newReceptionFormViewModel:
              newReceptionForm ??
              (({required String operatorId}) => ReceptionFormViewModel(
                createUseCase: CreateReceptionUseCase(
                  receptionRepository,
                  const SystemClock(),
                ),
                clientReader: FakeClientReader(),
                inputReader: FakeInputReader(),
                addPhotoUseCase: addPhoto,
                photoPickerService: photoPicker,
                operatorId: operatorId,
              )),
          machineActivitiesViewModel: activitiesViewModel,
          newMachineActivityFormViewModel: ({required String operatorId}) =>
              MachineActivityFormViewModel(
                registerUseCase: RegisterMachineActivityUseCase(
                  activityRepository,
                  const SystemClock(),
                ),
                machineReader: machineReader,
                companyReader: companyReader,
                operatorId: operatorId,
              ),
          weatherViewModel: weatherViewModel,
          newMachineUsageFormViewModel:
              newUsageForm ??
              (({required String operatorId, String? companyId}) =>
                  MachineUsageFormViewModel(
                    registerUseCase: RegisterMachineUsageUseCase(
                      usageRepository,
                      taskReader,
                      const SystemClock(),
                    ),
                    taskReader: taskReader,
                    machineReader: machineReader,
                    operatorId: operatorId,
                    companyId: companyId,
                  )),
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

  setUp(() => companyChanges = []);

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

  testWidgets('tapping a firm calls onCompanyChanged with its id', (tester) async {
    await pumpDashboard(tester);

    await tester.tap(find.text('Campos del Sur'));
    await tester.pump();

    expect(companyChanges, ['c-2']);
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

  group('H50 — one view model per form screen', () {
    testWidgets('opening a form twice builds two view models and the first '
        'is disposed when its route pops', (tester) async {
      final created = <_TrackedReceptionForm>[];
      await pumpDashboard(
        tester,
        newReceptionForm: ({required String operatorId}) {
          final form = _TrackedReceptionForm(operatorId: operatorId);
          created.add(form);
          return form;
        },
      );
      await openTab(tester, 'Recepciones');

      await tester.tap(find.byType(FloatingActionButton));
      await tester.pumpAndSettle();
      expect(created, hasLength(1));
      expect(created.first.disposed, isFalse);

      await tester.pageBack();
      await tester.pumpAndSettle();
      expect(created.first.disposed, isTrue);

      await tester.tap(find.byType(FloatingActionButton));
      await tester.pumpAndSettle();
      expect(created, hasLength(2));
      expect(identical(created[0], created[1]), isFalse);
      expect(created[1].disposed, isFalse);
      expect(find.text('Recepción de Insumos'), findsOneWidget);
    });

    testWidgets('a form opened after another user logs in records that '
        'user and the current firm', (tester) async {
      final receptionOperators = <String>[];
      final usageArgs = <(String, String?)>[];
      ReceptionFormViewModel newReception({required String operatorId}) {
        receptionOperators.add(operatorId);
        return _TrackedReceptionForm(operatorId: operatorId);
      }

      MachineUsageFormViewModel newUsage({
        required String operatorId,
        String? companyId,
      }) {
        usageArgs.add((operatorId, companyId));
        final tasks = FakeTaskReader();
        return MachineUsageFormViewModel(
          registerUseCase: RegisterMachineUsageUseCase(
            FakeMachineUsageRepository(),
            tasks,
            const SystemClock(),
          ),
          taskReader: tasks,
          machineReader: FakeMachineReader(),
          operatorId: operatorId,
          companyId: companyId,
        );
      }

      Future<void> openReception() async {
        await openTab(tester, 'Recepciones');
        await tester.tap(find.byType(FloatingActionButton));
        await tester.pumpAndSettle();
        await tester.pageBack();
        await tester.pumpAndSettle();
      }

      Future<void> openUsage() async {
        await openTab(tester, 'Maquinaria');
        await tester.tap(find.byType(FloatingActionButton));
        await tester.pumpAndSettle();
        await tester.tap(find.text('Uso por tarea'));
        await tester.pumpAndSettle();
        await tester.pageBack();
        await tester.pumpAndSettle();
      }

      await pumpDashboard(
        tester,
        session: _session(userId: 'op-1', companyId: 'c-1'),
        newReceptionForm: newReception,
        newUsageForm: newUsage,
      );
      await openReception();
      await openUsage();

      // Same dashboard state, new session: another user with another firm.
      await pumpDashboard(
        tester,
        session: _session(userId: 'op-2', companyId: 'c-2'),
        newReceptionForm: newReception,
        newUsageForm: newUsage,
      );
      await openReception();
      await openUsage();

      expect(receptionOperators, ['op-1', 'op-2']);
      expect(usageArgs, [('op-1', 'c-1'), ('op-2', 'c-2')]);
    });
  });

  testWidgets('the FAB on Maquinaria offers usage or fuel (H83)', (
    tester,
  ) async {
    await pumpDashboard(tester);

    await openTab(tester, 'Maquinaria');
    await tester.tap(find.byType(FloatingActionButton));
    await tester.pumpAndSettle();

    expect(find.text('Uso por tarea'), findsOneWidget);
    expect(find.text('Combustible'), findsOneWidget);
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

  group('T41 — operator UX', () {
    testWidgets('H12: a single firm is preselected', (tester) async {
      await pumpDashboard(
        tester,
        session: _session(companyId: null),
        companies: [_company('c-1', 'Agro Norte SA')],
      );

      expect(companyChanges, ['c-1']);
    });

    testWidgets('H12: with several firms none is preselected and it asks', (
      tester,
    ) async {
      await pumpDashboard(tester, session: _session(companyId: null));

      expect(companyChanges, isEmpty);
      expect(find.text('Elegí una firma para empezar'), findsOneWidget);
    });

    testWidgets('H12: the firm row sits on the page margin and does not move '
        'when a firm is selected', (tester) async {
      await pumpDashboard(tester, session: _session(companyId: null));
      final labelBefore = tester.getTopLeft(find.text('Razón social / Firma'));
      final chipBefore = tester.getTopLeft(find.text('Agro Norte SA'));
      final weatherBefore = tester.getTopLeft(find.text('Clima y viento'));

      await pumpDashboard(tester, session: _session(companyId: 'c-1'));
      final labelAfter = tester.getTopLeft(find.text('Razón social / Firma'));
      final chipAfter = tester.getTopLeft(find.text('Agro Norte SA'));
      final weatherAfter = tester.getTopLeft(find.text('Clima y viento'));

      expect(labelBefore.dx, 16);
      expect(labelAfter, labelBefore);
      expect(chipAfter, chipBefore);
      expect(weatherAfter, weatherBefore);
    });

    testWidgets('H17: shows online and the pending count on the main screen', (
      tester,
    ) async {
      await pumpDashboard(tester, pending: 2, online: Stream.value(true));

      expect(find.text('En línea'), findsOneWidget);
      expect(find.text('2 pendientes'), findsOneWidget);
    });

    testWidgets('H17: shows offline and that nothing is pending', (
      tester,
    ) async {
      await pumpDashboard(tester, online: Stream.value(false));

      expect(find.text('Sin conexión'), findsOneWidget);
      expect(find.text('Todo sincronizado'), findsOneWidget);
    });

    testWidgets('H27: the app bar title stays centered with sync badges', (
      tester,
    ) async {
      await pumpDashboard(
        tester,
        pending: 12,
        rejected: 3,
        size: const Size(420, 1280),
      );

      final title = find.ancestor(
        of: find.text('Agrolify'),
        matching: find.byType(Row),
      );
      expect(tester.getCenter(title.first).dx, closeTo(210, 1));
      expect(find.text('12 pendientes'), findsOneWidget);
      expect(find.text('3 con error'), findsOneWidget);
    });

    testWidgets('H14: the home screen has no "Cargar sobre otra tarea"', (
      tester,
    ) async {
      await pumpDashboard(tester);

      expect(find.text('Cargar sobre otra tarea'), findsNothing);
    });

    testWidgets('H14: the "+" on Tareas still opens "Seleccionar tarea"', (
      tester,
    ) async {
      await pumpDashboard(tester);

      await tester.tap(find.byType(FloatingActionButton));
      await tester.pumpAndSettle();

      expect(find.text('Seleccionar tarea'), findsOneWidget);
    });

    for (final size in const [Size(800, 600), Size(740, 360)]) {
      testWidgets('H69: Tareas fits ${size.width.toInt()}x'
          '${size.height.toInt()} without overflow', (tester) async {
        await pumpDashboard(tester, size: size);

        expect(tester.takeException(), isNull);
        expect(find.text('No tenés tareas asignadas'), findsOneWidget);
      });
    }
  });

  testWidgets('H82: the "+" button has a name for screen readers', (
    tester,
  ) async {
    final semantics = tester.ensureSemantics();
    await pumpDashboard(tester);

    expect(find.byTooltip('Agregar'), findsOneWidget);
    semantics.dispose();
  });

  testWidgets('H85: tab labels stay in one line on a small screen with large '
      'text', (tester) async {
    await loadAppFonts();
    tester.platformDispatcher.textScaleFactorTestValue = 1.3;
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    await pumpDashboard(tester, size: const Size(360, 640));

    Finder label(String text) => find.descendant(
      of: find.byType(NavigationBar),
      matching: find.text(text),
    );
    expect(
      tester.getSize(label('Recepciones')).height,
      tester.getSize(label('Tareas')).height,
    );
  });

  group('H87 — the "+" button covers nothing', () {
    Rect fab(WidgetTester tester) =>
        tester.getRect(find.byType(FloatingActionButton));

    for (final scale in [1.0, 1.3]) {
      testWidgets('no empty-list text on a small screen at $scale text', (
        tester,
      ) async {
        await loadAppFonts();
        tester.platformDispatcher.textScaleFactorTestValue = scale;
        addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
        await pumpDashboard(tester, size: const Size(360, 640));
        await tester.pumpAndSettle();

        for (final tab in ['Tareas', 'Partes', 'Recepciones', 'Maquinaria']) {
          await tester.tap(
            find.descendant(
              of: find.byType(NavigationBar),
              matching: find.text(tab),
            ),
          );
          await tester.pumpAndSettle();

          final texts = find.descendant(
            of: find.byType(EmptyState),
            matching: find.byType(Text),
          );
          expect(texts, findsWidgets, reason: tab);
          for (var i = 0; i < texts.evaluate().length; i++) {
            expect(
              tester.getRect(texts.at(i)).overlaps(fab(tester)),
              isFalse,
              reason: '$tab: ${tester.widget<Text>(texts.at(i)).data}',
            );
          }
        }
      });
    }

    testWidgets('nor the last row once the list is scrolled to its end', (
      tester,
    ) async {
      await pumpDashboard(
        tester,
        tasks: [
          for (var i = 0; i < 20; i++)
            Task(
              id: 'task-$i',
              lotId: 'lot-$i',
              laborTypeId: 'labor-1',
              status: TaskStatus.pending,
              lotName: 'Lote $i',
              laborTypeName: 'Siembra',
            ),
        ],
      );
      await tester.pumpAndSettle();

      await tester.drag(find.byType(ListItemTile).first, const Offset(0, -5000));
      await tester.pumpAndSettle();

      expect(
        tester.getRect(find.byType(ListItemTile).last).overlaps(fab(tester)),
        isFalse,
      );
    });
  });
}
