import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/app/session/session_controller.dart';
import 'package:mobile/domain/models/session.dart';
import 'package:mobile/domain/repositories/session_repository.dart';

/// In-memory [SessionRepository] with hooks to interleave a token refresh or
/// a logout with a firm change, the way they race in the real app.
class _ScriptedSessionRepository implements SessionRepository {
  @override
  Future<bool> clearIfCurrent({
    required String userId,
    required String? refreshToken,
  }) async {
    final stored = await current();
    if (stored == null ||
        stored.userId != userId ||
        stored.refreshToken != refreshToken) {
      return false;
    }
    await clear();
    return true;
  }

  Session? stored;
  int saveCount = 0;

  /// Runs inside [current], after it read the stored session and before it
  /// returns it to the caller.
  Future<void> Function()? onCurrent;

  @override
  Future<Session?> current() async {
    final read = stored;
    final hook = onCurrent;
    if (hook != null) await hook();
    return read;
  }

  @override
  Future<void> save(Session session) async {
    saveCount++;
    stored = session;
  }

  @override
  Future<void> clear() async => stored = null;

  @override
  Future<Session?> replaceIfCurrent(
    Session Function(Session stored) update, {
    required String userId,
    required String? refreshToken,
  }) async {
    final current = stored;
    if (current == null ||
        current.userId != userId ||
        current.refreshToken != refreshToken) {
      return null;
    }
    final updated = update(current);
    await save(updated);
    return updated;
  }
}

Session _session({
  String userId = 'u1',
  String token = 'acc-0',
  String? refreshToken = 'ref-0',
  String? companyId = 'firm-a',
}) {
  return Session(
    userId: userId,
    email: '$userId@agrolify.test',
    fullName: 'Operario $userId',
    role: 'OPERATOR',
    token: token,
    refreshToken: refreshToken,
    companyId: companyId,
    lastAccessedAt: DateTime(2026, 12, 10),
  );
}

void main() {
  late _ScriptedSessionRepository repository;
  late List<String?> reportsFilter;
  late List<String?> activitiesFilter;
  late List<String?> usageFilter;
  late SessionController sut;

  setUp(() {
    repository = _ScriptedSessionRepository();
    reportsFilter = [];
    activitiesFilter = [];
    usageFilter = [];
    sut = SessionController(
      sessionRepository: repository,
      companyFilters: [
        reportsFilter.add,
        activitiesFilter.add,
        usageFilter.add,
      ],
    );
  });

  tearDown(() => sut.dispose());

  group('H64: changing the firm starts from the stored session', () {
    test(
      'keeps the refresh token rotated after the session was adopted',
      () async {
        final loginSession = _session();
        repository.stored = loginSession;
        sut.adopt(loginSession);
        // A token refresh rotates both tokens in storage only.
        repository.stored = _session(token: 'acc-1', refreshToken: 'ref-1');

        await sut.changeCompany('firm-b');

        expect(repository.stored?.refreshToken, 'ref-1');
        expect(repository.stored?.token, 'acc-1');
        expect(repository.stored?.companyId, 'firm-b');
        // The in-memory session reflects what was stored.
        expect(sut.session?.refreshToken, 'ref-1');
        expect(sut.session?.token, 'acc-1');
        expect(sut.session?.companyId, 'firm-b');
      },
    );

    test(
      'a refresh landing between the read and the save is not overwritten',
      () async {
        final loginSession = _session();
        repository.stored = loginSession;
        sut.adopt(loginSession);
        var rotated = false;
        repository.onCurrent = () async {
          if (rotated) return;
          rotated = true;
          repository.stored = _session(token: 'acc-1', refreshToken: 'ref-1');
        };

        await sut.changeCompany('firm-b');

        expect(repository.stored?.refreshToken, 'ref-1');
        expect(repository.stored?.companyId, 'firm-b');
        expect(sut.session?.refreshToken, 'ref-1');
        expect(sut.session?.companyId, 'firm-b');
      },
    );

    test('a logout landing while the firm changes leaves no session', () async {
      final loginSession = _session();
      repository.stored = loginSession;
      sut.adopt(loginSession);
      final gate = Completer<void>();
      repository.onCurrent = () => gate.future;

      final change = sut.changeCompany('firm-b');
      // Logout: the use case clears storage, then the app drops the session.
      await repository.clear();
      sut.clear();
      gate.complete();
      await change;

      expect(repository.stored, isNull);
      expect(repository.saveCount, 0);
      expect(sut.session, isNull);
    });

    test('a stored session of another user is left untouched', () async {
      sut.adopt(_session());
      final other = _session(userId: 'u2', refreshToken: 'ref-u2');
      repository.stored = other;

      await sut.changeCompany('firm-b');

      expect(repository.saveCount, 0);
      expect(repository.stored, same(other));
      expect(sut.session?.userId, 'u1');
      expect(sut.session?.companyId, 'firm-a');
    });
  });

  group('H42: the firm filter follows the session', () {
    test('adopting a restored or logged-in session sets every filter', () {
      sut.adopt(_session(companyId: 'firm-a'));

      expect(reportsFilter, ['firm-a']);
      expect(activitiesFilter, ['firm-a']);
      expect(usageFilter, ['firm-a']);
      expect(sut.session?.companyId, 'firm-a');
    });

    test('changing the firm sets every filter', () async {
      final loginSession = _session(companyId: 'firm-a');
      repository.stored = loginSession;
      sut.adopt(loginSession);

      await sut.changeCompany('firm-b');

      expect(reportsFilter.last, 'firm-b');
      expect(activitiesFilter.last, 'firm-b');
      expect(usageFilter.last, 'firm-b');
    });

    test('logout resets every filter for the next user', () {
      sut.adopt(_session(companyId: 'firm-a'));

      sut.clear();

      expect(reportsFilter.last, isNull);
      expect(activitiesFilter.last, isNull);
      expect(usageFilter.last, isNull);
      expect(sut.session, isNull);
    });

    test(
      'a failed firm change keeps the filters on the session firm',
      () async {
        sut.adopt(_session(companyId: 'firm-a'));
        repository.stored = null;

        await sut.changeCompany('firm-b');

        expect(reportsFilter.last, 'firm-a');
        expect(activitiesFilter.last, 'firm-a');
        expect(usageFilter.last, 'firm-a');
      },
    );

    test('notifies listeners when the session changes', () async {
      var notified = 0;
      sut.addListener(() => notified++);
      final loginSession = _session();
      repository.stored = loginSession;

      sut.adopt(loginSession);
      await sut.changeCompany('firm-b');
      sut.clear();

      expect(notified, 3);
    });
  });

  test('a firm change finishing after dispose is dropped quietly', () async {
    final filtered = <String?>[];
    final controller = SessionController(
      sessionRepository: repository,
      companyFilters: [filtered.add],
    );
    repository.stored = _session();
    controller.adopt(_session());
    filtered.clear();

    final change = controller.changeCompany('firm-b');
    controller.dispose();
    await change;

    expect(filtered, isEmpty);
  });
}
