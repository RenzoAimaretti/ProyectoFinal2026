import 'dart:async';
import 'dart:io';

/// Controls how a fake save behaves in widget tests: it either fails with
/// [error], waits until [release] is called, or goes through at once.
class SaveGate {
  /// Raw error thrown by the fake save, when set.
  Object? error;

  Completer<void>? _pending;

  /// Makes the next save wait until [release] is called.
  void hold() => _pending = Completer<void>();

  /// Lets a held save finish.
  void release() => _pending?.complete();

  /// Called by the fake before it stores anything.
  Future<void> pass() async {
    final pending = _pending;
    if (pending != null) await pending.future;
    final failure = error;
    if (failure != null) throw failure;
  }
}

/// A storage error whose text carries a device path, like the ones the local
/// database or the file system raise. It must never reach the screen.
const rawStorageError = FileSystemException(
  'Cannot open file',
  '/data/user/0/com.agrolify.mobile/app_flutter/agrolify.sqlite',
);

/// Device path inside [rawStorageError].
const rawStoragePath = '/data/user/0/com.agrolify.mobile';
