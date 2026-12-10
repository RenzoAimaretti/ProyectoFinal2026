/// Datos de negocio guardados en el dispositivo (catálogo, registros locales y
/// outbox de sincronización), sin incluir la sesión.
abstract class LocalDataRepository {
  /// Outbox rows still waiting to be sent (`PENDING` or `PROCESSING`): the
  /// same number the pending badge shows.
  Future<int> countPendingSync();

  /// Outbox rows the server rejected for good (`FAILED`).
  Future<int> countRejectedSync();

  /// Borra todos los datos de negocio locales. El próximo usuario arranca con
  /// el dispositivo limpio y descarga su propio catálogo.
  Future<void> clearAll();
}
