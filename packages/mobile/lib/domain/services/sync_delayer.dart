/// Abstracción del backoff (testeable sin timers reales).
///
/// El adaptador de producción (`FlutterSyncDelayer`) delega en
/// `Future.delayed`; los tests inyectan un fake instantáneo.
abstract class SyncDelayer {
  Future<void> delay(Duration duration);
}
