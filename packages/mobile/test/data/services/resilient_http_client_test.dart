import 'dart:async';
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mobile/data/services/auth_api_service.dart';
import 'package:mobile/data/services/machine_usage_api_service.dart';
import 'package:mobile/data/services/resilient_http_client.dart';
import 'package:mobile/domain/errors.dart';

/// H38: on a bad rural network a request that is slow but still receiving
/// data must go on; one that is stuck must fail fast and be aborted.
void main() {
  const idle = Duration(milliseconds: 200);
  const total = Duration(milliseconds: 900);
  final url = Uri.parse('http://t.api/x');

  /// Inner client whose handler sees the real outgoing request and records
  /// whether the wrapper aborted it.
  ({MockClient client, List<bool> aborted}) inner(
    Future<http.StreamedResponse> Function(http.BaseRequest request) respond,
  ) {
    final aborted = <bool>[];
    final client = MockClient.streaming((request, _) {
      if (request is http.Abortable) {
        final trigger = request.abortTrigger;
        aborted.add(false);
        final index = aborted.length - 1;
        trigger?.then((_) => aborted[index] = true);
      }
      return respond(request);
    });
    return (client: client, aborted: aborted);
  }

  ResilientHttpClient sut(http.Client inner) => ResilientHttpClient(
    inner: inner,
    idleTimeout: idle,
    totalTimeout: total,
  );

  /// A body that sends [chunks] pieces, one every [every], and then either
  /// ends or stays open forever.
  Stream<List<int>> body(int chunks, Duration every, {bool end = true}) async* {
    for (var i = 0; i < chunks; i++) {
      await Future<void>.delayed(every);
      yield utf8.encode('$i,');
    }
    if (!end) await Completer<void>().future;
  }

  test('defaults: 15 s to connect, 30 s without data, 3 min in total', () {
    expect(ResilientHttpClient.defaultConnectTimeout, const Duration(seconds: 15));
    expect(ResilientHttpClient.defaultIdleTimeout, const Duration(seconds: 30));
    expect(ResilientHttpClient.defaultTotalTimeout, const Duration(minutes: 3));
  });

  test('a slow body that keeps arriving completes, even past the idle '
      'timeout in total', () async {
    final mock = inner(
      (_) async => http.StreamedResponse(
        body(10, const Duration(milliseconds: 40)), // 400 ms > idle
        200,
      ),
    );

    final response = await sut(mock.client).get(url);

    expect(response.statusCode, 200);
    expect(response.body, '0,1,2,3,4,5,6,7,8,9,');
    expect(mock.aborted, [false]);
  });

  test('no response headers within the idle timeout: TimeoutException and '
      'the request is aborted', () async {
    final mock = inner((_) => Completer<http.StreamedResponse>().future);

    await expectLater(
      sut(mock.client).get(url),
      throwsA(isA<TimeoutException>()),
    );
    await Future<void>.delayed(Duration.zero);
    expect(mock.aborted, [true]);
  });

  test('a body that stops arriving: TimeoutException and the request is '
      'aborted', () async {
    final mock = inner(
      (_) async => http.StreamedResponse(
        body(2, const Duration(milliseconds: 10), end: false),
        200,
      ),
    );

    await expectLater(
      sut(mock.client).get(url),
      throwsA(isA<TimeoutException>()),
    );
    await Future<void>.delayed(Duration.zero);
    expect(mock.aborted, [true]);
  });

  test('a body that trickles forever stops at the total timeout and the '
      'request is aborted', () async {
    final mock = inner(
      (_) async => http.StreamedResponse(
        body(1000, const Duration(milliseconds: 30)),
        200,
      ),
    );
    final watch = Stopwatch()..start();

    await expectLater(
      sut(mock.client).get(url),
      throwsA(isA<TimeoutException>()),
    );
    expect(watch.elapsed, lessThan(total * 2));
    await Future<void>.delayed(Duration.zero);
    expect(mock.aborted, [true]);
  });

  test('method, headers, body and status pass through unchanged', () async {
    late http.BaseRequest seen;
    late List<int> seenBody;
    final client = MockClient.streaming((request, bodyStream) async {
      seen = request;
      seenBody = await bodyStream.toBytes();
      return http.StreamedResponse(
        Stream.value(utf8.encode('{"ok":true}')),
        409,
        headers: {'content-type': 'application/json'},
      );
    });

    final response = await sut(client).post(
      url,
      headers: {'Authorization': 'Bearer t'},
      body: jsonEncode({'a': 1}),
    );

    expect(seen.method, 'POST');
    expect(seen.url, url);
    expect(seen.headers['Authorization'], 'Bearer t');
    expect(utf8.decode(seenBody), '{"a":1}');
    expect(response.statusCode, 409);
    expect(response.body, '{"ok":true}');
    expect(response.headers['content-type'], 'application/json');
  });

  test('an error from the inner client passes through and is not reported '
      'as a timeout', () async {
    final client = MockClient.streaming(
      (_, _) async => throw http.ClientException('Connection refused'),
    );

    await expectLater(
      sut(client).get(url),
      throwsA(isA<http.ClientException>()),
    );
  });

  group('through the API services', () {
    MockClient hanging() =>
        MockClient((_) => Completer<http.Response>().future);

    test('a stuck refresh is a connection failure (no status), so the '
        'session is kept', () async {
      final auth = AuthApiService(
        client: sut(hanging()),
        baseUrl: 'http://t.api',
      );

      await expectLater(
        auth.refresh('ref'),
        throwsA(
          isA<AuthException>().having((e) => e.statusCode, 'statusCode', null),
        ),
      );
    });

    test('a stuck push is retriable', () async {
      final usage = MachineUsageApiService(
        client: sut(hanging()),
        baseUrl: 'http://t.api',
      );

      await expectLater(
        usage.create(token: 't', payload: const {}),
        throwsA(isA<SyncRetriableException>()),
      );
    });
  });
}
