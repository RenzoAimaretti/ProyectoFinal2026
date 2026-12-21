import '../models/weather_reading.dart';

/// Persistencia local de la última lectura (lado cache del puerto).
///
/// Vive separado de [WeatherRepository] porque un adaptador puramente local no
/// puede implementar los métodos remotos.
abstract class WeatherCacheRepository {
  Future<WeatherReading?> read();

  Future<void> save(WeatherReading reading);
}
