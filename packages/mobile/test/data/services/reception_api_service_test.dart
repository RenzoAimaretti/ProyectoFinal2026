import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mobile/data/repositories/http_reception_repository.dart';
import 'package:mobile/data/services/reception_api_service.dart';
import 'package:mobile/data/services/resilient_http_client.dart';
import 'package:mobile/domain/errors.dart';
import 'package:mobile/domain/models/enums.dart';
import 'package:mobile/domain/models/reception.dart';

/// H20 — `HttpReceptionRepository` sends the `CreateReceptionBody` wire shape
/// and `ReceptionApiService` maps the HTTP outcome to sync exceptions.
void main() {
  ReceptionApiService serviceFor(
    MockClient mock, {
    Duration? idleTimeout,
  }) =>
      ReceptionApiService(
        client: idleTimeout == null
            ? mock
            : ResilientHttpClient(inner: mock, idleTimeout: idleTimeout),
        baseUrl: 'http://test.api',
      );

  final reception = Reception(
    id: 'rec-1',
    clientId: 'client-1',
    date: DateTime.utc(2026, 6, 15, 10),
    status: ReceptionStatus.PENDING_VALIDATION,
  );
  const items = [
    ReceptionItem(inputId: 'input-1', quantity: 100, unit: 'L'),
    ReceptionItem(inputId: 'input-2', quantity: 25.5, unit: 'kg'),
  ];

  test('POST /receptions with the backend CreateReceptionBody', () async {
    late http.Request sent;
    final mock = MockClient((request) async {
      sent = request;
      return http.Response(jsonEncode({'id': 'server-id'}), 201);
    });
    final repository = HttpReceptionRepository(apiService: serviceFor(mock));

    await repository.push(reception, items, token: 'tok');

    expect(sent.method, 'POST');
    expect(sent.url.toString(), 'http://test.api/receptions');
    expect(sent.headers['Authorization'], 'Bearer tok');
    expect(sent.headers['Content-Type'], startsWith('application/json'));
    expect(jsonDecode(sent.body), {
      'id': 'rec-1',
      'clientId': 'client-1',
      'date': '2026-06-15T10:00:00.000Z',
      'items': [
        {'inputId': 'input-1', 'quantity': 100.0},
        {'inputId': 'input-2', 'quantity': 25.5},
      ],
    });
  });

  test('2xx completes without error', () async {
    final mock = MockClient((_) async => http.Response('{}', 200));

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
          jsonEncode({'message': 'items must contain at least one input'}),
          400,
        ));

    await expectLater(
      serviceFor(mock).create(token: 'tok', payload: const {}),
      throwsA(isA<SyncPermanentException>().having(
        (e) => e.message,
        'message',
        'items must contain at least one input',
      )),
    );
  });

  test('5xx -> SyncRetriableException', () async {
    final mock = MockClient((_) async => http.Response('oops', 503));

    await expectLater(
      serviceFor(mock).create(token: 'tok', payload: const {}),
      throwsA(isA<SyncRetriableException>()
          .having((e) => e.message, 'message', 'Error del servidor (503)')),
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
