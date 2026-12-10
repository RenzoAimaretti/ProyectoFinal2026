import 'dart:async';

import '../models/session.dart';

/// Persistencia local de la sesión (CUU00).
abstract class SessionRepository {
  Future<void> save(Session session);

  Future<Session?> current();

  Future<void> clear();

  /// Saves [updated] only if the stored session is still the one for
  /// [userId] with [refreshToken], in one atomic step, and returns whether it
  /// saved. A token refresh uses it so a logout or a new login that lands
  /// while the request is in flight is never overwritten (H56).
  Future<bool> replaceIfCurrent(
    Session updated, {
    required String userId,
    required String? refreshToken,
  });
}
