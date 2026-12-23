/// Ids of the local records the server does not have yet (output port).
abstract interface class UnsentRecordReader {
  /// Records waiting to be sent.
  Stream<Set<String>> watchWaitingIds();

  /// Records waiting to be sent plus the ones the server rejected.
  Stream<Set<String>> watchUnsentIds();
}
