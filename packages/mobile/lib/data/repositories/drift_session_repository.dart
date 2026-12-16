import 'dart:async';

import 'package:drift/drift.dart';

import '../../domain/models/session.dart' as domain;
import '../../domain/repositories/session_repository.dart';
import '../../domain/repositories/token_vault.dart';
import '../models/session_mapper.dart';
import '../services/app_database.dart';

/// Persistencia local de la sesión (CUU00): los datos del usuario en drift y
/// sus tokens en el [TokenVault] (H30), nunca en SQLite.
///
/// A row that still holds tokens written before H30 is migrated on the first
/// read (the restore at start-up): the tokens are copied to the vault, then
/// the columns are emptied. The schema keeps both columns; nothing writes a
/// secret into them any more.
///
/// The stored session is the row plus the vault entry of the same user. A row
/// without tokens anywhere (the vault lost them, or a logout removed them and
/// then failed to delete the row) reads as no session: the user signs in.
class DriftSessionRepository implements SessionRepository {
  /// [tokenVault] is required: tests pass an in-memory vault, the app passes
  /// the secure one from its composition root. [vaultTimeout] bounds every
  /// vault call (H74).
  DriftSessionRepository(
    this._db, {
    required TokenVault tokenVault,
    Duration vaultTimeout = defaultVaultTimeout,
  })  : _vault = tokenVault,
        _vaultTimeout = vaultTimeout;

  /// How long a vault call may take before it fails with a
  /// [TimeoutException].
  static const defaultVaultTimeout = Duration(seconds: 5);

  /// One lock per database, shared by every repository instance on it.
  static final _locks = Expando<_SessionLock>('session lock');

  final AppDatabase _db;
  final TokenVault _vault;
  final Duration _vaultTimeout;

  // Every read, read-modify-write and clear runs under this lock (H56, H64,
  // H66). A drift transaction used to make `replaceIfCurrent` atomic, but the
  // tokens now live outside SQLite and no transaction covers the vault: a
  // `clear()` or a `save()` could land between a refresh's check and its
  // writes and the refresh would bring a closed session back or overwrite a
  // new login. Running each operation alone, in call order, restores that
  // atomicity. Reads take it too, so they never see a vault write without its
  // row (or the reverse). The bodies call `_read` / `_write`, never the public
  // methods, because the lock is not reentrant.
  _SessionLock get _lock => _locks[_db] ??= _SessionLock();

  @override
  Future<void> save(domain.Session session) {
    return _lock.run(() => _write(session));
  }

  @override
  Future<domain.Session?> current() => _lock.run(_read);

  @override
  Future<void> clear() => _lock.run(_delete);

  @override
  Future<bool> clearIfCurrent({
    required String userId,
    required String? refreshToken,
  }) {
    // Under the lock, like `replaceIfCurrent`: a login saved before it runs
    // is seen by the check and kept (H72).
    return _lock.run(() async {
      final stored = await _read();
      if (stored == null ||
          stored.userId != userId ||
          stored.refreshToken != refreshToken) {
        return false;
      }
      await _delete();
      return true;
    });
  }

  Future<void> _delete() async {
    // Secrets first: if the row delete fails, the row left behind has no
    // tokens and already reads as no session.
    await _vaultCall(_vault.delete);
    await _db.delete(_db.sessions).go();
  }

  @override
  Future<domain.Session?> replaceIfCurrent(
    domain.Session Function(domain.Session stored) update, {
    required String userId,
    required String? refreshToken,
  }) {
    // Under the lock: a `clear()` issued meanwhile runs entirely before
    // (nothing to replace) or after it (the session is still cleared).
    return _lock.run(() async {
      final stored = await _read();
      if (stored == null ||
          stored.userId != userId ||
          stored.refreshToken != refreshToken) {
        return null;
      }
      final updated = update(stored);
      await _write(updated, previous: stored);
      return updated;
    });
  }

  /// Saves [session] as the only session. The vault goes first: if it fails,
  /// nothing changed; if the row write fails after it, the vault entry
  /// belongs to a user the stored row does not match (or to the same user,
  /// with newer tokens the server already rotated to).
  Future<void> _write(domain.Session session, {domain.Session? previous}) async {
    final tokensChanged = previous == null ||
        previous.token != session.token ||
        previous.refreshToken != session.refreshToken;
    if (tokensChanged) {
      await _vaultCall(() => _vault.write(session.toTokens()));
    }
    await _db.transaction(() async {
      // Sesión única: cada login reemplaza la anterior.
      await _db.delete(_db.sessions).go();
      await _db.into(_db.sessions).insert(session.fromDomain());
    });
  }

  /// Every vault call goes through here. A platform call that never answers
  /// would hold the lock and queue every session operation behind it forever,
  /// so it fails with a [TimeoutException] instead (H74), down the same paths
  /// as any vault error: the start-up restore lands on login, a sync cycle
  /// leaves its rows PENDING (H73), a logout asks to try again.
  ///
  /// The timed-out call may still finish later, after the lock moved on. It
  /// never gives a session to the wrong user: a late delete only removes
  /// tokens (the user signs in again), and a late write is paired with the
  /// stored row only when it is the same user's, because [_read] checks the
  /// user; at worst those tokens are stale, and a rejected refresh then ends
  /// that session.
  Future<T> _vaultCall<T>(Future<T> Function() call) =>
      call().timeout(_vaultTimeout);

  Future<domain.Session?> _read() async {
    final query = _db.select(_db.sessions)
      ..orderBy([(t) => OrderingTerm.desc(t.lastAccessedAt)])
      ..limit(1);
    final row = await query.getSingleOrNull();
    if (row == null) return null;

    var tokens = await _vaultCall(_vault.read);
    if (tokens != null && tokens.userId != row.userId) tokens = null;

    if (row.hasTokensInDatabase) {
      // Pre-H30 row: move its tokens to the vault (unless the vault already
      // holds this user's, which are newer), then empty the columns. If the
      // vault write fails the columns keep the tokens for the next attempt.
      if (tokens == null) {
        final legacy = SessionTokens(
          userId: row.userId,
          accessToken: row.token,
          refreshToken: row.refreshToken,
        );
        await _vaultCall(() => _vault.write(legacy));
        tokens = legacy;
      }
      await _db.update(_db.sessions).write(
            const SessionsCompanion(
              token: Value(''),
              refreshToken: Value(null),
            ),
          );
    }

    if (tokens == null) return null;
    return row.toDomain(tokens);
  }
}

/// Runs async operations one at a time, in call order. A failed operation
/// does not block the ones queued after it.
class _SessionLock {
  Future<void> _last = Future<void>.value();

  Future<T> run<T>(Future<T> Function() action) {
    final result = _last.then((_) => action());
    _last = result.then<void>((_) {}, onError: (Object _) {});
    return result;
  }
}
