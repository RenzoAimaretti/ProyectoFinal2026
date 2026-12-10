import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mobile/data/repositories/http_reception_repository.dart';
import 'package:mobile/data/services/reception_api_service.dart';
import 'package:mobile/domain/errors.dart';
import 'package:mobile/domain/models/enums.dart';
import 'package:mobile/domain/models/reception.dart';

/// H57 — `HttpReceptionRepository` through the real `ReceptionApiService`
/// over a `MockClient`: wire request and the sync error mapping.
HttpReceptionRepository _repository(MockClientHandler handler) =>
    HttpReceptionRepository(
      apiService: ReceptionApiService(
        client: MockClient(handler),
        baseUrl: 'http://test.api',
      ),
    );

Reception _reception({String? id = 'reception-1'}) => Reception(
  id: id,
  operatorId: 'operator-1',
  clientId: 'client-1',
  date: DateTime.utc(2026, 3, 15, 13, 30),
  status: ReceptionStatus.PENDING_VALIDATION,
);

const _items = [
  ReceptionItem(inputId: 'input-1', quantity: 40, unit: 'kg'),
  ReceptionItem(inputId: 'input-2', quantity: 2.5, unit: 'L'),
];

void main() {
  test('push posts the wire payload with the bearer token', () async {
    late http.Request sent;
    final repository = _repository((request) async {
      sent = request;
      return http.Response('{}', 201);
    });

    await repository.push(_reception(), _items, token: 'access-token');

    expect(sent.method, 'POST');
    expect(sent.url.toString(), 'http://test.api/receptions');
    expect(sent.headers['Authorization'], 'Bearer access-token');
    expect(sent.headers['Content-Type'], startsWith('application/json'));
    // Status, unit and operator are not sent: the backend owns them.
    expect(jsonDecode(sent.body), {
      'id': 'reception-1',
      'clientId': 'client-1',
      'date': '2026-03-15T13:30:00.000Z',
      'items': [
        {'inputId': 'input-1', 'quantity': 40.0},
        {'inputId': 'input-2', 'quantity': 2.5},
      ],
    });
  });

  test('push converts a local date to UTC', () async {
    late Map<String, dynamic> body;
    final repository = _repository((request) async {
      body = jsonDecode(request.body) as Map<String, dynamic>;
      return http.Response('{}', 200);
    });
    final local = DateTime(2026, 3, 15, 10);

    await repository.push(
      Reception(
        id: 'r',
        clientId: 'client-1',
        date: local,
        status: ReceptionStatus.PENDING_VALIDATION,
      ),
      const [],
      token: 't',
    );

    expect(body['date'], local.toUtc().toIso8601String());
  });

  test('push of a reception without id omits the id field', () async {
    late Map<String, dynamic> body;
    final repository = _repository((request) async {
      body = jsonDecode(request.body) as Map<String, dynamic>;
      return http.Response('{}', 201);
    });

    await repository.push(_reception(id: null), _items, token: 't');

    expect(body.containsKey('id'), isFalse);
  });

  group('push error mapping', () {
    Future<void> expectPushThrows(
      MockClientHandler handler,
      Matcher matcher,
    ) async {
      await expectLater(
        _repository(handler).push(_reception(), _items, token: 't'),
        throwsA(matcher),
      );
    }

    test('401 becomes SyncUnauthorizedException', () async {
      await expectPushThrows(
        (_) async => http.Response(jsonEncode({'message': 'expired'}), 401),
        isA<SyncUnauthorizedException>().having(
          (e) => e.message,
          'message',
          'expired',
        ),
      );
    });

    test(
      '4xx becomes SyncPermanentException with the server message',
      () async {
        await expectPushThrows(
          (_) async =>
              http.Response(jsonEncode({'message': 'client not found'}), 422),
          isA<SyncPermanentException>().having(
            (e) => e.message,
            'message',
            'client not found',
          ),
        );
      },
    );

    test('5xx becomes SyncRetriableException', () async {
      await expectPushThrows(
        (_) async => http.Response('', 503),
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
