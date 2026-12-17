import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/data/repositories/drift_field_catalog_repository.dart';
import 'package:mobile/data/services/app_database.dart';
import 'package:mobile/domain/models/enums.dart';
import 'package:mobile/domain/models/field_catalog.dart';

import 'drift_test_helper.dart';

/// Characterization of [DriftFieldCatalogRepository.replaceWith]: pins every
/// catalog row after applying a realistic catalog twice, so the way the rows
/// are written can change without changing what ends up stored.
void main() {
  late AppDatabase db;
  late DriftFieldCatalogRepository repository;

  setUp(() {
    db = createTestDatabase();
    repository = DriftFieldCatalogRepository(db);
  });

  tearDown(() => db.close());

  CatalogRecipeItem item(String id, String inputId, double dose, int order) =>
      (id: id, inputId: inputId, dose: dose, unit: 'L', loadOrder: order);

  /// First snapshot: two clients, three lots, four tasks, two recipes.
  FieldCatalog first() => FieldCatalog(
    companies: const [(id: 'company-1', name: 'Eliggi', cuit: '30-1-1')],
    clients: const [
      (id: 'client-1', name: 'Cliente 1'),
      (id: 'client-2', name: 'Cliente 2'),
    ],
    farms: const [
      (id: 'farm-1', clientId: 'client-1', name: 'Campo 1', surface: 100),
      (id: 'farm-2', clientId: 'client-2', name: 'Campo 2', surface: 80),
    ],
    lots: const [
      (id: 'lot-1', farmId: 'farm-1', name: 'Lote 1', area: 50),
      (id: 'lot-2', farmId: 'farm-1', name: 'Lote 2', area: 30),
      (id: 'lot-3', farmId: 'farm-2', name: 'Lote 3', area: 40),
    ],
    laborTypes: const [
      (id: 'labor-1', name: 'Siembra'),
      (id: 'labor-2', name: 'Pulverización'),
    ],
    machines: const [
      (
        id: 'machine-1',
        companyId: 'company-1',
        name: 'Tractor',
        brand: 'JD',
        status: MachineStatus.ACTIVE,
      ),
      (
        id: 'machine-2',
        companyId: 'company-1',
        name: 'Sembradora',
        brand: null,
        status: MachineStatus.MAINTENANCE,
      ),
      (
        id: 'machine-3',
        companyId: 'company-1',
        name: 'Pulverizadora',
        brand: 'Pla',
        status: MachineStatus.ACTIVE,
      ),
    ],
    tasks: const [
      (
        id: 'task-1',
        lotId: 'lot-1',
        laborTypeId: 'labor-1',
        status: TaskStatus.PENDING,
        operatorIds: ['op-1', 'op-2'],
      ),
      (
        id: 'task-2',
        lotId: 'lot-2',
        laborTypeId: 'labor-1',
        status: TaskStatus.IN_PROGRESS,
        operatorIds: ['op-1'],
      ),
      (
        id: 'task-3',
        lotId: 'lot-3',
        laborTypeId: 'labor-2',
        status: TaskStatus.PENDING,
        operatorIds: ['op-3'],
      ),
      (
        id: 'task-4',
        lotId: 'lot-2',
        laborTypeId: 'labor-1',
        status: TaskStatus.IN_PROGRESS,
        operatorIds: ['op-2'],
      ),
    ],
    inputCategories: const [
      (id: 'cat-1', name: 'Herbicidas', active: true),
      (id: 'cat-2', name: 'Fertilizantes', active: false),
    ],
    inputs: const [
      (
        id: 'input-1',
        name: 'Glifosato',
        unit: 'L',
        categoryId: 'cat-1',
        active: true,
      ),
      (
        id: 'input-2',
        name: 'Atrazina',
        unit: 'KG',
        categoryId: 'cat-1',
        active: true,
      ),
      (
        id: 'input-3',
        name: 'Urea',
        unit: 'KG',
        categoryId: 'cat-2',
        active: false,
      ),
    ],
    laborTypeCategories: const [
      (laborTypeId: 'labor-1', categoryId: 'cat-1'),
      (laborTypeId: 'labor-2', categoryId: 'cat-2'),
    ],
    recipes: [
      (
        id: 'recipe-1',
        lotId: 'lot-1',
        date: DateTime.utc(2026, 11, 1),
        observations: null,
        items: [
          item('item-1', 'input-1', 2, 1),
          item('item-2', 'input-2', 1.5, 2),
        ],
      ),
      (
        id: 'recipe-2',
        lotId: 'lot-3',
        date: DateTime.utc(2026, 11, 2),
        observations: 'Dosis baja',
        items: [item('item-3', 'input-3', 0.5, 1)],
      ),
    ],
  );

  /// Second snapshot: client 2, farm 2, lot 3, labor 2, category 2, input 2,
  /// input 3, machines 2 and 3, tasks 2, 3 and 4 and recipe 2 are gone;
  /// task 1 changes status and operators; task 5 and item 4 are new.
  FieldCatalog second() => FieldCatalog(
    companies: const [(id: 'company-1', name: 'Eliggi SA', cuit: '30-1-1')],
    clients: const [(id: 'client-1', name: 'Cliente 1')],
    farms: const [
      (id: 'farm-1', clientId: 'client-1', name: 'Campo 1', surface: 110),
    ],
    lots: const [
      (id: 'lot-1', farmId: 'farm-1', name: 'Lote 1 bis', area: 50),
      (id: 'lot-2', farmId: 'farm-1', name: 'Lote 2', area: 30),
    ],
    laborTypes: const [(id: 'labor-1', name: 'Siembra')],
    machines: const [
      (
        id: 'machine-1',
        companyId: 'company-1',
        name: 'Tractor',
        brand: 'JD',
        status: MachineStatus.OUT_OF_SERVICE,
      ),
    ],
    tasks: const [
      (
        id: 'task-1',
        lotId: 'lot-1',
        laborTypeId: 'labor-1',
        status: TaskStatus.IN_PROGRESS,
        operatorIds: ['op-2', 'op-4'],
      ),
      (
        id: 'task-5',
        lotId: 'lot-1',
        laborTypeId: 'labor-1',
        status: TaskStatus.PENDING,
        operatorIds: ['op-1'],
      ),
    ],
    inputCategories: const [(id: 'cat-1', name: 'Herbicidas', active: true)],
    inputs: const [
      (
        id: 'input-1',
        name: 'Glifosato',
        unit: 'L',
        categoryId: 'cat-1',
        active: true,
      ),
    ],
    laborTypeCategories: const [(laborTypeId: 'labor-1', categoryId: 'cat-1')],
    recipes: [
      (
        id: 'recipe-1',
        lotId: 'lot-1',
        date: DateTime.utc(2026, 11, 5),
        observations: 'Cambio de dosis',
        items: [
          item('item-1', 'input-1', 2.5, 1),
          item('item-4', 'input-1', 1, 2),
        ],
      ),
    ],
  );

  /// Local records the device made between both pulls: a daily report on
  /// task 2 that used input 3, and a machine usage of machine 3 on task 4.
  Future<void> insertLocalRecords() async {
    await db
        .into(db.dailyReports)
        .insert(
          DailyReportsCompanion.insert(
            id: const Value('report-1'),
            operatorId: 'op-1',
            companyId: 'company-1',
            taskId: 'task-2',
            lotId: 'lot-2',
            laborTypeId: 'labor-1',
            date: DateTime.utc(2026, 11, 3),
            hectares: 10,
            hours: 2,
            status: 'PENDING',
          ),
        );
    await db
        .into(db.dailyReportItems)
        .insert(
          DailyReportItemsCompanion.insert(
            id: const Value('report-item-1'),
            dailyReportId: 'report-1',
            inputId: 'input-3',
            quantity: 4,
            unit: 'KG',
          ),
        );
    await db
        .into(db.machineUsages)
        .insert(
          MachineUsagesCompanion.insert(
            id: const Value('usage-1'),
            machineId: 'machine-3',
            taskId: 'task-4',
            operatorId: 'op-2',
            workDate: DateTime.utc(2026, 11, 4),
          ),
        );
  }

  /// Every catalog row, as sorted strings per table.
  Future<Map<String, List<String>>> snapshot() async {
    List<String> sorted(Iterable<String> rows) => rows.toList()..sort();
    return {
      'companies': sorted(
        (await db.select(db.companies).get()).map(
          (r) => '${r.id}|${r.name}|${r.cuit}',
        ),
      ),
      'clients': sorted(
        (await db.select(db.clients).get()).map((r) => '${r.id}|${r.name}'),
      ),
      'farms': sorted(
        (await db.select(db.farms).get()).map(
          (r) => '${r.id}|${r.clientId}|${r.name}|${r.surface}',
        ),
      ),
      'lots': sorted(
        (await db.select(db.lots).get()).map(
          (r) => '${r.id}|${r.farmId}|${r.name}|${r.area}',
        ),
      ),
      'laborTypes': sorted(
        (await db.select(db.laborTypes).get()).map((r) => '${r.id}|${r.name}'),
      ),
      'inputCategories': sorted(
        (await db.select(db.inputCategories).get()).map(
          (r) => '${r.id}|${r.name}|${r.active}',
        ),
      ),
      'inputs': sorted(
        (await db.select(db.inputs).get()).map(
          (r) => '${r.id}|${r.name}|${r.unit}|${r.categoryId}|${r.active}',
        ),
      ),
      'laborTypeCategories': sorted(
        (await db.select(db.laborTypeCategories).get()).map(
          (r) => '${r.laborTypeId}|${r.categoryId}',
        ),
      ),
      'machines': sorted(
        (await db.select(db.machines).get()).map(
          (r) => '${r.id}|${r.companyId}|${r.name}|${r.brand}|${r.status}',
        ),
      ),
      'tasks': sorted(
        (await db.select(db.tasks).get()).map(
          (r) => '${r.id}|${r.lotId}|${r.laborTypeId}|${r.status}',
        ),
      ),
      'taskOperators': sorted(
        (await db.select(db.taskOperators).get()).map(
          (r) => '${r.taskId}|${r.operatorId}',
        ),
      ),
      'recipes': sorted(
        (await db.select(db.recipes).get()).map(
          (r) =>
              '${r.id}|${r.lotId}|${r.date.toUtc().toIso8601String()}|${r.status}|${r.observations}',
        ),
      ),
      'recipeItems': sorted(
        (await db.select(db.recipeItems).get()).map(
          (r) =>
              '${r.id}|${r.recipeId}|${r.inputId}|${r.dose}|${r.unit}|${r.loadOrder}',
        ),
      ),
    };
  }

  test('first snapshot stores every row', () async {
    await repository.replaceWith(first());

    expect(await snapshot(), {
      'companies': ['company-1|Eliggi|30-1-1'],
      'clients': ['client-1|Cliente 1', 'client-2|Cliente 2'],
      'farms': [
        'farm-1|client-1|Campo 1|100.0',
        'farm-2|client-2|Campo 2|80.0',
      ],
      'lots': [
        'lot-1|farm-1|Lote 1|50.0',
        'lot-2|farm-1|Lote 2|30.0',
        'lot-3|farm-2|Lote 3|40.0',
      ],
      'laborTypes': ['labor-1|Siembra', 'labor-2|Pulverización'],
      'inputCategories': ['cat-1|Herbicidas|true', 'cat-2|Fertilizantes|false'],
      'inputs': [
        'input-1|Glifosato|L|cat-1|true',
        'input-2|Atrazina|KG|cat-1|true',
        'input-3|Urea|KG|cat-2|false',
      ],
      'laborTypeCategories': ['labor-1|cat-1', 'labor-2|cat-2'],
      'machines': [
        'machine-1|company-1|Tractor|JD|ACTIVE',
        'machine-2|company-1|Sembradora|null|MAINTENANCE',
        'machine-3|company-1|Pulverizadora|Pla|ACTIVE',
      ],
      'tasks': [
        'task-1|lot-1|labor-1|PENDING',
        'task-2|lot-2|labor-1|IN_PROGRESS',
        'task-3|lot-3|labor-2|PENDING',
        'task-4|lot-2|labor-1|IN_PROGRESS',
      ],
      'taskOperators': [
        'task-1|op-1',
        'task-1|op-2',
        'task-2|op-1',
        'task-3|op-3',
        'task-4|op-2',
      ],
      'recipes': [
        'recipe-1|lot-1|2026-11-01T00:00:00.000Z|ACTIVE|null',
        'recipe-2|lot-3|2026-11-02T00:00:00.000Z|ACTIVE|Dosis baja',
      ],
      'recipeItems': [
        'item-1|recipe-1|input-1|2.0|L|1',
        'item-2|recipe-1|input-2|1.5|L|2',
        'item-3|recipe-2|input-3|0.5|L|1',
      ],
    });
  });

  test('second snapshot upserts, replaces operators and items, and prunes '
      'what nothing local references', () async {
    await repository.replaceWith(first());
    await insertLocalRecords();

    await repository.replaceWith(second());

    expect(await snapshot(), {
      'companies': ['company-1|Eliggi SA|30-1-1'],
      'clients': ['client-1|Cliente 1'],
      'farms': ['farm-1|client-1|Campo 1|110.0'],
      'lots': ['lot-1|farm-1|Lote 1 bis|50.0', 'lot-2|farm-1|Lote 2|30.0'],
      'laborTypes': ['labor-1|Siembra'],
      // Category 2 stays: input 3 still points at it.
      'inputCategories': ['cat-1|Herbicidas|true', 'cat-2|Fertilizantes|false'],
      // Input 3 stays: the local daily report item used it.
      'inputs': [
        'input-1|Glifosato|L|cat-1|true',
        'input-3|Urea|KG|cat-2|false',
      ],
      'laborTypeCategories': ['labor-1|cat-1'],
      // Machine 3 stays: the local machine usage references it.
      'machines': [
        'machine-1|company-1|Tractor|JD|OUT_OF_SERVICE',
        'machine-3|company-1|Pulverizadora|Pla|ACTIVE',
      ],
      // Task 2 (daily report) and task 4 (machine usage) stay with their last
      // status; task 3 is deleted.
      'tasks': [
        'task-1|lot-1|labor-1|IN_PROGRESS',
        'task-2|lot-2|labor-1|IN_PROGRESS',
        'task-4|lot-2|labor-1|IN_PROGRESS',
        'task-5|lot-1|labor-1|PENDING',
      ],
      // Kept tasks lose their operators.
      'taskOperators': ['task-1|op-2', 'task-1|op-4', 'task-5|op-1'],
      'recipes': [
        'recipe-1|lot-1|2026-11-05T00:00:00.000Z|ACTIVE|Cambio de dosis',
      ],
      'recipeItems': [
        'item-1|recipe-1|input-1|2.5|L|1',
        'item-4|recipe-1|input-1|1.0|L|2',
      ],
    });
  });

  test('applying the same snapshot twice changes nothing', () async {
    await repository.replaceWith(first());
    await insertLocalRecords();
    await repository.replaceWith(second());
    final once = await snapshot();

    await repository.replaceWith(second());

    expect(await snapshot(), once);
  });

  test('a failure midway leaves the previous catalog intact', () async {
    await repository.replaceWith(first());
    await insertLocalRecords();
    final before = await snapshot();
    final second0 = second();
    // Two items with the same id break the last upsert step (recipe items),
    // after every other table was already written.
    final broken = FieldCatalog(
      companies: second0.companies,
      clients: second0.clients,
      farms: second0.farms,
      lots: second0.lots,
      laborTypes: second0.laborTypes,
      machines: second0.machines,
      tasks: second0.tasks,
      inputCategories: second0.inputCategories,
      inputs: second0.inputs,
      laborTypeCategories: second0.laborTypeCategories,
      recipes: [
        (
          id: 'recipe-1',
          lotId: 'lot-1',
          date: DateTime.utc(2026, 11, 5),
          observations: null,
          items: [
            item('item-9', 'input-1', 1, 1),
            item('item-9', 'input-1', 1, 2),
          ],
        ),
      ],
    );

    await expectLater(repository.replaceWith(broken), throwsA(anything));

    expect(await snapshot(), before);
  });
}
