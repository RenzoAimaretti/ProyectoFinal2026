import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mobile/data/repositories/http_machine_activity_repository.dart';
import 'package:mobile/data/services/machine_activity_api_service.dart';
import 'package:mobile/domain/errors.dart';
import 'package:mobile/domain/models/enums.dart';
import 'package:mobile/domain/models/machine_activity.dart';

/// H57 — `HttpMachineActivityRepository` through the real
/// `MachineActivityApiService` over a `MockClient`.
HttpMachineActivityRepository _repository(MockClientHandler handler) =>
    HttpMachineActivityRepository(
      apiService: MachineActivityApiService(
        client: MockClient(handler),
        baseUrl: 'http://test.api',
      ),
    );

final _fuel = MachineActivity(
  id: 'activity-1',
  operatorId: 'operator-1',
  companyId: 'company-1',
  machineId: 'machine-1',
  type: MachineActivityType.fuel,
  date: DateTime.utc(2026, 3, 15, 8),
  liters: 120.5,
  receipt: 'R-001',
);

void main() {
  test('push posts the fuel activity with the Spanish type', () async {
    late http.Request sent;
    final repository = _repository((request) async {
      sent = request;
      return http.Response('{}', 201);
    });

    await repository.push(_fuel, token: 'access-token');

    expect(sent.method, 'POST');
    expect(sent.url.toString(), 'http://test.api/machine-activities');
    expect(sent.headers['Authorization'], 'Bearer access-token');
    expect(sent.headers['Content-Type'], startsWith('application/json'));
    // Only non-null fields; company and operator come from the token.
    expect(jsonDecode(sent.body), {
      'id': 'activity-1',
      'machineId': 'machine-1',
      'type': 'COMBUSTIBLE',
      'date': '2026-03-15T08:00:00.000Z',
      'liters': 120.5,
      'receipt': 'R-001',
    });
  });

  test('push sends every optional field that has a value', () async {
    late Map<String, dynamic> body;
    final repository = _repository((request) async {
      body = jsonDecode(request.body) as Map<String, dynamic>;
      return http.Response('{}', 200);
    });

    await repository.push(
      MachineActivity(
        machineId: 'machine-2',
        type: MachineActivityType.repair,
        date: DateTime.utc(2026, 3, 16),
        cost: 5000,
        spareParts: 'filter',
        usageHours: 3,
        hectares: 4.5,
        observations: 'noisy',
      ),
      token: 't',
    );

    expect(body, {
      'machineId': 'machine-2',
      'type': 'REPARACION',
      'date': '2026-03-16T00:00:00.000Z',
      'cost': 5000.0,
      'spareParts': 'filter',
      'usageHours': 3.0,
      'hectares': 4.5,
      'observations': 'noisy',
    });
  });

  group('push error mapping', () {
    Future<void> expectPushThrows(
      MockClientHandler handler,
      Matcher matcher,
    ) async {
      await expectLater(
        _repository(handler).push(_fuel, token: 't'),
        throwsA(matcher),
      );
    }

    test('401 becomes SyncUnauthorizedException', () async {
      await expectPushThrows(
        (_) async => http.Response(jsonEncode({'message': 'expired'}), 401),
        isA<SyncUnauthorizedException>(),
      );
    });

    test(
      '4xx becomes SyncPermanentException with the server message',
      () async {
        await expectPushThrows(
          (_) async =>
              http.Response(jsonEncode({'message': 'machine inactive'}), 400),
          isA<SyncPermanentException>().having(
            (e) => e.message,
            'message',
            'machine inactive',
          ),
        );
      },
    );

    test('5xx becomes SyncRetriableException', () async {
      await expectPushThrows(
        (_) async => http.Response('oops', 500),
        isA<SyncRetriableException>(),
      );
    });

    test('a network exception becomes SyncRetriableException', () async {
      await expectPushThrows(
        (_) async => throw const SocketException('offline'),
        isA<SyncRetriableException>(),
      );
    });
  });
}
