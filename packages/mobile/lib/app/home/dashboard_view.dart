import 'dart:async';

import 'package:flutter/material.dart';

import '../../core/theme/theme_context.dart';
import '../../domain/models/catalogs.dart';
import '../../domain/models/session.dart';
import '../../domain/models/task.dart';
import '../../domain/models/weather_reading.dart';
import '../../presentation/components/selectors/multi_company_selector.dart';
import '../../presentation/components/status/sync_status_bar.dart';
import '../common/decimal_format.dart';
import '../common/owned_view_model.dart';
import '../machinery/machine_activities_view.dart';
import '../machinery/machine_activities_view_model.dart';
import '../machinery/machine_activity_form_view.dart';
import '../machinery/machine_activity_form_view_model.dart';
import '../machinery/machine_usage_form_view.dart';
import '../machinery/machine_usage_form_view_model.dart';
import '../receptions/reception_form_view.dart';
import '../receptions/reception_form_view_model.dart';
import '../receptions/receptions_view.dart';
import '../receptions/receptions_view_model.dart';
import '../reports/daily_report_form_view.dart';
import '../reports/daily_report_form_view_model.dart';
import '../reports/daily_reports_view.dart';
import '../reports/daily_reports_view_model.dart';
import '../sync/rejected_sync_view.dart';
import '../sync/rejected_sync_view_model.dart';
import '../tasks/tasks_view.dart';
import '../tasks/tasks_view_model.dart';
import 'logout_button.dart';
import 'weather_view_model.dart';

/// Dashboard principal post-login: navegación inferior a los 4 módulos
/// (Tareas, Partes, Recepciones, Maquinaria). Los cuatro módulos están
/// cableados a sus listas y formularios reales (CUU05/06/08).
///
/// Incluye un selector global de firma (post-login) que lista las razones
/// sociales REALES del catálogo (`CompanyReader.watchAll()`). La firma activa
/// es `Session.companyId`; al cambiarla se persiste y se refrescan las listas.
///
/// El parte diario nace de una Tarea (R007): la pestaña "Tareas" (y su FAB)
/// abre el selector de tarea y, al elegir una, el formulario del parte hereda
/// la firma del selector global.
class DashboardView extends StatefulWidget {
  const DashboardView({
    super.key,
    required this.session,
    required this.companies,
    required this.onCompanyChanged,
    required this.pendingSyncCount,
    required this.rejectedSyncCount,
    required this.rejectedSyncViewModel,
    required this.onLogout,
    required this.tasksViewModel,
    required this.dailyReportsViewModel,
    required this.newDailyReportFormViewModel,
    required this.receptionsViewModel,
    required this.newReceptionFormViewModel,
    required this.machineActivitiesViewModel,
    required this.newMachineActivityFormViewModel,
    required this.weatherViewModel,
    required this.newMachineUsageFormViewModel,
    this.online,
  });

  final Session session;

  /// Razones sociales reales (catálogo de firmas) para el selector global.
  final Stream<List<Company>> companies;

  /// Callback al seleccionar otra firma (persiste `Session.companyId` y
  /// refresca las listas).
  final ValueChanged<String> onCompanyChanged;

  /// Cantidad de operaciones pendientes de sincronización (`SyncQueue`).
  final Stream<int> pendingSyncCount;

  /// Records the server rejected (`FAILED` rows): red "N con error" badge.
  final Stream<int> rejectedSyncCount;

  /// Connectivity (`true` = online) for the main-screen status strip (H17).
  /// Optional: without it the strip shows only the sync state.
  final Stream<bool>? online;

  /// "Envíos con error" screen, opened from the red badge.
  final RejectedSyncViewModel rejectedSyncViewModel;

  final Future<void> Function({required bool discardPending}) onLogout;

  final TasksViewModel tasksViewModel;
  final DailyReportsViewModel dailyReportsViewModel;
  final ReceptionsViewModel receptionsViewModel;
  final MachineActivitiesViewModel machineActivitiesViewModel;

  /// Form view model factories: each form screen builds its own view model
  /// when it opens, with the session's current operator and firm, and
  /// disposes it when it closes (H50).
  final DailyReportFormViewModel Function() newDailyReportFormViewModel;
  final ReceptionFormViewModel Function({required String operatorId})
  newReceptionFormViewModel;
  final MachineActivityFormViewModel Function({required String operatorId})
  newMachineActivityFormViewModel;
  final MachineUsageFormViewModel Function({
    required String operatorId,
    String? companyId,
  })
  newMachineUsageFormViewModel;

  /// Tarjeta de clima/viento (spec A12). El cableado vive en `main.dart`.
  final WeatherViewModel weatherViewModel;

  @override
  State<DashboardView> createState() => _DashboardViewState();
}

/// Pestaña principal (Tareas): la única que muestra la tarjeta de clima.
const _homeTabIndex = 0;

/// Below this width the four tab labels do not fit with large text (H85).
const double _narrowScreenWidth = 400;

/// Horizontal page margin, shared with the lists (their 16 px padding).
const _pageMargin = 16.0;

/// The header (firms and weather) never takes more than this share of the
/// body height; on short screens it scrolls and the tab keeps its room (H69).
const _maxHeaderShare = 0.45;

class _DashboardViewState extends State<DashboardView> {
  int _selectedIndex = _homeTabIndex;

  /// Ids of the records the server rejected, one stream per list (H59). Made
  /// once: a stream created in `build` would resubscribe on every rebuild.
  late final Stream<Set<String>> _rejectedReportIds = widget
      .rejectedSyncViewModel
      .watchRejectedRecordIds();
  late final Stream<Set<String>> _rejectedReceptionIds = widget
      .rejectedSyncViewModel
      .watchRejectedRecordIds();
  late final Stream<Set<String>> _rejectedMachineryIds = widget
      .rejectedSyncViewModel
      .watchRejectedRecordIds();

  /// Firm already preselected because it is the only one (H12), so it is
  /// asked for once even if the session takes a frame to reflect it.
  String? _preselectedCompanyId;

  @override
  void initState() {
    super.initState();
    // Cache-first: publica la última lectura local y refresca si hay red.
    unawaited(widget.weatherViewModel.load());
  }

  /// With exactly one firm there is nothing to choose: select it (H12).
  void _preselectSingleCompany(List<Company> companies) {
    if (companies.length != 1 || widget.session.companyId != null) return;
    final id = companies.single.id;
    if (_preselectedCompanyId == id) return;
    _preselectedCompanyId = id;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) widget.onCompanyChanged(id);
    });
  }

  void _showComingSoon() {
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(
        const SnackBar(content: Text('Próximamente')),
      );
  }

  /// Flujo de carga del parte (R007): el parte nace de una tarea. Abre el
  /// selector de TODAS las tareas y, al elegir una, el formulario del parte.
  void _openPartFlow() {
    showTaskPickerSheet(
      context: context,
      viewModel: widget.tasksViewModel,
      onSelected: _openPartForm,
    );
  }

  /// Abre el formulario del parte sobre [task], heredando la firma global.
  void _openPartForm(Task task) {
    final companyId = widget.session.companyId;
    if (companyId == null) {
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(
          const SnackBar(
            content: Text('Seleccioná una firma para cargar el parte'),
          ),
        );
      return;
    }
    final operatorId = widget.session.userId;
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => OwnedViewModel<DailyReportFormViewModel>(
          create: widget.newDailyReportFormViewModel,
          builder: (_, viewModel) => DailyReportFormView(
            viewModel: viewModel,
            task: task,
            companyId: companyId,
            operatorId: operatorId,
          ),
        ),
      ),
    );
  }

  /// Opens "Envíos con error" (records the server rejected).
  void _openRejectedSync() {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => RejectedSyncView(
          viewModel: widget.rejectedSyncViewModel,
        ),
      ),
    );
  }

  void _onFabPressed() {
    if (_selectedIndex == 0) {
      // Tareas: flujo de carga del parte (selección de tarea).
      _openPartFlow();
      return;
    }
    if (_selectedIndex == 1) {
      // Partes: el parte también nace de una tarea.
      _openPartFlow();
      return;
    }
    if (_selectedIndex == 2) {
      final operatorId = widget.session.userId;
      Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) => OwnedViewModel<ReceptionFormViewModel>(
            create: () =>
                widget.newReceptionFormViewModel(operatorId: operatorId),
            builder: (_, viewModel) => ReceptionFormView(viewModel: viewModel),
          ),
        ),
      );
      return;
    }
    if (_selectedIndex == 3) {
      _openMachineryFlow();
      return;
    }
    _showComingSoon();
  }

  /// Maquinaria: el uso en campo se registra sobre una tarea y el combustible,
  /// como compra (ingreso).
  Future<void> _openMachineryFlow() async {
    final destination = await showModalBottomSheet<String>(
      context: context,
      builder: (sheetContext) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(
              leading: const Icon(Icons.assignment_outlined),
              title: const Text('Uso por tarea'),
              subtitle: const Text('Horas y/o hectáreas trabajadas'),
              onTap: () => Navigator.pop(sheetContext, 'usage'),
            ),
            ListTile(
              leading: const Icon(Icons.local_gas_station),
              title: const Text('Combustible'),
              subtitle: const Text('Compra o ingreso de combustible'),
              onTap: () => Navigator.pop(sheetContext, 'activity'),
            ),
          ],
        ),
      ),
    );
    if (destination == null || !mounted) return;
    // Read once, when the form opens: the session of this moment.
    final operatorId = widget.session.userId;
    final companyId = widget.session.companyId;
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => destination == 'usage'
            ? OwnedViewModel<MachineUsageFormViewModel>(
                // Machines of the global firm, every one without a firm.
                create: () => widget.newMachineUsageFormViewModel(
                  operatorId: operatorId,
                  companyId: companyId,
                ),
                builder: (_, viewModel) =>
                    MachineUsageFormView(viewModel: viewModel),
              )
            : OwnedViewModel<MachineActivityFormViewModel>(
                create: () => widget.newMachineActivityFormViewModel(
                  operatorId: operatorId,
                ),
                builder: (_, viewModel) => MachineActivityFormView(
                  viewModel: viewModel,
                  // The fuel cost goes to the global firm (H24).
                  companyId: companyId,
                ),
              ),
      ),
    );
  }

  /// Selector global de firma (post-login). Lista las razones sociales reales
  /// del catálogo y refleja la firma activa de la sesión.
  Widget _buildCompanySelector() {
    return StreamBuilder<List<Company>>(
      stream: widget.companies,
      builder: (context, snapshot) {
        final companies = snapshot.data ?? const <Company>[];
        if (companies.isEmpty) {
          return const SizedBox.shrink();
        }
        _preselectSingleCompany(companies);
        final companyOptions = <CompanyOption>[
          for (var i = 0; i < companies.length; i++)
            _companyOption(companies[i], i),
        ];
        final selectedId = widget.session.companyId;
        return Padding(
          padding: const EdgeInsets.fromLTRB(_pageMargin, 12, _pageMargin, 4),
          child: MultiCompanySelector(
            companies: companyOptions,
            selectedId: selectedId,
            prompt: selectedId == null && companies.length > 1
                ? 'Elegí una firma para empezar'
                : null,
            onSelected: (company) => widget.onCompanyChanged(company.id),
          ),
        );
      },
    );
  }

  /// Tarjeta de clima y viento (spec A12): siempre visible en el dashboard,
  /// arriba del contenido de cada pestaña.
  Widget _buildWeatherCard() {
    return ListenableBuilder(
      listenable: widget.weatherViewModel,
      builder: (context, _) => WeatherCard(
        reading: widget.weatherViewModel.reading,
        isLoading: widget.weatherViewModel.isLoading,
        errorMessage: widget.weatherViewModel.errorMessage,
        infoMessage: widget.weatherViewModel.infoMessage,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: context.colorScheme.surface,
      appBar: AppBar(
        title: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
              Icons.agriculture_rounded,
              color: context.colorScheme.onPrimary,
            ),
            const SizedBox(width: 8),
            const Text(
              'Agrolify',
              style: TextStyle(fontWeight: FontWeight.bold),
            ),
          ],
        ),
        // Only the logout here: the sync badges live in the status strip so
        // they never push the centered title aside (H27).
        actions: [
          LogoutButton(onLogout: widget.onLogout),
          const SizedBox(width: 4),
        ],
      ),
      body: LayoutBuilder(
        builder: (context, constraints) => Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            // Pantalla principal: estado online/offline y sincronización
            // pendiente (vision §5.2.1, H17).
            SyncStatusBar(
              online: widget.online,
              pendingCount: widget.pendingSyncCount,
              rejectedCount: widget.rejectedSyncCount,
              onRejectedTap: _openRejectedSync,
            ),
            ConstrainedBox(
              constraints: BoxConstraints(
                maxHeight: constraints.maxHeight * _maxHeaderShare,
              ),
              child: SingleChildScrollView(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    _buildCompanySelector(),
                    // El clima es contexto de la pantalla principal; en
                    // Partes, Recepciones y Maquinaria solo quitaría espacio
                    // a la lista.
                    if (_selectedIndex == _homeTabIndex) _buildWeatherCard(),
                  ],
                ),
              ),
            ),
            Expanded(
              child: IndexedStack(
                index: _selectedIndex,
                children: [
                  TasksView(
                    viewModel: widget.tasksViewModel,
                    operatorId: widget.session.userId,
                    onLoadTask: _openPartForm,
                  ),
                  DailyReportsView(
                    viewModel: widget.dailyReportsViewModel,
                    rejectedIds: _rejectedReportIds,
                  ),
                  ReceptionsView(
                    viewModel: widget.receptionsViewModel,
                    rejectedIds: _rejectedReceptionIds,
                  ),
                  MachineActivitiesView(
                    viewModel: widget.machineActivitiesViewModel,
                    rejectedIds: _rejectedMachineryIds,
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
      floatingActionButton: FloatingActionButton(
        onPressed: _onFabPressed,
        tooltip: 'Agregar',
        child: const Icon(Icons.add),
      ),
      // "Recepciones" has to fit a quarter of the width in one line: on a
      // narrow screen its label grows less than the system text size (H85).
      bottomNavigationBar: MediaQuery.withClampedTextScaling(
        maxScaleFactor:
            MediaQuery.sizeOf(context).width < _narrowScreenWidth ? 1.1 : 1.3,
        child: NavigationBar(
          selectedIndex: _selectedIndex,
          onDestinationSelected: (index) {
            setState(() => _selectedIndex = index);
          },
          destinations: const [
            NavigationDestination(
              icon: Icon(Icons.assignment_outlined),
              selectedIcon: Icon(Icons.assignment),
              label: 'Tareas',
            ),
            NavigationDestination(
              icon: Icon(Icons.receipt_long_outlined),
              selectedIcon: Icon(Icons.receipt_long),
              label: 'Partes',
            ),
            NavigationDestination(
              icon: Icon(Icons.inventory_2_outlined),
              selectedIcon: Icon(Icons.inventory_2),
              label: 'Recepciones',
            ),
            NavigationDestination(
              icon: Icon(Icons.agriculture_outlined),
              selectedIcon: Icon(Icons.agriculture),
              label: 'Maquinaria',
            ),
          ],
        ),
      ),
    );
  }
}

/// Tarjeta de clima y viento (spec A12): velocidad del viento en nudos,
/// dirección y timestamp de la lectura. Nunca presenta un valor degradado como
/// fresco: si el backend marca `stale`, lo advierte.
class WeatherCard extends StatelessWidget {
  const WeatherCard({
    super.key,
    required this.reading,
    this.isLoading = false,
    this.errorMessage,
    this.infoMessage,
  });

  /// Última lectura conocida (local o remota). `null` = sin datos todavía.
  final WeatherReading? reading;
  final bool isLoading;
  final String? errorMessage;

  /// Neutral note (for example, no server session in demo mode): shown in
  /// the secondary text color, never as an error (H11).
  final String? infoMessage;

  @override
  Widget build(BuildContext context) {
    final current = reading;
    return Container(
      width: double.infinity,
      margin: const EdgeInsets.fromLTRB(_pageMargin, 4, _pageMargin, 8),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: context.palette.surfaceContainer,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: context.colorScheme.outlineVariant),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(
                Icons.cloud_outlined,
                size: 20,
                color: context.colorScheme.primary,
              ),
              const SizedBox(width: 8),
              Text(
                'Clima y viento',
                style: TextStyle(
                  fontWeight: FontWeight.w600,
                  color: context.colorScheme.onSurface,
                ),
              ),
              const Spacer(),
              if (isLoading)
                SizedBox(
                  width: 16,
                  height: 16,
                  child: CircularProgressIndicator(
                    strokeWidth: 2,
                    color: context.colorScheme.primary,
                  ),
                ),
            ],
          ),
          if (current == null)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Text(
                'Sin datos de clima',
                style: TextStyle(color: context.colorScheme.onSurfaceVariant),
              ),
            )
          else ...[
            const SizedBox(height: 8),
            Text(
              '${_oneDecimal(current.temperatureC)} °C',
              style: context.textStyles.headline.copyWith(
                fontWeight: FontWeight.bold,
                color: context.colorScheme.onSurface,
              ),
            ),
            const SizedBox(height: 2),
            Row(
              children: [
                Text(
                  '${_oneDecimal(current.windSpeedKnots)} kn',
                  style: TextStyle(
                    fontWeight: FontWeight.w600,
                    color: context.palette.primaryStrong,
                  ),
                ),
                const SizedBox(width: 12),
                Text(
                  '${current.windDirectionDeg.toStringAsFixed(0)}°',
                  style: TextStyle(color: context.colorScheme.onSurfaceVariant),
                ),
              ],
            ),
            const SizedBox(height: 6),
            Text(
              'Actualizado ${formatWeatherTimestamp(current.fetchedAt)}',
              style: context.textStyles.caption.copyWith(
                color: context.colorScheme.onSurfaceVariant,
              ),
            ),
            if (current.stale)
              Padding(
                padding: const EdgeInsets.only(top: 6),
                child: Text(
                  'Dato desactualizado',
                  style: context.textStyles.caption.copyWith(
                    fontWeight: FontWeight.w600,
                    color: context.palette.warning.color,
                  ),
                ),
              ),
          ],
          if (errorMessage != null)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Text(
                errorMessage!,
                style: context.textStyles.caption.copyWith(
                  color: context.colorScheme.error,
                ),
              ),
            )
          else if (infoMessage != null)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Text(
                infoMessage!,
                style: context.textStyles.caption.copyWith(
                  color: context.colorScheme.onSurfaceVariant,
                ),
              ),
            ),
        ],
      ),
    );
  }
}

/// A weather reading with one decimal, the es-AR way ("18,4", H16).
String _oneDecimal(double value) =>
    formatDecimal(value, minDecimals: 1, maxDecimals: 1);

/// Timestamp de la lectura en hora local, formato `dd/MM HH:mm`.
String formatWeatherTimestamp(DateTime value) {
  final local = value.toLocal();
  String two(int number) => number.toString().padLeft(2, '0');
  return '${two(local.day)}/${two(local.month)} '
      '${two(local.hour)}:${two(local.minute)}';
}

/// Convierte una [Company] de dominio en una opción del selector global,
/// derivando iniciales y un color estable a partir del índice (el tema cicla
/// `AppPalette.companyColors`).
CompanyOption _companyOption(Company company, int index) {
  return CompanyOption(
    id: company.id,
    name: company.name,
    initials: _initials(company.name),
    colorIndex: index,
  );
}

/// Iniciales (máx 2 chars) a partir del nombre: primera letra de las dos
/// primeras palabras; si es una sola palabra, sus dos primeras letras.
String _initials(String name) {
  final words = name
      .trim()
      .split(RegExp(r'\s+'))
      .where((w) => w.isNotEmpty)
      .toList();
  if (words.isEmpty) return '?';
  final first = words.first[0];
  if (words.length == 1) {
    final second = words.first.length > 1 ? words.first[1] : '';
    return (first + second).toUpperCase();
  }
  return (first + words[1][0]).toUpperCase();
}
