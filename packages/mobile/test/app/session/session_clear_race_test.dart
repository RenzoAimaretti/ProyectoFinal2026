/// T44 verifier probes: H72 interleavings and H74(b) timeouts on the real
/// drift session repository.
library;

import 'dart:async';
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mobile/data/repositories/drift_session_repository.dart';
import 'package:mobile/data/repositories/token_refresher.dart';
import 'package:mobile/data/services/app_database.dart';
import 'package:mobile/data/services/auth_api_service.dart';
import 'package:mobile/domain/errors.dart';
import 'package:mobile/domain/models/session.dart';

import '../../data/repositories/drift_test_helper.dart';
import '../../session_fakes.dart';

class _Hooked extends DriftSessionRepository {
  _Hooked(super.db, {required super.tokenVault, super.vaultTimeout});
  Future<void> Function()? hook;
  @override
  Future<Session?> current() async {
    final s = await super.current();
    final h = hook;
    if (h != null) {
      hook = null;
      await h();
    }
    return s;
  }
}

Session _s({String user = 'u1', String? ref = 'ref-0', String? firm = 'f-a'}) =>
    Session(
      userId: user,
      email: '$user@e.com',
      fullName: 'U',
      role: 'OPERARIO',
      token: 'tok-$user',
      companyId: firm,
      refreshToken: ref,
      lastAccessedAt: DateTime(2026, 1, 1),
    );

Future<void> _until(bool Function() cond) async {
  for (var i = 0; i < 1000 && !cond(); i++) {
    await Future<void>.delayed(Duration.zero);
  }
  expect(cond(), isTrue, reason: 'condition never met');
}

void main() {
  late AppDatabase db;
  late FakeTokenVault vault;
  late _Hooked repo;
  setUp(() {
    db = createTestDatabase();
    vault = FakeTokenVault();
    repo = _Hooked(
      db,
      tokenVault: vault,
      vaultTimeout: const Duration(milliseconds: 80),
    );
  });
  tearDown(() => db.close());

  /// Answers [status] once [gate] completes; records sent refresh tokens.
  TokenRefresher refresher(
    int status,
    Completer<void> gate,
    List<String> got,
  ) => TokenRefresher(
    AuthApiService(
      baseUrl: 'http://t',
      client: MockClient((r) async {
        got.add((jsonDecode(r.body) as Map)['refreshToken'] as String);
        await gate.future;
        return status == 200
            ? http.Response(
                jsonEncode({'accessToken': 'a-new', 'refreshToken': 'r-new'}),
                200,
              )
            : http.Response(jsonEncode({'message': 'x'}), status);
      }),
    ),
    repo,
  );

  group('H72 interleavings', () {
    for (final status in [401, 400, 403]) {
      test(
        'P1 $status after logout + login of ANOTHER user keeps it',
        () async {
          await repo.save(_s());
          final gate = Completer<void>();
          final got = <String>[];
          final f = refresher(status, gate, got).refreshAccessToken();
          await _until(() => got.isNotEmpty);
          await repo.clear();
          await repo.save(_s(user: 'u2', ref: 'u2-ref'));
          gate.complete();
          await expectLater(f, throwsA(isA<SyncSessionUnavailableException>()));
          final kept = await repo.current();
          expect(kept!.userId, 'u2');
          expect(kept.refreshToken, 'u2-ref');
        },
      );
    }

    test('P2 401 after logout + login of the SAME user keeps it', () async {
      await repo.save(_s());
      final gate = Completer<void>();
      final got = <String>[];
      final f = refresher(401, gate, got).refreshAccessToken();
      await _until(() => got.isNotEmpty);
      await repo.clear();
      await repo.save(_s(ref: 'ref-relogin'));
      gate.complete();
      await expectLater(f, throwsA(isA<SyncSessionUnavailableException>()));
      expect((await repo.current())!.refreshToken, 'ref-relogin');
    });

    test('P3 401 after a firm change still ends that session', () async {
      await repo.save(_s());
      final gate = Completer<void>();
      final got = <String>[];
      final f = refresher(401, gate, got).refreshAccessToken();
      await _until(() => got.isNotEmpty);
      await repo.replaceIfCurrent(
        (s) => s.copyWith(companyId: 'f-b'),
        userId: 'u1',
        refreshToken: 'ref-0',
      );
      gate.complete();
      await expectLater(f, throwsA(isA<SyncPermanentException>()));
      expect(await repo.current(), isNull);
      expect(vault.stored, isNull);
    });

    test(
      'P4 401 after a bare logout: no second clear, closed reported',
      () async {
        await repo.save(_s());
        final gate = Completer<void>();
        final got = <String>[];
        final f = refresher(401, gate, got).refreshAccessToken();
        await _until(() => got.isNotEmpty);
        await repo.clear();
        final deletesAfterLogout = vault.deletes;
        gate.complete();
        await expectLater(f, throwsA(isA<SyncSessionUnavailableException>()));
        expect(vault.deletes, deletesAfterLogout);
      },
    );

    test(
      'P5 no refresh token + login of u2 between read and clear keeps u2',
      () async {
        await repo.save(_s(ref: null));
        repo.hook = () async {
          await repo.clear();
          await repo.save(_s(user: 'u2', ref: 'u2-ref'));
        };
        final got = <String>[];
        await expectLater(
          refresher(
            401,
            Completer<void>()..complete(),
            got,
          ).refreshAccessToken(),
          throwsA(isA<SyncSessionUnavailableException>()),
        );
        expect(got, isEmpty);
        expect((await repo.current())!.userId, 'u2');
      },
    );

    test('P5b no refresh token alone ends the session (permanent)', () async {
      await repo.save(_s(ref: null));
      await expectLater(
        refresher(401, Completer<void>()..complete(), []).refreshAccessToken(),
        throwsA(isA<SyncPermanentException>()),
      );
      expect(await repo.current(), isNull);
    });

    test('P6 no session at all: nothing cleared, unavailable', () async {
      await expectLater(
        refresher(401, Completer<void>()..complete(), []).refreshAccessToken(),
        throwsA(isA<SyncSessionUnavailableException>()),
      );
      expect(vault.deletes, 0);
    });

    test('P7 success after logout + login of u2 keeps u2', () async {
      await repo.save(_s());
      final gate = Completer<void>();
      final got = <String>[];
      final f = refresher(200, gate, got).refreshAccessToken();
      await _until(() => got.isNotEmpty);
      await repo.clear();
      await repo.save(_s(user: 'u2', ref: 'u2-ref'));
      gate.complete();
      await expectLater(f, throwsA(isA<SyncSessionUnavailableException>()));
      expect((await repo.current())!.refreshToken, 'u2-ref');
    });

    test('P8 network timeout (5xx) keeps the session', () async {
      await repo.save(_s());
      await expectLater(
        refresher(503, Completer<void>()..complete(), []).refreshAccessToken(),
        throwsA(isA<SyncRetriableException>()),
      );
      expect((await repo.current())!.refreshToken, 'ref-0');
    });
  });

  group('H74(b) timeouts and late completion', () {
    test('T1 vault read hangs inside clearIfCurrent on 401: not cleared, '
        'unavailable, lock free', () async {
      await repo.save(_s());
      final gate = Completer<void>();
      final got = <String>[];
      final f = refresher(401, gate, got).refreshAccessToken();
      await _until(() => got.isNotEmpty);
      vault.hangingCalls = 1;
      gate.complete();
      await expectLater(f, throwsA(isA<SyncSessionUnavailableException>()));
      expect((await repo.current())!.refreshToken, 'ref-0');
    });

    test('T2 late refresh vault write after logout + login of u2 never '
        'exposes u1 tokens', () async {
      await repo.save(_s());
      final net = Completer<void>()..complete();
      final late = Completer<void>();
      vault
        ..writeStarted = Completer<void>()
        ..writeGate = late;
      final f = refresher(200, net, []).refreshAccessToken();
      await expectLater(f, throwsA(isA<SyncSessionUnavailableException>()));
      await repo.clear();
      await repo.save(_s(user: 'u2', ref: 'u2-ref'));
      late.complete(); // u1's rotated tokens land in the vault now
      await Future<void>.delayed(Duration.zero);
      final now = await repo.current();
      // Must never be u1 (u2 may read as signed out, a documented limit).
      expect(now?.userId, isNot('u1'));
      expect(now?.token, isNot('a-new'));
    });

    test('T3 late login write of u1 after u2 login never exposes u1', () async {
      final late = Completer<void>();
      vault
        ..writeStarted = Completer<void>()
        ..writeGate = late;
      await expectLater(repo.save(_s()), throwsA(isA<TimeoutException>()));
      await repo.save(_s(user: 'u2', ref: 'u2-ref'));
      late.complete();
      await Future<void>.delayed(Duration.zero);
      final now = await repo.current();
      expect(now?.userId, isNot('u1'));
    });

    test('T4 every op queued behind a timed-out op completes', () async {
      await repo.save(_s());
      vault.hangingCalls = 3;
      final ops = [
        repo.current(),
        repo.clearIfCurrent(userId: 'u1', refreshToken: 'ref-0'),
        repo.replaceIfCurrent((s) => s, userId: 'u1', refreshToken: 'ref-0'),
      ];
      for (final op in ops) {
        await expectLater(op, throwsA(isA<TimeoutException>()));
      }
      expect((await repo.current())!.userId, 'u1');
      expect(
        await repo.clearIfCurrent(userId: 'u1', refreshToken: 'ref-0'),
        isTrue,
      );
    });
  });
}
