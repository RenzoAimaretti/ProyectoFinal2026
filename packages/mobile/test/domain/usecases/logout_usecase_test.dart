import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/domain/errors.dart';
import 'package:mobile/domain/models/enums.dart';
import 'package:mobile/domain/models/session.dart';
import 'package:mobile/domain/usecases/logout_usecase.dart';

import '../../session_fakes.dart';
import 'fakes.dart';

/// [FakeLocalDataRepository] that logs [clearAll] and can fail it.
class _LoggedLocalData extends FakeLocalDataRepository {
  _LoggedLocalData(this.calls);
  final List<String> calls;
  Object? clearError;

  @override
  Future<void> clearAll() async {
    calls.add('localData.clearAll');
    final e = clearError;
    if (e != null) throw e;
    await super.clearAll();
  }
}

/// [FakeSessionRepository] that logs [clear] and can fail it.
class _LoggedSessions extends FakeSessionRepository {
  _LoggedSessions(this.calls);
  final List<String> calls;
  Object? clearError;

  @override
  Future<void> clear() async {
    calls.add('session.clear');
    final e = clearError;
    if (e != null) throw e;
    await super.clear();
  }
}

void main() {
  late List<String> calls;
  late FakeAuthRepository authRepository;
  late _LoggedSessions sessionRepository;
  late _LoggedLocalData localData;
  late FakePhotoFilesCleaner photoFiles;
  late LogoutUseCase sut;

  setUp(() {
    calls = [];
    authRepository = FakeAuthRepository();
    sessionRepository = _LoggedSessions(calls);
    localData = _LoggedLocalData(calls);
    photoFiles = FakePhotoFilesCleaner(calls);
    sut = LogoutUseCase(
      authRepository,
      sessionRepository,
      localData,
      photoFiles,
    );
  });

  test('logout revoca token remoto y limpia sesión local', () async {
    await sut.execute();

    expect(authRepository.logoutCalled, isTrue);
    expect(sessionRepository.clearCalled, isTrue);
  });

  test('logout sin red: falla la revocación pero clear se ejecuta', () async {
    authRepository.logoutError = Exception('Sin red');

    await sut.execute();

    expect(authRepository.logoutCalled, isTrue);
    expect(sessionRepository.clearCalled, isTrue);
  });

  test('logout pasa el refreshToken persistido al adaptador', () async {
    await sessionRepository.save(Session(
      userId: 'u-1',
      email: 'test@test.com',
      fullName: 'Test User',
      role: UserRole.operario,
      token: 'tok',
      refreshToken: 'ref-token',
      lastAccessedAt: DateTime(2026, 1, 1),
    ));

    await sut.execute();

    expect(authRepository.logoutRefreshToken, 'ref-token');
    expect(sessionRepository.clearCalled, isTrue);
  });

  test('sin pendientes limpia también los datos locales del usuario', () async {
    await sut.execute();

    expect(localData.clearAllCalled, isTrue);
    expect(sessionRepository.clearCalled, isTrue);
  });

  test('con pendientes y sin confirmar descarte: avisa cuántos hay y no toca nada', () async {
    localData.pending = 3;

    await expectLater(
      sut.execute(),
      throwsA(isA<PendingSyncOnLogoutException>()
          .having((e) => e.pendingCount, 'pendingCount', 3)),
    );
    expect(authRepository.logoutCalled, isFalse);
    expect(localData.clearAllCalled, isFalse);
    expect(photoFiles.deleteAllCalled, isFalse);
    expect(sessionRepository.clearCalled, isFalse);
  });

  test('con pendientes y descarte confirmado: borra pendientes y catálogo y cierra sesión', () async {
    localData.pending = 3;

    await sut.execute(discardPending: true);

    expect(authRepository.logoutCalled, isTrue);
    expect(localData.clearAllCalled, isTrue);
    expect(sessionRepository.clearCalled, isTrue);
  });

  test('with rejected records only: warns with the rejected count and touches nothing',
      () async {
    localData.rejected = 1;

    await expectLater(
      sut.execute(),
      throwsA(isA<PendingSyncOnLogoutException>()
          .having((e) => e.pendingCount, 'pendingCount', 0)
          .having((e) => e.rejectedCount, 'rejectedCount', 1)),
    );
    expect(authRepository.logoutCalled, isFalse);
    expect(localData.clearAllCalled, isFalse);
    expect(sessionRepository.clearCalled, isFalse);
  });

  test('with pending and rejected records: reports both counts separately',
      () async {
    localData.pending = 2;
    localData.rejected = 1;

    await expectLater(
      sut.execute(),
      throwsA(isA<PendingSyncOnLogoutException>()
          .having((e) => e.pendingCount, 'pendingCount', 2)
          .having((e) => e.rejectedCount, 'rejectedCount', 1)),
    );
  });

  test('with rejected records and confirmed discard: clears data and closes the session',
      () async {
    localData.rejected = 1;

    await sut.execute(discardPending: true);

    expect(localData.clearAllCalled, isTrue);
    expect(sessionRepository.clearCalled, isTrue);
  });

  group('photo files and half-failed logouts (H41, H71)', () {
    Session stored() => Session(
          userId: 'u-1',
          email: 'test@test.com',
          fullName: 'Test User',
          role: UserRole.operario,
          token: 'tok',
          refreshToken: 'ref-token',
          lastAccessedAt: DateTime(2026, 1, 1),
        );

    test('deletes the previous user\'s photo files', () async {
      await sut.execute();

      expect(photoFiles.deleteAllCalled, isTrue);
    });

    test('clears the data, then the photo files, then the session', () async {
      await sut.execute();

      expect(calls, [
        'localData.clearAll',
        'photos.deleteAll',
        'session.clear',
      ]);
    });

    test('when clearing the data fails, the session and the photos stay and '
        'the error reaches the caller', () async {
      await sessionRepository.save(stored());
      localData.clearError = Exception('disk full');

      await expectLater(sut.execute(), throwsException);

      expect(calls, ['localData.clearAll']);
      expect(photoFiles.deleteAllCalled, isFalse);
      expect(await sessionRepository.current(), isNotNull);
    });

    test('when deleting the photo files fails, the session stays and the '
        'error reaches the caller; a retry finishes the logout', () async {
      await sessionRepository.save(stored());
      photoFiles.error = Exception('file in use');

      await expectLater(sut.execute(), throwsException);
      expect(calls, ['localData.clearAll', 'photos.deleteAll']);
      expect(await sessionRepository.current(), isNotNull);

      photoFiles.error = null;
      await sut.execute();
      expect(await sessionRepository.current(), isNull);
    });

    test('when clearing the session fails, the error reaches the caller '
        'instead of a silent half logout; a retry finishes it', () async {
      await sessionRepository.save(stored());
      sessionRepository.clearError = Exception('keystore unavailable');

      await expectLater(sut.execute(), throwsException);
      expect(localData.clearAllCalled, isTrue);
      expect(photoFiles.deleteAllCalled, isTrue);
      expect(await sessionRepository.current(), isNotNull);

      sessionRepository.clearError = null;
      await sut.execute();
      expect(await sessionRepository.current(), isNull);
    });
  });
}
