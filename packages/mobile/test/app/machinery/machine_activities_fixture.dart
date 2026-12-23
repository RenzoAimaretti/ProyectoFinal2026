import 'package:mobile/app/machinery/machine_activities_view_model.dart';
import 'package:mobile/domain/repositories/machine_activity_repository.dart';
import 'package:mobile/domain/repositories/machine_reader.dart';
import 'package:mobile/domain/repositories/machine_usage_repository.dart';
import 'package:mobile/domain/usecases/list_machine_activities_usecase.dart';
import 'package:mobile/domain/usecases/list_machine_history_usecase.dart';
import 'package:mobile/domain/usecases/watch_maintenance_notices_usecase.dart';
import 'package:mobile/domain/usecases/watch_recent_machine_history_usecase.dart';

import '../../clock_fakes.dart';
import '../../domain/usecases/fakes.dart';

/// The Maquinaria view model over fakes, with [today] as the current date.
MachineActivitiesViewModel buildMachineActivitiesViewModel({
  required MachineActivityRepository activities,
  required MachineUsageRepository usages,
  required MachineReader machines,
  FakeMachineServiceCounterRepository? counters,
  FakeUnsentRecordReader? unsent,
  DateTime? today,
}) {
  final list = ListMachineActivitiesUseCase(activities);
  final unsentReader = unsent ?? FakeUnsentRecordReader();
  return MachineActivitiesViewModel(
    list,
    WatchRecentMachineHistoryUseCase(
      ListMachineHistoryUseCase(list, usages, machines),
      unsentReader,
      FixedClock(today ?? DateTime(2026, 6, 20)),
    ),
    WatchMaintenanceNoticesUseCase(
      counters ?? FakeMachineServiceCounterRepository(),
      usages,
      unsentReader,
    ),
  );
}
