import 'dart:async';

import 'package:mobile/domain/repositories/photo_storage_repository.dart';
import 'package:mobile/domain/repositories/token_vault.dart';

/// In-memory [TokenVault] with hooks to fail or hold an operation, so tests
/// can interleave session writes the way they race in the app.
class FakeTokenVault implements TokenVault {
  SessionTokens? stored;
  int writes = 0;
  int deletes = 0;

  /// Thrown by the next [write] / [delete] when set.
  Object? writeError;
  Object? deleteError;

  /// When set, the next [write] waits for it after recording the call and
  /// before storing the value.
  Completer<void>? writeGate;

  /// Completes when a [write] is waiting on [writeGate].
  Completer<void> writeStarted = Completer<void>();

  /// How many of the next calls (read, write or delete) never complete, like
  /// a platform call that hangs (H74).
  int hangingCalls = 0;

  Future<void> _maybeHang() {
    if (hangingCalls == 0) return Future<void>.value();
    hangingCalls--;
    return Completer<void>().future;
  }

  @override
  Future<SessionTokens?> read() async {
    await _maybeHang();
    return stored;
  }

  @override
  Future<void> write(SessionTokens tokens) async {
    await _maybeHang();
    writes++;
    final error = writeError;
    if (error != null) throw error;
    final gate = writeGate;
    if (gate != null) {
      writeGate = null;
      if (!writeStarted.isCompleted) writeStarted.complete();
      await gate.future;
    }
    stored = tokens;
  }

  @override
  Future<void> delete() async {
    await _maybeHang();
    deletes++;
    final error = deleteError;
    if (error != null) throw error;
    stored = null;
  }
}

/// [PhotoFilesCleaner] that records the call and can fail.
class FakePhotoFilesCleaner implements PhotoFilesCleaner {
  FakePhotoFilesCleaner([this.calls]);

  /// Shared call log, to assert the order of the logout steps.
  final List<String>? calls;
  bool deleteAllCalled = false;
  Object? error;

  @override
  Future<void> deleteAll() async {
    calls?.add('photos.deleteAll');
    deleteAllCalled = true;
    final e = error;
    if (e != null) throw e;
  }
}
