import 'package:flutter/foundation.dart';

import '../../domain/models/catalogs.dart';
import '../../domain/models/machine_activity.dart';
import '../../domain/repositories/company_reader.dart';
import '../../domain/repositories/machine_reader.dart';
import '../../domain/usecases/register_machine_activity_usecase.dart';

/// ViewModel del formulario de alta de actividad de maquinaria (CUU08).
///
/// Recibe use case + readers por constructor (composition root) y expone los
/// streams de catálogo (máquinas y firmas/razones sociales) que alimentan los
/// selectores. El guardado delega en [RegisterMachineActivityUseCase], que
/// valida por tipo (R018–R021).
class MachineActivityFormViewModel extends ChangeNotifier {
  MachineActivityFormViewModel({
    required RegisterMachineActivityUseCase registerUseCase,
    required MachineReader machineReader,
    required CompanyReader companyReader,
    required String operatorId,
  })  : _registerUseCase = registerUseCase,
        _operatorId = operatorId,
        _machineReader = machineReader,
        _companyReader = companyReader;

  final RegisterMachineActivityUseCase _registerUseCase;
  final MachineReader _machineReader;
  final CompanyReader _companyReader;
  String _operatorId;

  /// Operario de la sesión a cuyo nombre se registra la actividad.
  String get operatorId => _operatorId;

  /// La sesión se restaura de forma asíncrona: el operario se actualiza al
  /// resolverla para no registrar la actividad a nombre de otro usuario.
  void setOperator(String operatorId) {
    if (_operatorId == operatorId) return;
    _operatorId = operatorId;
    notifyListeners();
  }

  // ── Catálogos (streams de drift) ────────────────────────────────────────

  /// Machines of the global firm for the selector; every machine when no firm
  /// is selected. The server rejects an activity on another firm's machine
  /// (H81). Each call opens a new stream: the form keeps the one it opened
  /// (H52).
  Stream<List<Machine>> machinesFor(String? companyId) =>
      companyId == null || companyId.isEmpty
          ? _machineReader.watchAll()
          : _machineReader.watchByCompany(companyId);

  /// Firmas/razones sociales, to show the name of the global firm (R019).
  /// Each read opens a new stream: the form keeps the one it opened (H52).
  Stream<List<Company>> get companies => _companyReader.watchAll();

  // ── Guardado ────────────────────────────────────────────────────────────

  bool _isSaving = false;
  bool get isSaving => _isSaving;

  /// Persiste la actividad (delega las validaciones al use case).
  Future<void> register(MachineActivity activity) async {
    _isSaving = true;
    notifyListeners();
    try {
      await _registerUseCase.execute(activity, operatorId: _operatorId);
    } finally {
      _isSaving = false;
      notifyListeners();
    }
  }
}
