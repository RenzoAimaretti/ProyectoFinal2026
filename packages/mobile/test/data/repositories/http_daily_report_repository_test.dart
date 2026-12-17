import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mobile/data/repositories/http_daily_report_repository.dart';
import 'package:mobile/data/services/daily_report_api_service.dart';
import 'package:mobile/domain/errors.dart';
import 'package:mobile/domain/models/daily_report.dart';
import 'package:mobile/domain/models/enums.dart';

/// H57 — `HttpDailyReportRepository` through the real `DailyReportApiService`
/// over a `MockClient`: wire request and the sync error mapping.
HttpDailyReportRepository _repository(MockClientHandler handler) =>
    HttpDailyReportRepository(
      apiService: DailyReportApiService(
        client: MockClient(handler),
        baseUrl: 'http://test.api',
      ),
    );

DailyReport _report({String? id = 'report-1'}) => DailyReport(
  id: id,
  operatorId: 'operator-1',
  companyId: 'company-1',
  taskId: 'task-1',
  lotId: 'lot-1',
  laborTypeId: 'labor-1',
  date: DateTime(2026, 3, 15),
  hectares: 12.5,
  hours: 7.25,
  status: DailyReportStatus.PENDING_APPROVAL,
);

const _items = [
  DailyReportItem(inputId: 'input-1', quantity: 3.5, unit: 'L'),
  DailyReportItem(inputId: 'input-2', quantity: 10, unit: 'kg'),
];

void main() {
  test('push posts the wire payload with the bearer token', () async {
    late http.Request sent;
    final repository = _repository((request) async {
      sent = request;
      return http.Response('{}', 201);
    });

    await repository.push(_report(), _items, token: 'access-token');

    expect(sent.method, 'POST');
    expect(sent.url.toString(), 'http://test.api/daily-reports');
    expect(sent.headers['Authorization'], 'Bearer access-token');
    expect(sent.headers['Content-Type'], startsWith('application/json'));
    expect(jsonDecode(sent.body), {
      'id': 'report-1',
      'taskId': 'task-1',
      // An explicit UTC instant, like receptions and machine activities: a
      // string without offset is read in the server's time zone (H68).
      'date': DateTime(2026, 3, 15).toUtc().toIso8601String(),
      'hectares': 12.5,
      'hours': 7.25,
      'items': [
        {'inputId': 'input-1', 'quantity': 3.5, 'unit': 'L'},
        {'inputId': 'input-2', 'quantity': 10.0, 'unit': 'kg'},
      ],
    });
  });

  test('push does not send fields the backend derives', () async {
    late Map<String, dynamic> body;
    final repository = _repository((request) async {
      body = jsonDecode(request.body) as Map<String, dynamic>;
      return http.Response('{}', 200);
    });

    await repository.push(_report(), const [], token: 't');

    expect(body.keys, isNot(contains('lotId')));
    expect(body.keys, isNot(contains('companyId')));
    expect(body.keys, isNot(contains('operatorId')));
    expect(body.keys, isNot(contains('laborTypeId')));
    expect(body['items'], isEmpty);
  });

  test(
    'push of a report without id throws permanent without a request',
    () async {
      var requests = 0;
      final repository = _repository((request) async {
        requests++;
        return http.Response('{}', 201);
      });

      expect(
        () => repository.push(_report(id: null), _items, token: 't'),
        throwsA(isA<SyncPermanentException>()),
      );
      expect(requests, 0);
    },
  );

  group('push error mapping', () {
    Future<void> expectPushThrows(
      MockClientHandler handler,
      Matcher matcher,
    ) async {
      await expectLater(
        _repository(handler).push(_report(), _items, token: 't'),
        throwsA(matcher),
      );
    }

    test(
      '401 becomes SyncUnauthorizedException with the server message',
      () async {
        await expectPushThrows(
          (_) async => http.Response(jsonEncode({'message': 'expired'}), 401),
          isA<SyncUnauthorizedException>().having(
            (e) => e.message,
            'message',
            'expired',
          ),
        );
      },
    );

    test(
      '4xx becomes SyncPermanentException with the server message',
      () async {
        await expectPushThrows(
          (_) async =>
              http.Response(jsonEncode({'message': 'task not found'}), 404),
          isA<SyncPermanentException>().having(
            (e) => e.message,
            'message',
            'task not found',
          ),
        );
      },
    );

    test('5xx becomes SyncRetriableException', () async {
      await expectPushThrows(
        (_) async => http.Response('<html>bad gateway</html>', 502),
        isA<SyncRetriableException>().having(
          (e) => e.message,
          'message',
          'Error del servidor (502)',
        ),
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
