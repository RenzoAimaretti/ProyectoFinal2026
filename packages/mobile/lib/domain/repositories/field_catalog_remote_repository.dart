import '../models/field_catalog.dart';

/// Fuente remota del catálogo de campo (puerto de salida).
///
/// Errores esperados: `SyncUnauthorizedException` (401),
/// `SyncPermanentException` (4xx o respuesta inválida) y
/// `SyncRetriableException` (5xx, 408, 429 o sin red).
abstract class FieldCatalogRemoteRepository {
  Future<FieldCatalog> fetch({required String token});
}
