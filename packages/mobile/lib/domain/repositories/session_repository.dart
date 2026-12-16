import 'dart:async';

import '../models/session.dart';

/// Persistencia local de la sesión (CUU00).
abstract class SessionRepository {
  Future<void> save(Session session);

  Future<Session?> current();

  Future<void> clear();

  /// Applies [update] to the stored session and saves the result, only if the
  /// stored session is still the one for [userId] with [refreshToken], in one
  /// atomic step. Returns the saved session, or null when nothing was saved.
  ///
  /// [update] receives the session stored at that moment, so a change saved
  /// meanwhile by someone else (a firm change, H66) is kept, and a logout or
  /// a new login that landed meanwhile is never overwritten (H56).
  Future<Session?> replaceIfCurrent(
    Session Function(Session stored) update, {
    required String userId,
    required String? refreshToken,
  });

  /// Clears the stored session only if it is still the one for [userId] with
  /// [refreshToken], in one atomic step. Returns whether it was cleared.
  ///
  /// A rejected token refresh ends the session it started from, never a new
  /// login (of another user, or of the same user) that landed meanwhile
  /// (H72).
  Future<bool> clearIfCurrent({
    required String userId,
    required String? refreshToken,
  });
}
