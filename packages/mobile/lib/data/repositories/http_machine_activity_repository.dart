import '../../domain/models/machine_activity.dart' as domain;
import '../../domain/repositories/machine_activity_remote_repository.dart';
import '../models/enum_wire_mapper.dart';
import '../services/machine_activity_api_service.dart';

/// HTTP implementation of [MachineActivityRemoteRepository].
///
/// Builds the backend `RegisterMachineActivityInput` with the Spanish activity
/// type and only the non-null fields. The local uuid travels as `id` so a
/// retry after a lost response returns the existing activity instead of a
/// duplicate. `companyId` and the operator are not sent: the backend takes
/// both from the token.
class HttpMachineActivityRepository implements MachineActivityRemoteRepository {
  HttpMachineActivityRepository({MachineActivityApiService? apiService})
      : _ownsService = apiService == null,
        _apiService = apiService ?? MachineActivityApiService();

  final MachineActivityApiService _apiService;
  final bool _ownsService;

  /// Closes the API service when this repository created it.
  void close() {
    if (_ownsService) _apiService.close();
  }

  @override
  Future<void> push(domain.MachineActivity activity, {required String token}) {
    return _apiService.create(
      token: token,
      payload: {
        if (activity.id != null) 'id': activity.id,
        'machineId': activity.machineId,
        'type': machineActivityTypeToWire(activity.type),
        'date': activity.date.toUtc().toIso8601String(),
        if (activity.liters != null) 'liters': activity.liters,
        if (activity.receipt != null) 'receipt': activity.receipt,
        if (activity.cost != null) 'cost': activity.cost,
        if (activity.spareParts != null) 'spareParts': activity.spareParts,
        if (activity.usageHours != null) 'usageHours': activity.usageHours,
        if (activity.hectares != null) 'hectares': activity.hectares,
        if (activity.observations != null)
          'observations': activity.observations,
      },
    );
  }
}
