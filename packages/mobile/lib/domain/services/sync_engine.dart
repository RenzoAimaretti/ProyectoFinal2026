import 'dart:async';

import '../errors.dart';
import '../models/sync_queue_item.dart';
import '../repositories/sync_queue_repository.dart';
import 'sync_delayer.dart';
import 'sync_entity_handler.dart';

/// Política de backoff exponencial (design §2.2).
///
/// Delay de cada reintento = `min(base·2^(attempt−1), maxDelay)`. A row gets
/// at most `maxAttempts` tries per cycle (counting the first); when they run
/// out it stays `PENDING` for the next cycle. 4xx no reintenta (lo decide el
/// handler lanzando [SyncPermanentException]).
class SyncBackoffPolicy {
  const SyncBackoffPolicy({
    this.base = const Duration(seconds: 2),
    this.factor = 2,
    this.maxDelay = const Duration(seconds: 30),
    this.maxAttempts = 5,
  });

  final Duration base;
  final int factor;
  final Duration maxDelay;
  final int maxAttempts;

  /// Delay a aplicar tras el intento número [attempts] (1-based).
  ///
  /// attempts=1 → base; attempts=2 → base·factor; … acotado a [maxDelay].
  Duration delayForAttempt(int attempts) {
    var seconds = base.inSeconds;
    for (var i = 1; i < attempts; i++) {
      seconds *= factor;
    }
    if (seconds > maxDelay.inSeconds) {
      seconds = maxDelay.inSeconds;
    }
    return Duration(seconds: seconds);
  }
}

/// Orquestador del outbox (push-only, genérico).
///
/// Drena `SyncQueue` en FIFO, despacha por `entity` a un registry de handlers
/// y aplica retry/backoff. No conoce entidades concretas ni drift/http: solo
/// depende de los puertos. `runCycle()` es la única API pública; sin timers.
/// The triggers (start-up, login, outbox writes, connectivity, app resume)
/// live in `SessionFlow` (`lib/app/session/session_flow.dart`); the engine is
/// built in the composition root (`lib/composition/app_dependencies.dart`).
class SyncEngine {
  SyncEngine({
    required SyncQueueRepository queue,
    required Map<String, SyncEntityHandler> handlers,
    required SyncDelayer delayer,
    SyncBackoffPolicy backoff = const SyncBackoffPolicy(),
  })  : _queue = queue,
        _handlers = handlers,
        _delayer = delayer,
        _backoff = backoff;

  final SyncQueueRepository _queue;
  final Map<String, SyncEntityHandler> _handlers;
  final SyncDelayer _delayer;
  final SyncBackoffPolicy _backoff;

  bool _running = false;
  bool _rerunRequested = false;

  /// Ejecuta un ciclo de sincronización. Guard contra reentrancia: si ya hay
  /// un ciclo en curso, esta llamada retorna enseguida.
  ///
  /// A call made while a cycle runs is not dropped (H56): it may come after
  /// the cycle's last empty read, so the running cycle runs once more when it
  /// finishes. Several such calls collapse into one extra run.
  Future<void> runCycle() async {
    if (_running) {
      _rerunRequested = true;
      return;
    }
    _running = true;
    try {
      do {
        _rerunRequested = false;
        await _run();
      } while (_rerunRequested);
    } finally {
      _running = false;
      _rerunRequested = false;
    }
  }

  Future<void> _run() async {
    await _queue.recoverInterrupted();
    final handledEntities = _handlers.keys.toSet();
    // Operation-scoped handlers (PHOTO sends only CREATE): their other rows
    // are never read, so they stay PENDING without blocking the queue.
    final handledOperations = {
      for (final entry in _handlers.entries)
        if (entry.value case final OperationScopedSyncHandler scoped)
          entry.key: scoped.operations,
    };

    while (true) {
      // Only rows some handler can send: rows of other entities (for example
      // PHOTO) stay PENDING without filling the batch and blocking the queue.
      final batch = await _queue.nextPendingBatch(
        limit: 10,
        entities: handledEntities,
        operations: handledOperations.isEmpty ? null : handledOperations,
      );
      if (batch.isEmpty) return;

      for (final item in batch) {
        final handler = _handlers[item.entity];
        if (handler == null) continue;

        await _queue.markProcessing(item.id);

        try {
          final keepGoing = await _processWithRetry(item, handler);
          if (!keepGoing) return;
        } on SyncPermanentException catch (e) {
          await _queue.markFailed(item.id, e.message);
        } on SyncSessionUnavailableException catch (e) {
          // Without a session nothing else can be sent either: leave the row
          // PENDING and stop until the operator logs back in.
          await _queue.requeue(item.id, e.message);
          return;
        } catch (e) {
          // A bug (a mapper, an unknown enum value in a local row) fails the
          // same way on every try: mark the row FAILED so the operator sees it
          // and the rows after it still go out (H39).
          await _queue.markFailed(item.id, 'Error inesperado: $e');
        }
      }
    }
  }

  /// Procesa una fila con retry in-place (design §2.1): el error retriable
  /// requeuea y reintenta la MISMA fila en memoria (no se re-lee el batch).
  ///
  /// A [SyncRetryNextCycleException] gets no in-place retry: the row is
  /// requeued and the cycle stops at once.
  ///
  /// Returns `false` when the retries of this cycle ran out: the row stays
  /// `PENDING` (a network failure never makes it `FAILED`, spec A5) and the
  /// cycle stops, since the next rows would hit the same outage. The next
  /// trigger (reconnect, resume, a new record) tries again.
  Future<bool> _processWithRetry(
    SyncQueueItem item,
    SyncEntityHandler handler,
  ) async {
    var tries = 0;
    while (true) {
      try {
        await handler.handle(item);
        await _queue.markDone(item.id);
        return true;
      } on SyncRetryNextCycleException catch (e) {
        await _queue.requeue(item.id, e.message);
        return false;
      } on SyncRetriableException catch (e) {
        tries += 1;
        await _queue.requeue(item.id, e.message);
        if (tries >= _backoff.maxAttempts) return false;
        await _delayer.delay(_backoff.delayForAttempt(tries));
      }
    }
  }
}
