import '../../domain/errors.dart';
import '../../domain/models/weather_reading.dart';
import '../../domain/repositories/access_token_refresher.dart';
import '../../domain/repositories/session_repository.dart';
import '../../domain/repositories/weather_cache_repository.dart';
import '../../domain/repositories/weather_repository.dart';
import '../services/weather_api_service.dart';

/// Adaptador remoto del puerto [WeatherRepository] (design §2.12).
///
/// El puerto no expone el token en su firma, así que el adaptador lo lee de la
/// sesión local; cada lectura exitosa se persiste en el cache local
/// ([WeatherCacheRepository]) para que la tarjeta pueda mostrarla sin señal.
///
/// Like the catalog and the sync handlers, a 401 refreshes the access token
/// once and retries the call (H31).
class HttpWeatherRepository implements WeatherRepository {
  HttpWeatherRepository({
    required WeatherApiService apiService,
    required WeatherCacheRepository cache,
    required SessionRepository sessionRepository,
    required AccessTokenRefresher tokenRefresher,
  })  : _apiService = apiService,
        _cache = cache,
        _sessionRepository = sessionRepository,
        _tokenRefresher = tokenRefresher;

  final WeatherApiService _apiService;
  final WeatherCacheRepository _cache;
  final SessionRepository _sessionRepository;
  final AccessTokenRefresher _tokenRefresher;

  @override
  Future<WeatherReading?> lastReading() => _cache.read();

  @override
  Future<WeatherReading> fetchCurrent({
    required double lat,
    required double lon,
  }) async {
    final reading = await _withToken(
      (token) => _apiService.fetchCurrent(token: token, lat: lat, lon: lon),
    );
    await _cache.save(reading);
    return reading;
  }

  @override
  Future<WeatherReading> fetchForLot({required String lotId}) async {
    final reading = await _withToken(
      (token) => _apiService.fetchForLot(token: token, lotId: lotId),
    );
    await _cache.save(reading);
    return reading;
  }

  @override
  Future<String?> defaultLotId() =>
      _withToken((token) => _apiService.fetchDefaultLotId(token: token));

  /// Runs [call] with the session token; on a 401 refreshes once and retries
  /// with the renewed token.
  Future<T> _withToken<T>(Future<T> Function(String token) call) async {
    final token = await _token();
    try {
      return await call(token);
    } on SyncUnauthorizedException {
      final renewed = await _tokenRefresher.refreshAccessToken();
      return call(renewed);
    }
  }

  Future<String> _token() async {
    final session = await _sessionRepository.current();
    final token = session?.token;
    if (token == null || token.isEmpty) {
      throw const SyncUnauthorizedException('No hay una sesión activa');
    }
    return token;
  }
}
