import 'dart:async';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/data/services/resilient_http_client.dart';

/// H38 verifier probes with the real default client (IOClient) against a
/// local raw socket server: the abort must close the connection.
void main() {
  late ServerSocket server;
  late Uri url;
  final closed = <Completer<void>>[];

  /// Starts a server whose behaviour, once the request head is read, is
  /// [onRequest]. Records when each client socket is closed by the client.
  Future<void> serve(Future<void> Function(Socket socket) onRequest) async {
    server = await ServerSocket.bind(InternetAddress.loopbackIPv4, 0);
    url = Uri.parse('http://127.0.0.1:${server.port}/x');
    server.listen((socket) {
      final gone = Completer<void>();
      closed.add(gone);
      var head = '';
      var answered = false;
      socket.listen(
        (data) {
          head += String.fromCharCodes(data);
          if (!answered && head.contains('\r\n\r\n')) {
            answered = true;
            onRequest(socket).catchError((_) {});
          }
        },
        onDone: () {
          if (!gone.isCompleted) gone.complete();
        },
        onError: (_) {
          if (!gone.isCompleted) gone.complete();
        },
      );
    });
  }

  tearDown(() async {
    closed.clear();
    await server.close();
  });

  Future<T> guarded<T>(List<Object> uncaught, Future<T> Function() body) {
    final result = Completer<T>();
    runZonedGuarded(
      () => body().then(result.complete, onError: result.completeError),
      (error, _) => uncaught.add(error),
    );
    return result.future;
  }

  test('server never sends headers: TimeoutException and the socket is '
      'closed', () async {
    await serve((_) => Completer<void>().future);
    final uncaught = <Object>[];
    final client = ResilientHttpClient(
      idleTimeout: const Duration(milliseconds: 300),
      totalTimeout: const Duration(seconds: 5),
    );
    final watch = Stopwatch()..start();

    await expectLater(
      guarded(uncaught, () => client.get(url)),
      throwsA(isA<TimeoutException>()),
    );
    expect(watch.elapsed, lessThan(const Duration(seconds: 2)));
    await closed.single.future.timeout(const Duration(seconds: 2));
    await Future<void>.delayed(const Duration(milliseconds: 100));
    expect(uncaught, isEmpty);
    client.close();
  });

  test('server sends headers then stalls: TimeoutException and the socket '
      'is closed', () async {
    await serve((socket) async {
      socket.write('HTTP/1.1 200 OK\r\nContent-Length: 1000\r\n\r\nabc');
      await socket.flush();
    });
    final uncaught = <Object>[];
    final client = ResilientHttpClient(
      idleTimeout: const Duration(milliseconds: 300),
      totalTimeout: const Duration(seconds: 5),
    );

    await expectLater(
      guarded(uncaught, () => client.get(url)),
      throwsA(isA<TimeoutException>()),
    );
    await closed.single.future.timeout(const Duration(seconds: 2));
    await Future<void>.delayed(const Duration(milliseconds: 100));
    expect(uncaught, isEmpty);
    client.close();
  });

  test('server trickles forever faster than idle: total cap, socket closed',
      () async {
    await serve((socket) async {
      socket.write('HTTP/1.1 200 OK\r\nContent-Length: 100000\r\n\r\n');
      while (true) {
        await Future<void>.delayed(const Duration(milliseconds: 40));
        socket.write('x');
        await socket.flush();
      }
    });
    final uncaught = <Object>[];
    final client = ResilientHttpClient(
      idleTimeout: const Duration(milliseconds: 300),
      totalTimeout: const Duration(milliseconds: 800),
    );
    final watch = Stopwatch()..start();

    await expectLater(
      guarded(uncaught, () => client.get(url)),
      throwsA(isA<TimeoutException>()),
    );
    expect(watch.elapsed, greaterThanOrEqualTo(const Duration(milliseconds: 780)));
    expect(watch.elapsed, lessThan(const Duration(seconds: 2)));
    await closed.single.future.timeout(const Duration(seconds: 2));
    await Future<void>.delayed(const Duration(milliseconds: 100));
    expect(uncaught, isEmpty);
    client.close();
  });

  test('a slow but steady body completes past idleTimeout', () async {
    const size = 30;
    await serve((socket) async {
      socket.write('HTTP/1.1 200 OK\r\nContent-Length: $size\r\n\r\n');
      for (var i = 0; i < size; i++) {
        await Future<void>.delayed(const Duration(milliseconds: 40));
        socket.write('y');
        await socket.flush();
      }
    });
    final uncaught = <Object>[];
    final client = ResilientHttpClient(
      idleTimeout: const Duration(milliseconds: 300),
      totalTimeout: const Duration(seconds: 10),
    );
    final watch = Stopwatch()..start();

    final response = await guarded(uncaught, () => client.get(url));

    expect(watch.elapsed, greaterThan(const Duration(milliseconds: 900)));
    expect(response.statusCode, 200);
    expect(response.body, 'y' * size);
    expect(uncaught, isEmpty);
    client.close();
  });
}
