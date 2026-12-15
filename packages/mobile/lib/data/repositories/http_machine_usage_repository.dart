import '../../domain/models/machine_usage.dart' as domain;
import '../../domain/repositories/machine_usage_remote_repository.dart';
import '../services/machine_usage_api_service.dart';

/// Implementación HTTP del puerto [MachineUsageRemoteRepository].
///
/// Builds the backend payload `{id, machineId, taskId, operatorId, usageHours,
/// hectares, workDate, observations}` with only the non-null optional fields;
/// the local UUID travels as `id` so a retry does not duplicate hours.
class HttpMachineUsageRepository implements MachineUsageRemoteRepository {
  HttpMachineUsageRepository({MachineUsageApiService? apiService})
      : _ownsService = apiService == null,
        _apiService = apiService ?? MachineUsageApiService();

  final MachineUsageApiService _apiService;
  final bool _ownsService;

  @override
  Future<void> push(domain.MachineUsage usage, {required String token}) {
    return _apiService.create(token: token, payload: _payload(usage));
  }

  /// Closes the API service when this repository created it.
  void close() {
    if (_ownsService) _apiService.close();
  }

  Map<String, dynamic> _payload(domain.MachineUsage usage) {
    return {
      'id': usage.id,
      'machineId': usage.machineId,
      'taskId': usage.taskId,
      'operatorId': usage.operatorId,
      if (usage.usageHours != null) 'usageHours': usage.usageHours,
      if (usage.hectares != null) 'hectares': usage.hectares,
      'workDate': _dateOnly(usage.workDate),
      if (usage.observations != null) 'observations': usage.observations,
    };
  }

  /// Fecha de trabajo sin hora: la actividad ocurrió ese día en el campo.
  /// Se normaliza a UTC para que el día no se corra al cruzar zonas horarias.
  String _dateOnly(DateTime date) {
    final utc = date.toUtc();
    final month = utc.month.toString().padLeft(2, '0');
    final day = utc.day.toString().padLeft(2, '0');
    return '${utc.year}-$month-$day';
  }
}
