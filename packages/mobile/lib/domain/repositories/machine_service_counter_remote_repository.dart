import '../models/machine_service_counter.dart';

/// Remote source of the service counters (output port).
///
/// Expected errors: `SyncUnauthorizedException` (401),
/// `SyncPermanentException` (4xx or an invalid response) and
/// `SyncRetriableException` (5xx, 408, 429 or no network).
abstract interface class MachineServiceCounterRemoteRepository {
  /// The machines whose type has at least one maintenance limit.
  Future<List<MachineServiceCounter>> fetch({required String token});
}
