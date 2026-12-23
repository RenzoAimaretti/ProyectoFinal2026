import '../models/machine_service_counter.dart';

/// Local copy of the last downloaded service counters (output port).
abstract interface class MachineServiceCounterRepository {
  Stream<List<MachineServiceCounter>> watchAll();

  /// Stores [counters] and removes every machine that is not in them.
  Future<void> replaceWith(List<MachineServiceCounter> counters);
}
