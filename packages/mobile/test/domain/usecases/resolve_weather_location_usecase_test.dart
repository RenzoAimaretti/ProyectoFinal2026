import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/domain/models/enums.dart';
import 'package:mobile/domain/models/session.dart';
import 'package:mobile/domain/models/task.dart';
import 'package:mobile/domain/models/weather_reading.dart';
import 'package:mobile/domain/repositories/task_reader.dart';
import 'package:mobile/domain/repositories/weather_repository.dart';
import 'package:mobile/domain/usecases/resolve_weather_location_usecase.dart';

import 'fakes.dart';

class _FakeWeatherRepository implements WeatherRepository {
  String? defaultLot;
  Object? defaultLotError;
  int defaultLotIdCalls = 0;

  @override
  Future<String?> defaultLotId() async {
    defaultLotIdCalls++;
    final error = defaultLotError;
    if (error != null) throw error;
    return defaultLot;
  }

  @override
  Future<WeatherReading?> lastReading() => throw UnimplementedError();

  @override
  Future<WeatherReading> fetchCurrent({
    required double lat,
    required double lon,
  }) => throw UnimplementedError();

  @override
  Future<WeatherReading> fetchForLot({required String lotId}) =>
      throw UnimplementedError();
}

class _ThrowingSessionRepository extends FakeSessionRepository {
  @override
  Future<Session?> current() async => throw Exception('vault unreadable');
}

class _FailingTaskReader extends FakeTaskReader {
  @override
  Stream<List<Task>> watchAssignedTo(String operatorId) =>
      Stream.error(Exception('no tasks table'));
}

class _RecordingTaskReader extends FakeTaskReader {
  final operatorIds = <String>[];

  @override
  Stream<List<Task>> watchAssignedTo(String operatorId) {
    operatorIds.add(operatorId);
    return super.watchAssignedTo(operatorId);
  }
}

Session _session() => Session(
  userId: 'op-1',
  email: 'op@agrolify.test',
  fullName: 'Operario',
  role: UserRole.operario,
  token: 't',
  lastAccessedAt: DateTime(2026, 1, 1),
);

Task _task(String lotId) =>
    Task(lotId: lotId, laborTypeId: 'labor-1', status: TaskStatus.pending);

void main() {
  late FakeSessionRepository sessions;
  late _RecordingTaskReader tasks;
  late _FakeWeatherRepository weather;

  ResolveWeatherLocationUseCase build({
    FakeSessionRepository? sessionRepository,
    TaskReader? taskReader,
  }) => ResolveWeatherLocationUseCase(
    sessionRepository: sessionRepository ?? sessions,
    taskReader: taskReader ?? tasks,
    weatherRepository: weather,
  );

  setUp(() {
    sessions = FakeSessionRepository();
    tasks = _RecordingTaskReader();
    weather = _FakeWeatherRepository()..defaultLot = 'backend-lot';
  });

  test(
    'with no stored session it returns null and never asks the backend',
    () async {
      expect(await build().execute(), isNull);
      expect(weather.defaultLotIdCalls, 0);
    },
  );

  test('uses the lot of the first assigned task that has one', () async {
    await sessions.save(_session());
    tasks
      ..seed(_task(''))
      ..seed(_task('lot-a'))
      ..seed(_task('lot-b'));

    expect(await build().execute(), 'lot-a');
    expect(tasks.operatorIds, ['op-1']);
    expect(weather.defaultLotIdCalls, 0);
  });

  test('without a task lot it falls back to the backend default lot', () async {
    await sessions.save(_session());
    tasks.seed(_task(''));

    expect(await build().execute(), 'backend-lot');
    expect(weather.defaultLotIdCalls, 1);
  });

  test('a session read that fails falls back to the backend', () async {
    expect(
      await build(sessionRepository: _ThrowingSessionRepository()).execute(),
      'backend-lot',
    );
  });

  test('a task read that fails falls back to the backend', () async {
    await sessions.save(_session());

    expect(
      await build(taskReader: _FailingTaskReader()).execute(),
      'backend-lot',
    );
  });

  test('returns null when the backend has no default lot', () async {
    await sessions.save(_session());
    weather.defaultLot = null;

    expect(await build().execute(), isNull);
  });

  test('returns null when the backend call fails', () async {
    await sessions.save(_session());
    weather.defaultLotError = Exception('offline');

    expect(await build().execute(), isNull);
  });
}
