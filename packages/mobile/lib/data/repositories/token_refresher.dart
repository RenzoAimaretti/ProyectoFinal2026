import '../../domain/errors.dart';
import '../../domain/repositories/access_token_refresher.dart';
import '../../domain/repositories/session_repository.dart';
import '../services/auth_api_service.dart';

/// Renueva el access token (refresh-on-401) y persiste los tokens renovados.
///
/// Fuente única de verdad del refresh token: la sesión persistida
/// ([SessionRepository]; los tokens viven en el almacenamiento seguro, H30). Si
/// no hay `refreshToken` o el servidor rechaza el refresh (4xx), limpia la
/// sesión y lanza [SyncPermanentException]: la fila queda `FAILED` y el
/// próximo arranque va a login (spec C2). A network failure or a 5xx keeps the
/// session and throws [SyncRetriableException]. If the session was closed or
/// replaced while the request was in flight, nothing is saved and it throws
/// [SyncSessionUnavailableException] (H56).
///
/// Single-flight (H37): the backend rotates the refresh token and revokes the
/// used one, so two concurrent refreshes would make the loser get a 401 and
/// wipe the session the winner just renewed. Calls made while a refresh is in
/// flight share its result. The app must use one instance for every caller.
class TokenRefresher implements AccessTokenRefresher {
  TokenRefresher(this._apiService, this._sessionRepository);

  final AuthApiService _apiService;
  final SessionRepository _sessionRepository;

  Future<String>? _inFlight;

  /// Devuelve el access token renovado.
  @override
  Future<String> refreshAccessToken() {
    final running = _inFlight;
    if (running != null) return running;
    final refresh = _refresh();
    _inFlight = refresh;
    // Clear once settled, success or failure, so the next call refreshes with
    // the rotated token instead of reusing a stale result.
    refresh.whenComplete(() => _inFlight = null).ignore();
    return refresh;
  }

  Future<String> _refresh() async {
    final session = await _sessionRepository.current();
    final refreshToken = session?.refreshToken;
    if (session == null || refreshToken == null || refreshToken.isEmpty) {
      await _sessionRepository.clear();
      throw const SyncPermanentException(
        'Sesión expirada: no hay refresh token disponible',
      );
    }

    try {
      final tokens = await _apiService.refresh(refreshToken);
      // A logout (or a new login) during the request replaced the session we
      // refreshed: saving would bring the closed session back (H56). Check
      // and save happen in one atomic step, so a logout cannot land between.
      // Only the tokens are written, on top of the session stored at that
      // moment, so a firm change made during the request is kept (H66).
      final saved = await _sessionRepository.replaceIfCurrent(
        (stored) => stored.copyWith(
          token: tokens['accessToken']!,
          refreshToken: tokens['refreshToken'],
        ),
        userId: session.userId,
        refreshToken: refreshToken,
      );
      if (saved == null) {
        throw const SyncSessionUnavailableException(
          'Sesión cerrada durante la renovación del token',
        );
      }
      return saved.token;
    } on AuthException catch (e) {
      final status = e.statusCode;
      if (status != null && status >= 400 && status < 500) {
        // The server rejected the refresh token: the session is over.
        await _sessionRepository.clear();
        throw const SyncPermanentException('Sesión expirada: refresh inválido');
      }
      // Network failure or 5xx: the session may still be valid, keep it and
      // let the engine retry later.
      throw SyncRetriableException(e.message);
    }
  }
}
