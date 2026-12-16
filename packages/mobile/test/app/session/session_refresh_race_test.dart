/// Token refresh and firm change racing on the real drift repository
/// (H64, H66), from the T26/T27 verifier probes.
library;

import 'dart:async';
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mobile/app/session/session_controller.dart';
import 'package:mobile/data/repositories/drift_session_repository.dart';
import 'package:mobile/data/repositories/token_refresher.dart';
import 'package:mobile/data/services/app_database.dart';
import 'package:mobile/data/services/auth_api_service.dart';
import 'package:mobile/domain/models/session.dart';

import '../../data/repositories/drift_test_helper.dart';
import '../../session_fakes.dart';

/// Real drift repository; [hook] runs once, after the next `current()` read,
/// before the read is returned, to make the caller act on a stale read.
class _Hooked extends DriftSessionRepository {
  _Hooked(super.db, {required super.tokenVault});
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

Session _seed({
  String user = 'u1',
  String ref = 'old-ref',
  String? firm = 'firm-a',
}) => Session(
  userId: user,
  email: '$user@e.com',
  fullName: 'U',
  role: 'OPERARIO',
  token: 'old-token',
  companyId: firm,
  refreshToken: ref,
  lastAccessedAt: DateTime(2026, 1, 1),
);

MockClient _rotating(List<String> received, {Completer<void>? gate}) {
  var issued = 0;
  return MockClient((request) async {
    final sent = (jsonDecode(request.body) as Map)['refreshToken'] as String;
    if (received.contains(sent)) {
      received.add(sent);
      return http.Response(jsonEncode({'message': 'revoked'}), 401);
    }
    received.add(sent);
    if (gate != null) await gate.future;
    issued++;
    return http.Response(
      jsonEncode({
        'accessToken': 'access-$issued',
        'refreshToken': 'ref-$issued',
      }),
      200,
    );
  });
}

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
  late SessionController ctl;
  late List<String?> filters;
  setUp(() async {
    db = createTestDatabase();
    vault = FakeTokenVault();
    repo = _Hooked(db, tokenVault: vault);
    filters = [];
    ctl = SessionController(
      sessionRepository: repo,
      companyFilters: [filters.add],
    );
    await repo.save(_seed());
    ctl.adopt((await repo.current())!);
  });
  tearDown(() => db.close());

  TokenRefresher refresher(List<String> received, {Completer<void>? gate}) =>
      TokenRefresher(
        AuthApiService(
          client: _rotating(received, gate: gate),
          baseUrl: 'http://t',
        ),
        repo,
      );

  test(
    'a refresh in flight and a firm change keep both, and the screen agrees (H66)',
    () async {
      final gate = Completer<void>();
      final received = <String>[];
      final sut = refresher(received, gate: gate);
      final refresh = sut.refreshAccessToken();
      await _until(() => received.isNotEmpty);
      await ctl.changeCompany('firm-b');
      gate.complete();
      expect(await refresh, 'access-1');
      final stored = (await repo.current())!;
      expect(stored.companyId, 'firm-b');
      expect(stored.refreshToken, 'ref-1');
      expect(stored.token, 'access-1');
      expect(ctl.session!.companyId, stored.companyId);
      expect(filters.last, 'firm-b');
    },
  );

  test(
    'a whole refresh landing inside a firm change keeps the rotated tokens (H64)',
    () async {
      final received = <String>[];
      final sut = refresher(received);
      repo.hook = () async {
        expect(await sut.refreshAccessToken(), 'access-1');
      };
      await ctl.changeCompany('firm-b');
      final stored = (await repo.current())!;
      expect(stored.companyId, 'firm-b');
      expect(stored.refreshToken, 'ref-1');
      expect(stored.token, 'access-1');
      expect(ctl.session!.companyId, 'firm-b');
      expect(ctl.session!.refreshToken, 'ref-1');
      // the next refresh uses the rotated token, no 401
      expect(await sut.refreshAccessToken(), 'access-2');
      expect(received, ['old-ref', 'ref-1']);
    },
  );

  test('a logout during a firm change leaves no session (H64)', () async {
    repo.hook = () async {
      await repo.clear();
      ctl.clear();
    };
    await ctl.changeCompany('firm-b');
    expect(await repo.current(), isNull);
    expect(ctl.session, isNull);
    expect(filters.last, isNull);
  });

  test(
    'another user logging in during a firm change is left untouched (H64)',
    () async {
      repo.hook = () async {
        await repo.clear();
        await repo.save(_seed(user: 'u2', ref: 'u2-ref', firm: 'firm-z'));
      };
      await ctl.changeCompany('firm-b');
      final stored = (await repo.current())!;
      expect(stored.userId, 'u2');
      expect(stored.companyId, 'firm-z');
      expect(stored.refreshToken, 'u2-ref');
    },
  );

  test(
    'a logout while a refresh writes its tokens to the vault leaves no '
    'session (H56, H30)',
    () async {
      final received = <String>[];
      final sut = refresher(received);
      final gate = Completer<void>();
      vault
        ..writeStarted = Completer<void>()
        ..writeGate = gate;
      final refresh = sut.refreshAccessToken();
      await vault.writeStarted.future;
      final logout = repo.clear().then((_) => ctl.clear());
      for (var i = 0; i < 50; i++) {
        await Future<void>.delayed(Duration.zero);
      }
      gate.complete();
      expect(await refresh, 'access-1');
      await logout;
      expect(await repo.current(), isNull);
      expect(vault.stored, isNull);
      expect(ctl.session, isNull);
    },
  );

  test(
    'a firm change queued behind a refresh writing its tokens keeps both '
    '(H66, H30)',
    () async {
      final received = <String>[];
      final sut = refresher(received);
      final gate = Completer<void>();
      vault
        ..writeStarted = Completer<void>()
        ..writeGate = gate;
      final refresh = sut.refreshAccessToken();
      await vault.writeStarted.future;
      final firm = ctl.changeCompany('firm-b');
      // Let the firm change run as far as it can while the refresh holds the
      // vault write: without the lock it would finish here and be undone.
      for (var i = 0; i < 50; i++) {
        await Future<void>.delayed(Duration.zero);
      }
      gate.complete();
      expect(await refresh, 'access-1');
      await firm;
      final stored = (await repo.current())!;
      expect(stored.companyId, 'firm-b');
      expect(stored.token, 'access-1');
      expect(stored.refreshToken, 'ref-1');
      expect(ctl.session!.companyId, 'firm-b');
      expect(db.select(db.sessions).get().then((r) => r.single.token),
          completion(isEmpty));
    },
  );
}
