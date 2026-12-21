import '../../domain/repositories/demo_catalog_seeder.dart';
import '../services/app_database.dart';
import '../services/catalog_seeder.dart';

/// Catálogo ficticio del modo demo, sobre [CatalogSeeder].
class DriftDemoCatalogSeeder implements DemoCatalogSeeder {
  DriftDemoCatalogSeeder(this._db);

  final AppDatabase _db;

  @override
  Future<void> seed() => CatalogSeeder.seedIfEmpty(_db);
}
