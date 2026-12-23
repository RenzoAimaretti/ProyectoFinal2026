import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/domain/errors.dart';
import 'package:mobile/domain/models/enums.dart';
import 'package:mobile/domain/models/machine_service_counter.dart';
import 'package:mobile/domain/models/session.dart';
import 'package:mobile/domain/repositories/access_token_refresher.dart';
import 'package:mobile/domain/repositories/machine_service_counter_remote_repository.dart';
import 'package:mobile/domain/usecases/refresh_machine_service_counters_usecase.dart';

import 'fakes.dart';

class _FakeRemote implements MachineServiceCounterRemoteRepository {
  Future<List<MachineServiceCounter>> Function(String token) respond =
      (_) async => [_counter];
  final tokens = <String>[];

  @override
  Future<List<MachineServiceCounter>> fetch({required String token}) {
    tokens.add(token);
    return respond(token);
  }
}

class _FakeRefresher implements AccessTokenRefresher {
  @override
  Future<String> refreshAccessToken() async => 'new-tok';
}

final _counter = MachineServiceCounter(
  machineId: 'm1',
  companyId: 'c1',
  machineName: 'Tractor',
  hours: 230,
  hectares: 0,
  hoursLimit: 250,
  updatedAt: DateTime(2026, 12, 21),
);

Session _session({String token = 'tok', String userId = 'u1'}) => Session(
  userId: userId,
  email: 'a@b.com',
  fullName: 'A B',
  role: UserRole.operario,
  token: token,
  refreshToken: 'refresh',
  lastAccessedAt: DateTime(2026, 1, 1),
);

void main() {
  late FakeSessionRepository sessions;
  late _FakeRemote remote;
  late FakeMachineServiceCounterRepository local;
  late RefreshMachineServiceCountersUseCase sut;

  setUp(() {
    sessions = FakeSessionRepository();
    remote = _FakeRemote();
    local = FakeMachineServiceCounterRepository();
    sut = RefreshMachineServiceCountersUseCase(
      remoteRepository: remote,
      repository: local,
      sessionRepository: sessions,
      tokenRefresher: _FakeRefresher(),
    );
  });

  test('replaces the stored counters with the downloaded ones', () async {
    await sessions.save(_session());

    await sut.execute();

    expect(remote.tokens, ['tok']);
    expect(local.rows, [same(_counter)]);
  });

  test('a session without token (demo) downloads nothing', () async {
    await sessions.save(_session(token: ''));

    await sut.execute();

    expect(remote.tokens, isEmpty);
  });

  test('a 401 renews the token once and tries again', () async {
    await sessions.save(_session());
    remote.respond = (token) async => token == 'tok'
        ? throw const SyncUnauthorizedException('expired')
        : [_counter];

    await sut.execute();

    expect(remote.tokens, ['tok', 'new-tok']);
    expect(local.rows, hasLength(1));
  });

  test('without network the stored counters stay as they were', () async {
    await sessions.save(_session());
    local.rows = [_counter];
    remote.respond = (_) async => throw const SyncRetriableException('offline');

    await expectLater(sut.execute(), throwsA(isA<SyncRetriableException>()));

    expect(local.rows, [same(_counter)]);
  });

  test('a download that ends after the logout is dropped', () async {
    await sessions.save(_session());
    remote.respond = (_) async {
      await sessions.clear();
      return [_counter];
    };

    await sut.execute();

    expect(local.rows, isEmpty);
  });

  test('a download that ends with another user signed in is dropped', () async {
    await sessions.save(_session());
    remote.respond = (_) async {
      await sessions.save(_session(userId: 'u2'));
      return [_counter];
    };

    await sut.execute();

    expect(local.rows, isEmpty);
  });
}
