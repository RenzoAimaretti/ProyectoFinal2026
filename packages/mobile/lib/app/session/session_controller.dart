import 'package:flutter/foundation.dart';

import '../../domain/models/session.dart';
import '../../domain/repositories/session_repository.dart';

/// Owns the session the app is showing and the firm filter derived from it.
///
/// It is the single place that applies the session firm to the lists and forms
/// filtered by firm (H42): adopting a restored or logged-in session, changing
/// the firm and clearing the session on logout all go through it, so the
/// filters never disagree with the firm selector or leak to the next user.
///
/// A firm change starts from the session stored in [SessionRepository], not
/// from the in-memory copy, because a token refresh rotates the tokens in
/// storage only; saving the in-memory copy would bring the old refresh token
/// back (H64).
class SessionController extends ChangeNotifier {
  SessionController({
    required SessionRepository sessionRepository,
    required List<void Function(String? companyId)> companyFilters,
  }) : _sessionRepository = sessionRepository,
       _companyFilters = List.unmodifiable(companyFilters);

  /// Attempts a firm change makes when a token refresh keeps rotating the
  /// stored session between its read and its save.
  static const _maxFirmChangeAttempts = 3;

  final SessionRepository _sessionRepository;
  final List<void Function(String? companyId)> _companyFilters;

  Session? _session;

  /// Bumped on every adopt and clear, so a firm change that was in flight
  /// when the session was replaced or dropped does not bring it back.
  int _generation = 0;

  /// The session on screen, or null when nobody is signed in.
  Session? get session => _session;

  /// Shows [session] (restored at start-up or just logged in) and filters the
  /// lists by its firm.
  void adopt(Session session) {
    _generation++;
    _setSession(session);
  }

  /// Persists [companyId] as the session firm and filters the lists by it.
  ///
  /// The save goes through [SessionRepository.replaceIfCurrent] on top of the
  /// stored session, so a newer stored session is never overwritten. When the
  /// stored session is gone (logout) or belongs to another user, nothing is
  /// stored and the session on screen is left as it is.
  Future<void> changeCompany(String companyId) async {
    final shown = _session;
    if (shown == null || shown.companyId == companyId) return;
    final generation = _generation;

    for (var attempt = 0; attempt < _maxFirmChangeAttempts; attempt++) {
      final stored = await _sessionRepository.current();
      if (generation != _generation) return;
      if (stored == null || stored.userId != shown.userId) return;

      final updated = stored.copyWith(companyId: companyId);
      final saved = await _sessionRepository.replaceIfCurrent(
        updated,
        userId: stored.userId,
        refreshToken: stored.refreshToken,
      );
      if (generation != _generation) return;
      if (saved) {
        _setSession(updated);
        return;
      }
    }
  }

  /// Drops the session (logout) and resets the filters, so the next user
  /// starts with every firm visible.
  void clear() {
    _generation++;
    _setSession(null);
  }

  @override
  void dispose() {
    // A firm change still in flight must not touch the disposed controller or
    // the view models disposed with it.
    _generation++;
    super.dispose();
  }

  void _setSession(Session? session) {
    _session = session;
    for (final filter in _companyFilters) {
      filter(session?.companyId);
    }
    notifyListeners();
  }
}
