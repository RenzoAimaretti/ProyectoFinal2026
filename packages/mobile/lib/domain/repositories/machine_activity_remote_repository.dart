import '../models/machine_activity.dart';

/// Remote port of the machine activity (push to the backend, CUU08).
///
/// The HTTP adapter sends `{machineId, type, date, liters, receipt, cost,
/// spareParts, usageHours, hectares, observations}` with the backend activity
/// type; the backend takes the company from the token. It throws the sync
/// exceptions on 401/4xx/5xx/network errors.
abstract class MachineActivityRemoteRepository {
  Future<void> push(MachineActivity activity, {required String token});
}
