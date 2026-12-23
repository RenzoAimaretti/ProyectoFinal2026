import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mobile/data/services/machine_service_counter_api_service.dart';
import 'package:mobile/domain/errors.dart';

import '../../clock_fakes.dart';

void main() {
  final now = DateTime(2026, 12, 23, 10);

  MachineServiceCounterApiService service(MockClient client) =>
      MachineServiceCounterApiService(
        client: client,
        baseUrl: 'http://test',
        clock: FixedClock(now),
      );

  Map<String, Object?> row(String id, {num? hoursLimit, num? hectaresLimit}) => {
    'id': id,
    'companyId': 'c1',
    'name': 'Tractor $id',
    'type': 'Tractor',
    'usageHours': 1840,
    'hectares': 2950,
    'hoursSinceService': 12.5,
    'hectaresSinceService': 30,
    // 22:30 of September 3rd in Argentina.
    'lastServiceAt': '2026-09-04T01:30:00.000Z',
    'hoursLimit': hoursLimit,
    'hectaresLimit': hectaresLimit,
    'due': false,
    'reasons': <String>[],
  };

  test('reads the counter since the last service, not the lifetime total', () async {
    final counters = await service(MockClient((request) async {
      expect(request.url.path, '/machines/alerts');
      expect(request.headers['Authorization'], 'Bearer tok');
      return http.Response(
        jsonEncode([
          row('m1', hoursLimit: 250),
          {...row('m2', hectaresLimit: 500.5), 'lastServiceAt': null},
        ]),
        200,
      );
    })).fetch(token: 'tok');

    expect(counters, hasLength(2));
    expect(counters[0].machineId, 'm1');
    expect(counters[0].companyId, 'c1');
    expect(counters[0].machineName, 'Tractor m1');
    expect(counters[0].hours, 12.5);
    expect(counters[0].hectares, 30);
    expect(counters[0].hoursLimit, 250);
    expect(counters[0].hectaresLimit, isNull);
    expect(counters[0].lastServiceDay, DateTime(2026, 9, 3));
    expect(counters[0].updatedAt, now);
    expect(counters[1].hectaresLimit, 500.5);
    expect(counters[1].lastServiceDay, isNull);
  });

  test('leaves out the machines whose type has no limit', () async {
    final counters = await service(
      MockClient((_) async => http.Response(jsonEncode([row('m1')]), 200)),
    ).fetch(token: 'tok');

    expect(counters, isEmpty);
  });

  test('an unexpected body is an error, never "no machines"', () async {
    for (final body in ['{}', 'null', '[{"id":"m1","hoursLimit":5}]', '<html>']) {
      await expectLater(
        service(MockClient((_) async => http.Response(body, 200)))
            .fetch(token: 'tok'),
        throwsA(isA<DomainException>()),
        reason: body,
      );
    }
  });

  test('a 401 asks for a new token and a network failure can be retried', () async {
    await expectLater(
      service(MockClient((_) async => http.Response('{}', 401)))
          .fetch(token: 'tok'),
      throwsA(isA<SyncUnauthorizedException>()),
    );
    await expectLater(
      service(MockClient((_) async => throw http.ClientException('offline')))
          .fetch(token: 'tok'),
      throwsA(isA<SyncRetriableException>()),
    );
  });
}
