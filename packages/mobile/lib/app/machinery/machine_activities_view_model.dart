import 'dart:async';

import 'package:flutter/foundation.dart';

import '../../domain/models/machine_activity.dart';
import '../../domain/models/machine_activity_summary.dart';
import '../../domain/models/machine_history_entry.dart';
import '../../domain/models/maintenance_notice.dart';
import '../../domain/usecases/list_machine_activities_usecase.dart';
import '../../domain/usecases/watch_maintenance_notices_usecase.dart';
import '../../domain/usecases/watch_recent_machine_history_usecase.dart';

/// ViewModel del historial de actividades de maquinaria (CUU08, lista).
///
/// Expone un `Stream<List<MachineActivity>>` alimentado por el `watch` de
/// drift: la vista se refresca sola ante cada insert. Es un [ChangeNotifier]
/// porque la firma activa puede cambiar (selector global post-login) y, al
/// hacerlo, emite un stream nuevo filtrado por esa firma.
class MachineActivitiesViewModel extends ChangeNotifier {
  MachineActivitiesViewModel(
    this._listUseCase,
    this._historyUseCase,
    this._noticesUseCase,
  );

  final ListMachineActivitiesUseCase _listUseCase;
  final WatchRecentMachineHistoryUseCase _historyUseCase;
  final WatchMaintenanceNoticesUseCase _noticesUseCase;

  String? _companyId;

  /// Firma activa (null = sin filtro, se muestran todas las actividades).
  String? get companyId => _companyId;

  /// Actividades de la firma activa (o todas si es null), ordenadas por fecha
  /// descendente.
  Stream<List<MachineActivity>> get activities =>
      _listUseCase.watchByCompany(_companyId);

  /// Actividades con `machineName` resuelto para el listado (D2).
  Stream<List<MachineActivitySummary>> get summaries =>
      _listUseCase.watchSummaries(_companyId);

  /// Historial combinado de los últimos 30 días: actividades y usos ligados a
  /// tarea.
  Stream<List<MachineHistoryEntry>> get history =>
      _historyUseCase.watchByCompany(_companyId);

  /// Machines of the active firm at or near a maintenance limit (R021).
  Stream<List<MaintenanceNotice>> get notices =>
      _noticesUseCase.watchByCompany(_companyId);

  /// Cambia la firma activa y notifica para que la vista resuscriba el stream.
  void setCompany(String? companyId) {
    if (_companyId == companyId) return;
    _companyId = companyId;
    notifyListeners();
  }
}
