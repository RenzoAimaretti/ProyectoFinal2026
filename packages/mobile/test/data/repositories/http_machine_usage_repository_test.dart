import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mobile/data/repositories/http_machine_usage_repository.dart';
import 'package:mobile/data/services/machine_usage_api_service.dart';
import 'package:mobile/domain/errors.dart';

/// H57 — `HttpMachineUsageRepository` through the real
/// `MachineUsageApiService` over a `MockClient`.
HttpMachineUsageRepository _repository(MockClientHandler handler) =>
    HttpMachineUsageRepository(
      apiService: MachineUsageApiService(
        client: MockClient(handler),
        baseUrl: 'http://test.api',
      ),
    );

const _payload = {'id': 'usage-1', 'machineId': 'machine-1', 'hours': 4.5};

void main() {
  test('push posts the payload unchanged with the bearer token', () async {
    late http.Request sent;
    final repository = _repository((request) async {
      sent = request;
      return http.Response('{}', 201);
    });

    await repository.push(_payload, token: 'access-token');

    expect(sent.method, 'POST');
    expect(sent.url.toString(), 'http://test.api/machine-usages');
    expect(sent.headers['Authorization'], 'Bearer access-token');
    expect(sent.headers['Content-Type'], startsWith('application/json'));
    expect(jsonDecode(sent.body), _payload);
  });

  group('push error mapping', () {
    Future<void> expectPushThrows(
      MockClientHandler handler,
      Matcher matcher,
    ) async {
      await expectLater(
        _repository(handler).push(_payload, token: 't'),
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
          (_) async => http.Response(jsonEncode({'message': 'bad hours'}), 400),
          isA<SyncPermanentException>().having(
            (e) => e.message,
            'message',
            'bad hours',
          ),
        );
      },
    );

    test('5xx becomes SyncRetriableException', () async {
      await expectPushThrows(
        (_) async => http.Response('', 500),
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
