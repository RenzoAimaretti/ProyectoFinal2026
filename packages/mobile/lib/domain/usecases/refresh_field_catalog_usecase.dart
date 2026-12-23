import '../errors.dart';
import '../models/field_catalog.dart';
import '../repositories/access_token_refresher.dart';
import '../repositories/field_catalog_remote_repository.dart';
import '../repositories/field_catalog_repository.dart';
import '../repositories/session_repository.dart';

/// Refresca el catálogo de campo local con la foto autoritativa del backend.
///
/// Sin sesión con token (demo o logout) no hace nada y devuelve 0: el móvil
/// sigue operando con lo cacheado. Ante un 401 renueva el token UNA vez y
/// reintenta. Cualquier otro error se propaga al caller, que lo trata como
/// best-effort para no bloquear la app; la caché queda intacta.
class RefreshFieldCatalogUseCase {
  RefreshFieldCatalogUseCase({
    required FieldCatalogRemoteRepository remoteRepository,
    required FieldCatalogRepository repository,
    required SessionRepository sessionRepository,
    required AccessTokenRefresher tokenRefresher,
  })  : _remoteRepository = remoteRepository,
        _repository = repository,
        _sessionRepository = sessionRepository,
        _tokenRefresher = tokenRefresher;

  final FieldCatalogRemoteRepository _remoteRepository;
  final FieldCatalogRepository _repository;
  final SessionRepository _sessionRepository;
  final AccessTokenRefresher _tokenRefresher;

  Future<int> execute() async {
    final session = await _sessionRepository.current();
    final token = session?.token ?? '';
    if (token.isEmpty) return 0;

    final catalog = await _fetchRefreshingOnce(token);
    await _repository.replaceWith(catalog);
    return catalog.rowCount;
  }

  Future<FieldCatalog> _fetchRefreshingOnce(String token) async {
    try {
      return await _remoteRepository.fetch(token: token);
    } on SyncUnauthorizedException {
      final renewed = await _tokenRefresher.refreshAccessToken();
      return _remoteRepository.fetch(token: renewed);
    }
  }
}
