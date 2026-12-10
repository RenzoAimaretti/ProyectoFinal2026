import 'dart:async';
import 'dart:io' show HttpClient;

import 'package:http/http.dart' as http;
import 'package:http/io_client.dart';

/// HTTP client for a bad rural network (H38).
///
/// It tells a slow request from a stuck one:
/// - connecting gives up after [connectTimeout];
/// - the request fails when nothing arrives for [idleTimeout]: neither the
///   response headers nor the next piece of the body;
/// - [totalTimeout] caps a body that trickles forever.
///
/// A request that keeps receiving data goes on, however slow. On any timeout
/// the request is aborted (the socket is closed, not left downloading in the
/// background) and the caller gets a [TimeoutException], which every API
/// service already treats like a network failure.
///
/// Only [http.Request] (what `get` and `post` send) is made abortable; other
/// request types keep the timeouts but are not aborted.
class ResilientHttpClient extends http.BaseClient {
  ResilientHttpClient({
    http.Client? inner,
    Duration connectTimeout = defaultConnectTimeout,
    this.idleTimeout = defaultIdleTimeout,
    this.totalTimeout = defaultTotalTimeout,
  }) : _inner =
           inner ?? IOClient(HttpClient()..connectionTimeout = connectTimeout);

  static const defaultConnectTimeout = Duration(seconds: 15);
  static const defaultIdleTimeout = Duration(seconds: 30);
  static const defaultTotalTimeout = Duration(minutes: 3);

  final http.Client _inner;
  final Duration idleTimeout;
  final Duration totalTimeout;

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    final abort = Completer<void>();
    void cancel() {
      if (!abort.isCompleted) abort.complete();
    }

    final started = Stopwatch()..start();
    final http.StreamedResponse response;
    try {
      response = await _inner
          .send(_abortable(request, abort.future))
          .timeout(idleTimeout);
    } on TimeoutException {
      cancel();
      throw TimeoutException(
        'No response from ${request.url} within $idleTimeout',
        idleTimeout,
      );
    }

    return http.StreamedResponse(
      _guard(response.stream, totalTimeout - started.elapsed, cancel),
      response.statusCode,
      contentLength: response.contentLength,
      request: response.request,
      headers: response.headers,
      isRedirect: response.isRedirect,
      persistentConnection: response.persistentConnection,
      reasonPhrase: response.reasonPhrase,
    );
  }

  /// Passes [source] through, failing it when no piece arrives for
  /// [idleTimeout] or when [remaining] runs out.
  Stream<List<int>> _guard(
    Stream<List<int>> source,
    Duration remaining,
    void Function() cancel,
  ) {
    late final StreamController<List<int>> controller;
    StreamSubscription<List<int>>? subscription;
    Timer? deadline;

    void finish() {
      deadline?.cancel();
      if (!controller.isClosed) controller.close();
    }

    void fail(TimeoutException error) {
      cancel();
      subscription?.cancel().ignore();
      if (!controller.isClosed) controller.addError(error);
      finish();
    }

    controller = StreamController<List<int>>(
      onListen: () {
        deadline = Timer(
          remaining.isNegative ? Duration.zero : remaining,
          () => fail(
            TimeoutException('Response took longer than $totalTimeout',
                totalTimeout),
          ),
        );
        subscription = source
            .timeout(
              idleTimeout,
              onTimeout: (_) => fail(
                TimeoutException('No data for $idleTimeout', idleTimeout),
              ),
            )
            .listen(
              controller.add,
              onError: (Object error, StackTrace stack) {
                if (!controller.isClosed) controller.addError(error, stack);
                finish();
              },
              onDone: finish,
              cancelOnError: true,
            );
      },
      onPause: () => subscription?.pause(),
      onResume: () => subscription?.resume(),
      // Do not make the consumer wait for the source to cancel: a stuck
      // source may never finish cancelling, and with `cancelOnError` the
      // consumer only sees the timeout once the cancel completes. The abort
      // closes the socket anyway.
      onCancel: () {
        deadline?.cancel();
        subscription?.cancel().ignore();
      },
    );
    return controller.stream;
  }

  http.BaseRequest _abortable(http.BaseRequest request, Future<void> abort) {
    if (request is! http.Request || request is http.Abortable) return request;
    return http.AbortableRequest(request.method, request.url,
        abortTrigger: abort)
      ..headers.addAll(request.headers)
      ..bodyBytes = request.bodyBytes
      ..followRedirects = request.followRedirects
      ..maxRedirects = request.maxRedirects
      ..persistentConnection = request.persistentConnection;
  }

  @override
  void close() => _inner.close();
}
