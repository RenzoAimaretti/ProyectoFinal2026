import 'dart:async';

import '../errors.dart';
import '../repositories/auth_repository.dart';
import '../repositories/local_data_repository.dart';
import '../repositories/photo_storage_repository.dart';
import '../repositories/session_repository.dart';

/// CUU00: cierre de sesión.
///
/// Si quedan registros sin sincronizar (pendientes o rechazados) y no se
/// confirmó el descarte, lanza [PendingSyncOnLogoutException] con ambas
/// cantidades sin tocar nada. Si no, revoca el token
/// remoto (best-effort), borra los datos locales del usuario (catálogo,
/// registros y outbox), sus archivos de foto (H41) y limpia la sesión: el
/// próximo usuario nunca hereda datos ni envíos pendientes de otro.
///
/// Order (H71): data, then photo files, then the session. The session goes
/// last because "no session but the previous user's data still on the
/// device" is the state that leaks data to the next user; the reverse, "data
/// gone but the session still open", only costs a catalog download. Any step
/// that fails stops the logout and its error reaches the caller (the UI asks
/// to try again), so a half logout is never silent, and a retry finishes it:
/// every step is idempotent and the pending check finds nothing left.
/// [LocalDataRepository.clearAll] is one transaction, so data is either all
/// deleted or untouched.
class LogoutUseCase {
  LogoutUseCase(
    this._authRepository,
    this._sessionRepository,
    this._localData,
    this._photoFiles,
  );

  final AuthRepository _authRepository;
  final SessionRepository _sessionRepository;
  final LocalDataRepository _localData;
  final PhotoFilesCleaner _photoFiles;

  Future<void> execute({bool discardPending = false}) async {
    final pending = await _localData.countPendingSync();
    final rejected = await _localData.countRejectedSync();
    if (pending + rejected > 0 && !discardPending) {
      throw PendingSyncOnLogoutException(pending, rejectedCount: rejected);
    }

    try {
      final session = await _sessionRepository.current();
      await _authRepository.logout(refreshToken: session?.refreshToken);
    } catch (_) {
      // best-effort: el logout local no debe fallar por falta de red.
    }
    await _localData.clearAll();
    await _photoFiles.deleteAll();
    await _sessionRepository.clear();
  }
}
