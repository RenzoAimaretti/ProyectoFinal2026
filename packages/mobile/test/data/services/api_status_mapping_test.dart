import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mobile/data/services/daily_report_api_service.dart';
import 'package:mobile/data/services/field_catalog_api_service.dart';
import 'package:mobile/data/services/machine_activity_api_service.dart';
import 'package:mobile/data/services/machine_usage_api_service.dart';
import 'package:mobile/data/services/reception_api_service.dart';
import 'package:mobile/data/services/weather_api_service.dart';
import 'package:mobile/domain/errors.dart';

/// H48 — every API service maps an HTTP status to the same sync exception.
///
/// 408 (request timeout) and 429 (rate limited) are transient, so the row is
/// retried with backoff instead of ending `FAILED`; any other 4xx stays
/// permanent and 401 still asks the handler to refresh the token.
void main() {
  const base = 'http://test.api';

  http.Client respondWith(int status) => MockClient(
    (_) async => http.Response(jsonEncode({'message': 'm'}), status),
  );

  final calls = <String, Future<Object?> Function(http.Client client)>{
    'DailyReportApiService.create': (client) => DailyReportApiService(
      client: client,
      baseUrl: base,
    ).create(token: 't', payload: const {}),
    'DailyReportApiService.fetchAll': (client) => DailyReportApiService(
      client: client,
      baseUrl: base,
    ).fetchAll(token: 't'),
    'MachineUsageApiService.create': (client) => MachineUsageApiService(
      client: client,
      baseUrl: base,
    ).create(token: 't', payload: const {}),
    'MachineActivityApiService.create': (client) => MachineActivityApiService(
      client: client,
      baseUrl: base,
    ).create(token: 't', payload: const {}),
    'ReceptionApiService.create': (client) => ReceptionApiService(
      client: client,
      baseUrl: base,
    ).create(token: 't', payload: const {}),
    'FieldCatalogApiService.fetch': (client) =>
        FieldCatalogApiService(client: client, baseUrl: base).fetch(token: 't'),
    'WeatherApiService.fetchForLot': (client) => WeatherApiService(
      client: client,
      baseUrl: base,
    ).fetchForLot(token: 't', lotId: 'lot-1'),
  };

  final expected = <int, Matcher>{
    401: isA<SyncUnauthorizedException>(),
    400: isA<SyncPermanentException>(),
    404: isA<SyncPermanentException>(),
    408: isA<SyncRetriableException>(),
    409: isA<SyncPermanentException>(),
    429: isA<SyncRetriableException>(),
    500: isA<SyncRetriableException>(),
    503: isA<SyncRetriableException>(),
  };

  for (final call in calls.entries) {
    group(call.key, () {
      for (final MapEntry(key: status, value: matcher) in expected.entries) {
        test('$status → ${matcher.describe(StringDescription())}', () async {
          await expectLater(call.value(respondWith(status)), throwsA(matcher));
        });
      }
    });
  }
}
