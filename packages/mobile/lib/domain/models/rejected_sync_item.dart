/// Kind of local record behind a rejected sync row.
enum RejectedSyncKind {
  dailyReport,
  machineUsage,
  reception,
  machineActivity,

  /// A queue entity with no dedicated kind (it should not happen today).
  other,
}

/// A record the server rejected for good (`FAILED` row of the outbox).
///
/// [queueId] identifies the outbox row; [date] is the record date when the
/// record has one and still exists; [message] is the server reason.
class RejectedSyncItem {
  const RejectedSyncItem({
    required this.queueId,
    required this.kind,
    this.date,
    this.message,
  });

  final String queueId;
  final RejectedSyncKind kind;
  final DateTime? date;
  final String? message;

  @override
  bool operator ==(Object other) =>
      other is RejectedSyncItem &&
      other.queueId == queueId &&
      other.kind == kind &&
      other.date == date &&
      other.message == message;

  @override
  int get hashCode => Object.hash(queueId, kind, date, message);
}
