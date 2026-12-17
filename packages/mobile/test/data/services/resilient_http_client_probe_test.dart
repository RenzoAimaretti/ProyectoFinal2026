import 'dart:async';
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mobile/data/services/resilient_http_client.dart';

/// H38 verifier probes: event ordering, abort, timer hygiene and request
/// copying of [ResilientHttpClient], through its public interface.
void main() {
  final url = Uri.parse('http://t.api/x');

  group('timeouts fail once, abort, and leave no error or timer behind', () {
    test('no headers within idleTimeout', () async {
      final probe = _Probe();
      final aborted = <bool>[];
      final client = ResilientHttpClient(
        inner: _recordingAbort(
          aborted,
          (_) => Completer<http.StreamedResponse>().future,
        ),
        idleTimeout: const Duration(milliseconds: 100),
        totalTimeout: const Duration(seconds: 5),
      );

      final events = await probe.consume(() => client.send(http.Request('GET', url)));

      expect(events.sendError, isA<TimeoutException>());
      expect(
        (events.sendError! as TimeoutException).duration,
        const Duration(milliseconds: 100),
      );
      await probe.settle();
      expect(aborted, [true]);
      expect(probe.uncaught, isEmpty);
      expect(probe.liveTimers, isEmpty);
    });

    test('body stalls after one chunk', () async {
      final probe = _Probe();
      final aborted = <bool>[];
      final client = ResilientHttpClient(
        inner: _recordingAbort(aborted, (_) async {
          final body = StreamController<List<int>>();
          body.add(utf8.encode('a'));
          return http.StreamedResponse(body.stream, 200);
        }),
        idleTimeout: const Duration(milliseconds: 100),
        totalTimeout: const Duration(seconds: 5),
      );

      final events = await probe.consume(() => client.send(http.Request('GET', url)));

      expect(events.log, ['data:a', 'error:TimeoutException', 'done']);
      await probe.settle();
      expect(aborted, [true]);
      expect(probe.uncaught, isEmpty);
      expect(probe.liveTimers, isEmpty);
    });

    test('total cap applies while chunks arrive faster than idleTimeout',
        () async {
      final probe = _Probe();
      final aborted = <bool>[];
      final client = ResilientHttpClient(
        inner: _recordingAbort(
          aborted,
          (_) async => http.StreamedResponse(
            Stream.periodic(const Duration(milliseconds: 20), (i) => [65]),
            200,
          ),
        ),
        idleTimeout: const Duration(milliseconds: 200),
        totalTimeout: const Duration(milliseconds: 500),
      );
      final watch = Stopwatch()..start();

      final events = await probe.consume(() => client.send(http.Request('GET', url)));

      expect(watch.elapsed, greaterThanOrEqualTo(const Duration(milliseconds: 480)));
      expect(watch.elapsed, lessThan(const Duration(milliseconds: 900)));
      expect(events.log.where((e) => e.startsWith('error')),
          ['error:TimeoutException']);
      expect(events.log.last, 'done');
      expect(events.errors.single, isA<TimeoutException>().having(
          (e) => e.duration, 'duration', const Duration(milliseconds: 500)));
      await probe.settle();
      expect(aborted, [true]);
      expect(probe.uncaught, isEmpty);
      expect(probe.liveTimers, isEmpty);
    });

    test('time waiting for headers counts against the total', () async {
      final probe = _Probe();
      final client = ResilientHttpClient(
        inner: MockClient.streaming((_, _) async {
          await Future<void>.delayed(const Duration(milliseconds: 350));
          return http.StreamedResponse(
            Stream.periodic(const Duration(milliseconds: 20), (i) => [65]),
            200,
          );
        }),
        idleTimeout: const Duration(milliseconds: 400),
        totalTimeout: const Duration(milliseconds: 600),
      );
      final watch = Stopwatch()..start();

      final events = await probe.consume(() => client.send(http.Request('GET', url)));

      // 600 ms from send, i.e. about 250 ms after the headers, not 600 ms
      // after them.
      expect(watch.elapsed, greaterThanOrEqualTo(const Duration(milliseconds: 580)));
      expect(watch.elapsed, lessThan(const Duration(milliseconds: 850)));
      expect(events.errors.single, isA<TimeoutException>());
      await probe.settle();
      expect(probe.uncaught, isEmpty);
      expect(probe.liveTimers, isEmpty);
    });
  });

  group('no double or late events', () {
    // Each offset puts the end of the body around the deadline, on both sides.
    for (final offsetMs in [-3, -2, -1, 0, 1, 2, 3]) {
      test('body ends ${offsetMs}ms from the total deadline', () async {
        final probe = _Probe();
        const total = Duration(milliseconds: 120);
        final client = ResilientHttpClient(
          inner: MockClient.streaming((_, _) async {
            final body = StreamController<List<int>>();
            body.add([65]);
            Timer(total + Duration(milliseconds: offsetMs), () {
              if (!body.isClosed) {
                body.add([66]);
                body.close();
              }
            });
            return http.StreamedResponse(body.stream, 200);
          }),
          idleTimeout: const Duration(seconds: 5),
          totalTimeout: total,
        );

        final events = await probe.consume(() => client.send(http.Request('GET', url)));

        expect(events.isWellFormed, isTrue, reason: '${events.log}');
        await probe.settle();
        expect(probe.uncaught, isEmpty);
        expect(probe.liveTimers, isEmpty);
      });

      test('body ends ${offsetMs}ms from the idle deadline', () async {
        final probe = _Probe();
        const idle = Duration(milliseconds: 120);
        final client = ResilientHttpClient(
          inner: MockClient.streaming((_, _) async {
            final body = StreamController<List<int>>();
            Timer(idle + Duration(milliseconds: offsetMs), () {
              if (!body.isClosed) body.close();
            });
            return http.StreamedResponse(body.stream, 200);
          }),
          idleTimeout: idle,
          totalTimeout: const Duration(seconds: 5),
        );

        final events = await probe.consume(() => client.send(http.Request('GET', url)));

        expect(events.isWellFormed, isTrue, reason: '${events.log}');
        await probe.settle();
        expect(probe.uncaught, isEmpty);
        expect(probe.liveTimers, isEmpty);
      });
    }

    test('a body error is passed once, is not a timeout, and does not abort',
        () async {
      final probe = _Probe();
      final aborted = <bool>[];
      final client = ResilientHttpClient(
        inner: _recordingAbort(aborted, (_) async {
          final body = StreamController<List<int>>();
          body.add([65]);
          Timer(const Duration(milliseconds: 20), () {
            body.addError(http.ClientException('reset'));
            body.add([66]); // after the error: must not reach the consumer
            body.close();
          });
          return http.StreamedResponse(body.stream, 200);
        }),
        idleTimeout: const Duration(milliseconds: 100),
        totalTimeout: const Duration(milliseconds: 300),
      );

      final events = await probe.consume(() => client.send(http.Request('GET', url)));

      expect(events.log, ['data:A', 'error:ClientException', 'done']);
      // Outlive both deadlines: neither may fire into a finished stream.
      await Future<void>.delayed(const Duration(milliseconds: 400));
      expect(aborted, [false]);
      expect(probe.uncaught, isEmpty);
      expect(probe.liveTimers, isEmpty);
    });

    test('the consumer cancels early: source cancelled, no timer left',
        () async {
      final probe = _Probe();
      final sourceCancelled = Completer<void>();
      final client = ResilientHttpClient(
        inner: MockClient.streaming((_, _) async {
          final body = StreamController<List<int>>(
            onCancel: sourceCancelled.complete,
          );
          body.add([65]);
          return http.StreamedResponse(body.stream, 200);
        }),
        idleTimeout: const Duration(milliseconds: 100),
        totalTimeout: const Duration(milliseconds: 300),
      );

      final log = <String>[];
      await probe.run(() async {
        final response = await client.send(http.Request('GET', url));
        final done = Completer<void>();
        late StreamSubscription<List<int>> sub;
        sub = response.stream.listen(
          (d) {
            log.add('data');
            sub.cancel().then((_) => done.complete());
          },
          onError: (Object e) => log.add('error:$e'),
          onDone: () => log.add('done'),
        );
        await done.future;
      });

      await sourceCancelled.future.timeout(const Duration(seconds: 1));
      await Future<void>.delayed(const Duration(milliseconds: 400));
      expect(log, ['data']);
      expect(probe.uncaught, isEmpty);
      expect(probe.liveTimers, isEmpty);
    });

    test('a consumer pause longer than idleTimeout is not a stall', () async {
      final probe = _Probe();
      final client = ResilientHttpClient(
        inner: MockClient.streaming(
          (_, _) async => http.StreamedResponse(
            Stream.fromIterable([
              [65],
              [66],
              [67],
            ]),
            200,
          ),
        ),
        idleTimeout: const Duration(milliseconds: 100),
        totalTimeout: const Duration(seconds: 5),
      );

      final log = <String>[];
      await probe.run(() async {
        final response = await client.send(http.Request('GET', url));
        final done = Completer<void>();
        late StreamSubscription<List<int>> sub;
        sub = response.stream.listen(
          (d) {
            log.add('data:${String.fromCharCodes(d)}');
            if (d.first == 65) {
              sub.pause(Future<void>.delayed(const Duration(milliseconds: 350)));
            }
          },
          onError: (Object e) => log.add('error:${e.runtimeType}'),
          onDone: done.complete,
        );
        await done.future;
      });

      expect(log, ['data:A', 'data:B', 'data:C']);
      await probe.settle();
      expect(probe.uncaught, isEmpty);
      expect(probe.liveTimers, isEmpty);
    });
  });

  group('the AbortableRequest copy', () {
    test('keeps every field of an http.Request', () async {
      late http.BaseRequest seen;
      late List<int> seenBody;
      final client = ResilientHttpClient(
        inner: MockClient.streaming((request, body) async {
          seen = request;
          seenBody = await body.toBytes();
          return http.StreamedResponse(const Stream.empty(), 204);
        }),
      );
      final original = http.Request('PATCH', url)
        ..encoding = latin1
        ..headers['X-Trace'] = 'abc'
        ..body = 'año'
        ..followRedirects = false
        ..maxRedirects = 7
        ..persistentConnection = false;

      await client.send(original);

      expect(seen, isA<http.Abortable>());
      expect(seen, isNot(same(original)));
      expect(seen.method, 'PATCH');
      expect(seen.url, url);
      expect(seen.headers, original.headers);
      expect(seen.headers['content-type'], 'text/plain; charset=iso-8859-1');
      expect((seen as http.Request).encoding, latin1);
      expect(seenBody, latin1.encode('año'));
      expect(seen.contentLength, 3);
      expect(seen.followRedirects, isFalse);
      expect(seen.maxRedirects, 7);
      expect(seen.persistentConnection, isFalse);
    });

    test('other request types pass through as the same instance', () async {
      final seen = <http.BaseRequest>[];
      final client = ResilientHttpClient(
        inner: MockClient.streaming((request, body) async {
          seen.add(request);
          await body.drain<void>();
          return http.StreamedResponse(const Stream.empty(), 204);
        }),
      );
      final streamed = http.StreamedRequest('POST', url);
      unawaited(streamed.sink.close());
      final multipart = http.MultipartRequest('POST', url)..fields['a'] = 'b';
      final abortable = http.AbortableRequest('GET', url);

      await client.send(streamed);
      await client.send(multipart);
      await client.send(abortable);

      expect(seen[0], same(streamed));
      expect(seen[1], same(multipart));
      expect(seen[2], same(abortable));
    });
  });
}

/// Inner client that records, per request, whether its abort trigger fired.
http.Client _recordingAbort(
  List<bool> aborted,
  Future<http.StreamedResponse> Function(http.BaseRequest) respond,
) =>
    MockClient.streaming((request, _) {
      if (request case http.Abortable(:final abortTrigger?)) {
        final index = aborted.length;
        aborted.add(false);
        abortTrigger.then((_) => aborted[index] = true);
      }
      return respond(request);
    });

class _Events {
  final log = <String>[];
  final errors = <Object>[];
  Object? sendError;

  /// At most one error, nothing after done, done last.
  bool get isWellFormed {
    if (sendError != null) return log.isEmpty;
    if (log.isEmpty || log.last != 'done') return false;
    if (log.where((e) => e == 'done').length != 1) return false;
    return log.where((e) => e.startsWith('error')).length <= 1;
  }
}

/// Runs code in a zone that records uncaught errors and every timer.
class _Probe {
  final uncaught = <Object>[];
  final _timers = <Timer>[];

  List<Timer> get liveTimers => _timers.where((t) => t.isActive).toList();

  Future<T> run<T>(Future<T> Function() body) {
    final result = Completer<T>();
    runZonedGuarded(
      () => body().then(result.complete, onError: result.completeError),
      (error, _) => uncaught.add(error),
      zoneSpecification: ZoneSpecification(
        createTimer: (self, parent, zone, duration, callback) {
          final timer = parent.createTimer(zone, duration, callback);
          _timers.add(timer);
          return timer;
        },
        createPeriodicTimer: (self, parent, zone, duration, callback) {
          final timer = parent.createPeriodicTimer(zone, duration, callback);
          _timers.add(timer);
          return timer;
        },
      ),
    );
    return result.future;
  }

  /// Sends, then listens to the body raw, recording every event in order.
  Future<_Events> consume(Future<http.StreamedResponse> Function() send) async {
    final events = _Events();
    await run(() async {
      final http.StreamedResponse response;
      try {
        response = await send();
      } catch (e) {
        events.sendError = e;
        return;
      }
      final done = Completer<void>();
      response.stream.listen(
        (d) => events.log.add('data:${String.fromCharCodes(d)}'),
        onError: (Object e) {
          events.errors.add(e);
          events.log.add('error:${e.runtimeType}');
        },
        onDone: () {
          events.log.add('done');
          done.complete();
        },
      );
      await done.future;
      // Give a late event the chance to show up.
      await Future<void>.delayed(const Duration(milliseconds: 50));
    });
    return events;
  }

  /// Lets pending microtasks and cancelled timers settle. Periodic test
  /// sources are cancelled with the subscription.
  Future<void> settle() =>
      Future<void>.delayed(const Duration(milliseconds: 100));
}
