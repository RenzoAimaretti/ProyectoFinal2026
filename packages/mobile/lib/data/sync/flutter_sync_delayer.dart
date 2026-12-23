import '../../domain/services/sync_delayer.dart';

/// Implementación de producción del backoff: delega en `Future.delayed`.
class FlutterSyncDelayer implements SyncDelayer {
  @override
  Future<void> delay(Duration duration) => Future<void>.delayed(duration);
}
