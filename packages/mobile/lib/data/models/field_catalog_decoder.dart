import 'dart:convert';

import '../../domain/models/field_catalog.dart';
import 'enum_wire_mapper.dart';

/// Collections every `GET /catalog/field` response must carry.
const _collections = [
  'companies',
  'clients',
  'farms',
  'lots',
  'laborTypes',
  'machines',
  'tasks',
  'inputCategories',
  'inputs',
  'laborTypeCategories',
  'recipes',
];

/// Decodes the body of `GET /catalog/field` into a [FieldCatalog].
///
/// It is a top-level function so `compute` can run it on a background isolate
/// (H52): the catalog is large and decoding it on the main isolate drops
/// frames.
///
/// Returns `null` when the body is not an object carrying every collection:
/// the catalog is an authoritative snapshot, so a missing collection must not
/// be read as "empty" (that would delete local data). A malformed body or row
/// throws.
FieldCatalog? decodeFieldCatalog(String body) {
  final data = jsonDecode(body);
  if (data is! Map<String, dynamic> ||
      _collections.any((key) => data[key] is! List)) {
    return null;
  }
  return _parse(data);
}

FieldCatalog _parse(Map<String, dynamic> json) {
  List<Map<String, dynamic>> list(String key) {
    final value = json[key];
    if (value is! List) return const [];
    return value.whereType<Map<String, dynamic>>().toList();
  }

  double number(Object? value) => (value as num).toDouble();

  return FieldCatalog(
    companies: [
      for (final row in list('companies'))
        (
          id: row['id'] as String,
          name: row['name'] as String,
          cuit: (row['cuit'] as String?) ?? '',
        ),
    ],
    clients: [
      for (final row in list('clients'))
        (id: row['id'] as String, name: row['name'] as String),
    ],
    farms: [
      for (final row in list('farms'))
        (
          id: row['id'] as String,
          clientId: row['clientId'] as String,
          name: row['name'] as String,
          surface: (row['surface'] as num).toDouble(),
        ),
    ],
    lots: [
      for (final row in list('lots'))
        (
          id: row['id'] as String,
          farmId: row['farmId'] as String,
          name: row['name'] as String,
          area: (row['area'] as num).toDouble(),
        ),
    ],
    laborTypes: [
      for (final row in list('laborTypes'))
        (id: row['id'] as String, name: row['name'] as String),
    ],
    machines: [
      for (final row in list('machines'))
        if (machineStatusFromWire(row['status'] as String? ?? '')
            case final status?)
          (
            id: row['id'] as String,
            companyId: row['companyId'] as String,
            name: row['name'] as String,
            brand: row['brand'] as String?,
            status: status,
          ),
    ],
    tasks: [
      for (final row in list('tasks'))
        if (taskStatusFromWire(row['status'] as String? ?? '')
            case final status?)
          (
            id: row['id'] as String,
            lotId: row['lotId'] as String,
            laborTypeId: row['laborTypeId'] as String,
            status: status,
            operatorIds: [
              for (final operator in (row['operators'] as List? ?? const []))
                if (operator is Map && operator['id'] is String)
                  operator['id'] as String,
            ],
          ),
    ],
    inputCategories: [
      for (final row in list('inputCategories'))
        (
          id: row['id'] as String,
          name: row['name'] as String,
          active: (row['active'] as bool?) ?? true,
        ),
    ],
    inputs: [
      for (final row in list('inputs'))
        (
          id: row['id'] as String,
          name: row['name'] as String,
          unit: row['unit'] as String,
          categoryId: row['categoryId'] as String,
          active: (row['active'] as bool?) ?? true,
        ),
    ],
    laborTypeCategories: [
      for (final row in list('laborTypeCategories'))
        (
          laborTypeId: row['laborTypeId'] as String,
          categoryId: row['categoryId'] as String,
        ),
    ],
    recipes: [
      for (final row in list('recipes'))
        (
          id: row['id'] as String,
          lotId: row['lotId'] as String,
          date: DateTime.parse(row['date'] as String),
          observations: row['observations'] as String?,
          items: [
            for (final item in (row['items'] as List? ?? const []))
              if (item is Map<String, dynamic>)
                (
                  id: item['id'] as String,
                  inputId: item['inputId'] as String,
                  dose: number(item['dose']),
                  unit: item['unit'] as String?,
                  loadOrder: (item['loadOrder'] as num).toInt(),
                ),
          ],
        ),
    ],
  );
}
