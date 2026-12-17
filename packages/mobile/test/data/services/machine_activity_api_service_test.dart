import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mobile/data/repositories/http_machine_activity_repository.dart';
import 'package:mobile/data/services/machine_activity_api_service.dart';
import 'package:mobile/data/services/resilient_http_client.dart';
import 'package:mobile/domain/errors.dart';
import 'package:mobile/domain/models/enums.dart';
import 'package:mobile/domain/models/machine_activity.dart';

/// H20 — `HttpMachineActivityRepository` sends the
/// `RegisterMachineActivityInput` wire shape with the Spanish activity type and
/// `MachineActivityApiService` maps the HTTP outcome to sync exceptions.
void main() {
  MachineActivityApiService serviceFor(
    MockClient mock, {
    Duration? idleTimeout,
  }) =>
      MachineActivityApiService(
        client: idleTimeout == null
            ? mock
            : ResilientHttpClient(inner: mock, idleTimeout: idleTimeout),
        baseUrl: 'http://test.api',
      );

  Future<Map<String, dynamic>> bodySentFor(MachineActivity activity) async {
    late http.Request sent;
    final mock = MockClient((request) async {
      sent = request;
      return http.Response(jsonEncode({'id': 'server-id'}), 201);
    });
    await HttpMachineActivityRepository(apiService: serviceFor(mock))
        .push(activity, token: 'tok');

    expect(sent.method, 'POST');
    expect(sent.url.toString(), 'http://test.api/machine-activities');
    expect(sent.headers['Authorization'], 'Bearer tok');
    expect(sent.headers['Content-Type'], startsWith('application/json'));
    return jsonDecode(sent.body) as Map<String, dynamic>;
  }

  test('fuel activity -> COMBUSTIBLE body without null or unknown fields',
      () async {
    final body = await bodySentFor(MachineActivity(
      id: 'act-1',
      machineId: 'machine-1',
      type: MachineActivityType.FUEL,
      date: DateTime.utc(2026, 3, 8, 9),
      liters: 120,
      receipt: 'A-0001',
      companyId: 'company-1',
      observations: 'Carga en el campo',
    ));

    expect(body, {
      'id': 'act-1',
      'machineId': 'machine-1',
      'type': 'COMBUSTIBLE',
      'date': '2026-03-08T09:00:00.000Z',
      'liters': 120.0,
      'receipt': 'A-0001',
      'observations': 'Carga en el campo',
    });
  });

  test('repair activity -> REPARACION body with cost and spare parts',
      () async {
    final body = await bodySentFor(MachineActivity(
      id: 'act-2',
      machineId: 'machine-1',
      type: MachineActivityType.REPAIR,
      date: DateTime.utc(2026, 3, 9),
      cost: 15000,
      spareParts: 'Filtro de aceite',
    ));

    expect(body, {
      'id': 'act-2',
      'machineId': 'machine-1',
      'type': 'REPARACION',
      'date': '2026-03-09T00:00:00.000Z',
      'cost': 15000.0,
      'spareParts': 'Filtro de aceite',
    });
  });

  test('2xx completes without error', () async {
    final mock = MockClient((_) async => http.Response('{}', 201));

    await serviceFor(mock).create(token: 'tok', payload: const {});
  });

  test('401 -> SyncUnauthorizedException with the backend message', () async {
    final mock = MockClient((_) async =>
        http.Response(jsonEncode({'message': 'Unauthorized'}), 401));

    await expectLater(
      serviceFor(mock).create(token: 'tok', payload: const {}),
      throwsA(isA<SyncUnauthorizedException>()
          .having((e) => e.message, 'message', 'Unauthorized')),
    );
  });

  test('other 4xx -> SyncPermanentException with the backend message',
      () async {
    final mock = MockClient((_) async => http.Response(
          jsonEncode(
              {'message': 'Only fuel activities may be registered by OPERARIO'}),
          403,
        ));

    await expectLater(
      serviceFor(mock).create(token: 'tok', payload: const {}),
      throwsA(isA<SyncPermanentException>().having(
        (e) => e.message,
        'message',
        'Only fuel activities may be registered by OPERARIO',
      )),
    );
  });

  test('5xx -> SyncRetriableException', () async {
    final mock = MockClient((_) async => http.Response('oops', 500));

    await expectLater(
      serviceFor(mock).create(token: 'tok', payload: const {}),
      throwsA(isA<SyncRetriableException>()
          .having((e) => e.message, 'message', 'Error del servidor (500)')),
    );
  });

  test('network error -> SyncRetriableException', () async {
    final mock = MockClient((_) async {
      throw const SocketException('no network');
    });

    await expectLater(
      serviceFor(mock).create(token: 'tok', payload: const {}),
      throwsA(isA<SyncRetriableException>()),
    );
  });

  test('timeout -> SyncRetriableException', () async {
    final never = Completer<http.Response>();
    final mock = MockClient((_) => never.future);

    await expectLater(
      serviceFor(mock, idleTimeout: const Duration(milliseconds: 10))
          .create(token: 'tok', payload: const {}),
      throwsA(
        isA<SyncRetriableException>().having(
          (e) => e.message,
          'message',
          'El servidor no respondió a tiempo. Se reintentará.',
        ),
      ),
    );
  });
}
