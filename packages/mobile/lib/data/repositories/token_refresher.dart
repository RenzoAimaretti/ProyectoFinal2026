import '../../domain/errors.dart';
import '../../domain/repositories/access_token_refresher.dart';
import '../../domain/repositories/session_repository.dart';
import '../services/auth_api_service.dart';

/// Renueva el access token (refresh-on-401) y persiste los tokens renovados.
///
/// Fuente única de verdad del refresh token: SQLite (la sesión persistida). Si
/// no hay `refreshToken` o el servidor rechaza el refresh (4xx), limpia la
/// sesión y lanza [SyncPermanentException]: la fila queda `FAILED` y el
/// próximo arranque va a login (spec C2). A network failure or a 5xx keeps the
/// session and throws [SyncRetriableException].
class TokenRefresher implements AccessTokenRefresher {
  TokenRefresher(this._apiService, this._sessionRepository);

  final AuthApiService _apiService;
  final SessionRepository _sessionRepository;

  /// Devuelve el access token renovado.
  @override
  Future<String> refreshAccessToken() async {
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
      final updated = session.copyWith(
        token: tokens['accessToken']!,
        refreshToken: tokens['refreshToken'],
      );
      await _sessionRepository.save(updated);
      return updated.token;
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
