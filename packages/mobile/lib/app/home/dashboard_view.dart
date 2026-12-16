import 'dart:async';

import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';
import '../../domain/models/catalogs.dart';
import '../../domain/models/session.dart';
import '../../domain/models/task.dart';
import '../../domain/models/weather_reading.dart';
import '../../presentation/components/selectors/multi_firma_selector.dart';
import '../../presentation/components/status/sync_status_bar.dart';
import '../common/decimal_format.dart';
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
    required this.onFirmChanged,
    required this.pendingSyncCount,
    required this.rejectedSyncCount,
    required this.rejectedSyncViewModel,
    required this.onLogout,
    required this.tasksViewModel,
    required this.dailyReportsViewModel,
    required this.dailyReportFormViewModel,
    required this.receptionsViewModel,
    required this.receptionFormViewModel,
    required this.machineActivitiesViewModel,
    required this.machineActivityFormViewModel,
    required this.weatherViewModel,
    required this.machineUsageFormViewModel,
    this.online,
  });

  final Session session;

  /// Razones sociales reales (catálogo de firmas) para el selector global.
  final Stream<List<Company>> companies;

  /// Callback al seleccionar otra firma (persiste `Session.companyId` y
  /// refresca las listas).
  final ValueChanged<String> onFirmChanged;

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
  final DailyReportFormViewModel dailyReportFormViewModel;
  final ReceptionsViewModel receptionsViewModel;
  final ReceptionFormViewModel receptionFormViewModel;
  final MachineActivitiesViewModel machineActivitiesViewModel;
  final MachineActivityFormViewModel machineActivityFormViewModel;
  final MachineUsageFormViewModel machineUsageFormViewModel;

  /// Tarjeta de clima/viento (spec A12). El cableado vive en `main.dart`.
  final WeatherViewModel weatherViewModel;

  @override
  State<DashboardView> createState() => _DashboardViewState();
}

/// Pestaña principal (Tareas): la única que muestra la tarjeta de clima.
const _homeTabIndex = 0;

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
  String? _preselectedFirmId;

  @override
  void initState() {
    super.initState();
    // Cache-first: publica la última lectura local y refresca si hay red.
    unawaited(widget.weatherViewModel.load());
  }

  /// With exactly one firm there is nothing to choose: select it (H12).
  void _preselectSingleFirm(List<Company> companies) {
    if (companies.length != 1 || widget.session.companyId != null) return;
    final id = companies.single.id;
    if (_preselectedFirmId == id) return;
    _preselectedFirmId = id;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) widget.onFirmChanged(id);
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
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => DailyReportFormView(
          viewModel: widget.dailyReportFormViewModel,
          task: task,
          companyId: companyId,
          operatorId: widget.session.userId,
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
      Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) => ReceptionFormView(
            viewModel: widget.receptionFormViewModel,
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

  /// Maquinaria: el uso en campo se registra sobre una tarea; el combustible se
  /// registra como compra (ingreso) y los mantenimientos como gasto.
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
              title: const Text('Combustible o mantenimiento'),
              subtitle: const Text('Compra/ingreso de combustible y gastos'),
              onTap: () => Navigator.pop(sheetContext, 'activity'),
            ),
          ],
        ),
      ),
    );
    if (destination == null || !mounted) return;
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => destination == 'usage'
            ? MachineUsageFormView(
                viewModel: widget.machineUsageFormViewModel,
              )
            : MachineActivityFormView(
                viewModel: widget.machineActivityFormViewModel,
                // Fuel and maintenance cost go to the global firm (H24).
                companyId: widget.session.companyId,
              ),
      ),
    );
  }

  /// Selector global de firma (post-login). Lista las razones sociales reales
  /// del catálogo y refleja la firma activa de la sesión.
  Widget _buildFirmSelector() {
    return StreamBuilder<List<Company>>(
      stream: widget.companies,
      builder: (context, snapshot) {
        final companies = snapshot.data ?? const <Company>[];
        if (companies.isEmpty) {
          return const SizedBox.shrink();
        }
        _preselectSingleFirm(companies);
        final razones = <FirmaRazonSocial>[
          for (var i = 0; i < companies.length; i++)
            _firmaFromCompany(companies[i], i),
        ];
        final selectedId = widget.session.companyId;
        return Padding(
          padding: const EdgeInsets.fromLTRB(_pageMargin, 12, _pageMargin, 4),
          child: MultiFirmaSelector(
            razonesSociales: razones,
            selectedId: selectedId,
            prompt: selectedId == null && companies.length > 1
                ? 'Elegí una firma para empezar'
                : null,
            onSelected: (firma) => widget.onFirmChanged(firma.id),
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
      backgroundColor: AppColors.surface,
      appBar: AppBar(
        title: const Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.agriculture_rounded, color: AppColors.onPrimary),
            SizedBox(width: 8),
            Text('Agrolify', style: TextStyle(fontWeight: FontWeight.bold)),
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
                    _buildFirmSelector(),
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
        child: const Icon(Icons.add),
      ),
      bottomNavigationBar: NavigationBar(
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
        color: AppColors.surfaceContainer,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: AppColors.outlineVariant),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(
                Icons.cloud_outlined,
                size: 20,
                color: AppColors.primary,
              ),
              const SizedBox(width: 8),
              const Text(
                'Clima y viento',
                style: TextStyle(
                  fontWeight: FontWeight.w600,
                  color: AppColors.onSurface,
                ),
              ),
              const Spacer(),
              if (isLoading)
                const SizedBox(
                  width: 16,
                  height: 16,
                  child: CircularProgressIndicator(
                    strokeWidth: 2,
                    color: AppColors.primary,
                  ),
                ),
            ],
          ),
          if (current == null)
            const Padding(
              padding: EdgeInsets.only(top: 8),
              child: Text(
                'Sin datos de clima',
                style: TextStyle(color: AppColors.onSurfaceVariant),
              ),
            )
          else ...[
            const SizedBox(height: 8),
            Text(
              '${_oneDecimal(current.temperatureC)} °C',
              style: const TextStyle(
                fontSize: 24,
                fontWeight: FontWeight.bold,
                color: AppColors.onSurface,
              ),
            ),
            const SizedBox(height: 2),
            Row(
              children: [
                Text(
                  '${_oneDecimal(current.windSpeedKnots)} kn',
                  style: const TextStyle(
                    fontWeight: FontWeight.w600,
                    color: AppColors.primaryDark,
                  ),
                ),
                const SizedBox(width: 12),
                Text(
                  '${current.windDirectionDeg.toStringAsFixed(0)}°',
                  style: const TextStyle(color: AppColors.onSurfaceVariant),
                ),
              ],
            ),
            const SizedBox(height: 6),
            Text(
              'Actualizado ${formatWeatherTimestamp(current.fetchedAt)}',
              style: const TextStyle(
                fontSize: 12,
                color: AppColors.onSurfaceVariant,
              ),
            ),
            if (current.stale)
              const Padding(
                padding: EdgeInsets.only(top: 6),
                child: Text(
                  'Dato desactualizado',
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                    color: AppColors.pending,
                  ),
                ),
              ),
          ],
          if (errorMessage != null)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Text(
                errorMessage!,
                style: const TextStyle(fontSize: 12, color: AppColors.offline),
              ),
            )
          else if (infoMessage != null)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Text(
                infoMessage!,
                style: const TextStyle(
                  fontSize: 12,
                  color: AppColors.onSurfaceVariant,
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

/// Paleta de colores de avatar para el selector global de firmas (ciclada por
/// índice para dar identidad visual sin hardcodear por firma).
const List<Color> _firmColors = [
  Color(0xFF2E6F40),
  Color(0xFF795548),
  Color(0xFF0288D1),
  Color(0xFF6A1B9A),
  Color(0xFFB26500),
];

/// Convierte una [Company] de dominio en una opción del selector global,
/// derivando iniciales y un color estable a partir del nombre/índice.
FirmaRazonSocial _firmaFromCompany(Company company, int index) {
  return FirmaRazonSocial(
    id: company.id,
    name: company.name,
    initials: _initials(company.name),
    color: _firmColors[index % _firmColors.length],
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
