import 'package:drift/drift.dart';

import '../../domain/models/enums.dart';
import '../../domain/models/field_catalog.dart';
import '../../domain/repositories/field_catalog_store.dart';
import '../models/enum_converters.dart';
import '../models/enum_wire_mapper.dart';
import '../services/app_database.dart';

/// Estado local de las recetas que trae el pull: el backend solo envía las
/// `ACTIVA`, que en el móvil se guardan en inglés.
const _activeRecipeStatus = 'ACTIVE';

/// Caché local del catálogo de campo.
///
/// [replaceWith] aplica la foto del backend en una sola transacción:
/// 1. upsert en orden de dependencias (firma → clientes → campos → lotes →
///    labores → categorías → insumos → vínculos → máquinas → tareas →
///    recetas), reemplazando operarios de cada tarea e ítems de cada receta;
/// 2. reconciliación en orden inverso: retira lo que ya no viene salvo que un
///    registro local (parte, recepción, stock, uso de máquina) lo referencie.
///    Una tarea retirada pierde sus operarios aunque se conserve, así deja de
///    figurar como asignada.
///
/// All writes go into one Drift batch (H52): the statements are prepared once
/// and run in the order they were added, instead of one round trip per row.
class DriftFieldCatalogRepository implements FieldCatalogStore {
  DriftFieldCatalogRepository(this._db);

  final AppDatabase _db;

  @override
  Future<void> replaceWith(FieldCatalog catalog) {
    return _db.transaction(() async {
      // The upsert only writes ids the snapshot keeps, so the rows to prune
      // can be read before any write.
      final absent = await _absentIds(catalog);
      await _db.batch((batch) {
        _upsert(batch, catalog);
        _prune(batch, absent);
      });
    });
  }

  void _upsert(Batch batch, FieldCatalog catalog) {
    batch.insertAllOnConflictUpdate(_db.companies, [
      for (final company in catalog.companies)
        CompaniesCompanion.insert(
          id: Value(company.id),
          name: company.name,
          cuit: company.cuit,
        ),
    ]);

    batch.insertAllOnConflictUpdate(_db.clients, [
      for (final client in catalog.clients)
        ClientsCompanion.insert(id: Value(client.id), name: client.name),
    ]);

    batch.insertAllOnConflictUpdate(_db.farms, [
      for (final farm in catalog.farms)
        FarmsCompanion.insert(
          id: Value(farm.id),
          clientId: farm.clientId,
          name: farm.name,
          surface: farm.surface,
        ),
    ]);

    batch.insertAllOnConflictUpdate(_db.lots, [
      for (final lot in catalog.lots)
        LotsCompanion.insert(
          id: Value(lot.id),
          farmId: lot.farmId,
          name: lot.name,
          area: lot.area,
        ),
    ]);

    batch.insertAllOnConflictUpdate(_db.laborTypes, [
      for (final laborType in catalog.laborTypes)
        LaborTypesCompanion.insert(
          id: Value(laborType.id),
          name: laborType.name,
        ),
    ]);

    batch.insertAllOnConflictUpdate(_db.inputCategories, [
      for (final category in catalog.inputCategories)
        InputCategoriesCompanion.insert(
          id: Value(category.id),
          name: category.name,
          active: Value(category.active),
        ),
    ]);

    batch.insertAllOnConflictUpdate(_db.inputs, [
      for (final input in catalog.inputs)
        InputsCompanion.insert(
          id: Value(input.id),
          name: input.name,
          unit: input.unit,
          categoryId: Value(input.categoryId),
          active: Value(input.active),
        ),
    ]);

    // Tabla puente pura: nada local la referencia, se reemplaza completa.
    batch.deleteAll(_db.laborTypeCategories);
    batch.insertAll(_db.laborTypeCategories, [
      for (final link in catalog.laborTypeCategories)
        LaborTypeCategoriesCompanion.insert(
          laborTypeId: link.laborTypeId,
          categoryId: link.categoryId,
        ),
    ]);

    batch.insertAllOnConflictUpdate(_db.machines, [
      for (final machine in catalog.machines)
        MachinesCompanion.insert(
          id: Value(machine.id),
          companyId: machine.companyId,
          name: machine.name,
          brand: Value(machine.brand),
          status: machineStatusToText(machine.status),
        ),
    ]);

    for (final task in catalog.tasks) {
      batch.insertAllOnConflictUpdate(_db.tasks, [
        TasksCompanion.insert(
          id: Value(task.id),
          lotId: task.lotId,
          laborTypeId: task.laborTypeId,
          status: taskStatusToText(task.status),
        ),
      ]);
      _unassign(batch, task.id);
      batch.insertAll(_db.taskOperators, [
        for (final operatorId in task.operatorIds)
          TaskOperatorsCompanion.insert(
            taskId: task.id,
            operatorId: operatorId,
          ),
      ]);
    }

    for (final recipe in catalog.recipes) {
      batch.insertAllOnConflictUpdate(_db.recipes, [
        RecipesCompanion.insert(
          id: Value(recipe.id),
          lotId: recipe.lotId,
          date: recipe.date,
          status: _activeRecipeStatus,
          observations: Value(recipe.observations),
        ),
      ]);
      _clearRecipeItems(batch, recipe.id);
      batch.insertAll(_db.recipeItems, [
        for (final item in recipe.items)
          RecipeItemsCompanion.insert(
            id: Value(item.id),
            recipeId: recipe.id,
            inputId: item.inputId,
            dose: item.dose,
            unit: Value(item.unit),
            loadOrder: item.loadOrder,
          ),
      ]);
    }
  }

  /// Ids stored locally that [catalog] no longer carries, per prunable table.
  Future<_AbsentIds> _absentIds(FieldCatalog catalog) async {
    Future<List<String>> absent(
      TableInfo table,
      GeneratedColumn<String> id,
      Iterable<String> keep,
    ) async {
      final kept = keep.toSet();
      return [
        for (final candidate in await _ids(table, id))
          if (!kept.contains(candidate)) candidate,
      ];
    }

    return (
      tasks: await absent(
          _db.tasks, _db.tasks.id, catalog.tasks.map((t) => t.id)),
      recipes: await absent(
          _db.recipes, _db.recipes.id, catalog.recipes.map((r) => r.id)),
      machines: await absent(
          _db.machines, _db.machines.id, catalog.machines.map((m) => m.id)),
      inputs: await absent(
          _db.inputs, _db.inputs.id, catalog.inputs.map((i) => i.id)),
      inputCategories: await absent(_db.inputCategories,
          _db.inputCategories.id, catalog.inputCategories.map((c) => c.id)),
      lots: await absent(_db.lots, _db.lots.id, catalog.lots.map((l) => l.id)),
      farms: await absent(
          _db.farms, _db.farms.id, catalog.farms.map((f) => f.id)),
      clients: await absent(
          _db.clients, _db.clients.id, catalog.clients.map((c) => c.id)),
      laborTypes: await absent(_db.laborTypes, _db.laborTypes.id,
          catalog.laborTypes.map((l) => l.id)),
      companies: await absent(_db.companies, _db.companies.id,
          catalog.companies.map((c) => c.id)),
    );
  }

  void _prune(Batch batch, _AbsentIds absent) {
    for (final id in absent.tasks) {
      _unassign(batch, id);
    }
    _deleteAbsent(batch, _db.tasks, _db.tasks.id, absent.tasks, [
      (_db.dailyReports, _db.dailyReports.taskId),
      (_db.machineUsages, _db.machineUsages.taskId),
    ]);

    for (final id in absent.recipes) {
      _clearRecipeItems(batch, id);
    }
    _deleteAbsent(batch, _db.recipes, _db.recipes.id, absent.recipes, const []);

    _deleteAbsent(batch, _db.machines, _db.machines.id, absent.machines, [
      (_db.machineActivities, _db.machineActivities.machineId),
      (_db.machineUsages, _db.machineUsages.machineId),
    ]);
    _deleteAbsent(batch, _db.inputs, _db.inputs.id, absent.inputs, [
      (_db.recipeItems, _db.recipeItems.inputId),
      (_db.dailyReportItems, _db.dailyReportItems.inputId),
      (_db.receptionItems, _db.receptionItems.inputId),
      (_db.stocks, _db.stocks.inputId),
    ]);
    _deleteAbsent(
      batch,
      _db.inputCategories,
      _db.inputCategories.id,
      absent.inputCategories,
      [
        (_db.inputs, _db.inputs.categoryId),
        (_db.laborTypeCategories, _db.laborTypeCategories.categoryId),
      ],
    );
    _deleteAbsent(batch, _db.lots, _db.lots.id, absent.lots, [
      (_db.tasks, _db.tasks.lotId),
      (_db.recipes, _db.recipes.lotId),
      (_db.dailyReports, _db.dailyReports.lotId),
    ]);
    _deleteAbsent(batch, _db.farms, _db.farms.id, absent.farms, [
      (_db.lots, _db.lots.farmId),
    ]);
    _deleteAbsent(batch, _db.clients, _db.clients.id, absent.clients, [
      (_db.farms, _db.farms.clientId),
      (_db.receptions, _db.receptions.clientId),
      (_db.stocks, _db.stocks.clientId),
    ]);
    _deleteAbsent(batch, _db.laborTypes, _db.laborTypes.id, absent.laborTypes, [
      (_db.tasks, _db.tasks.laborTypeId),
      (_db.dailyReports, _db.dailyReports.laborTypeId),
      (_db.laborTypeCategories, _db.laborTypeCategories.laborTypeId),
    ]);
    _deleteAbsent(batch, _db.companies, _db.companies.id, absent.companies, [
      (_db.machines, _db.machines.companyId),
      (_db.machineActivities, _db.machineActivities.companyId),
      (_db.dailyReports, _db.dailyReports.companyId),
    ]);
  }

  void _unassign(Batch batch, String taskId) {
    batch.deleteWhere(_db.taskOperators, (row) => row.taskId.equals(taskId));
  }

  void _clearRecipeItems(Batch batch, String recipeId) {
    batch.deleteWhere(_db.recipeItems, (row) => row.recipeId.equals(recipeId));
  }

  Future<List<String>> _ids(TableInfo table, GeneratedColumn<String> id) async {
    final rows = await _db
        .customSelect(
          'SELECT ${id.name} AS id FROM ${table.actualTableName}',
          readsFrom: {table},
        )
        .get();
    return [for (final row in rows) row.read<String>('id')];
  }

  /// Borra las filas [candidates] de [table] que ninguna de las columnas
  /// [referencedBy] apunta. The check runs when the batch executes, after the
  /// statements added before it.
  void _deleteAbsent(
    Batch batch,
    TableInfo table,
    GeneratedColumn<String> id,
    List<String> candidates,
    List<(TableInfo, GeneratedColumn<String>)> referencedBy,
  ) {
    final sql = [
      'DELETE FROM ${table.actualTableName} WHERE ${id.name} = ?1',
      for (final (refTable, refColumn) in referencedBy)
        'NOT EXISTS (SELECT 1 FROM ${refTable.actualTableName} '
            'WHERE ${refColumn.name} = ?1)',
    ].join(' AND ');

    for (final candidate in candidates) {
      batch.customStatement(
        sql,
        [candidate],
        [TableUpdate.onTable(table, kind: UpdateKind.delete)],
      );
    }
  }
}

/// Local ids missing from the snapshot, per table [DriftFieldCatalogRepository]
/// prunes.
typedef _AbsentIds = ({
  List<String> tasks,
  List<String> recipes,
  List<String> machines,
  List<String> inputs,
  List<String> inputCategories,
  List<String> lots,
  List<String> farms,
  List<String> clients,
  List<String> laborTypes,
  List<String> companies,
});

/// Estado local de una máquina a partir del wire (compatibilidad).
String machineStatusWireToLocalText(String wire) =>
    machineStatusToText(machineStatusFromWire(wire) ?? MachineStatus.OUT_OF_SERVICE);
