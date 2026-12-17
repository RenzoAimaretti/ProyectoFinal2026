/// Kind of local record behind a rejected sync row.
enum RejectedSyncKind {
  dailyReport,
  machineUsage,
  reception,
  machineActivity,

  /// A photo of a reception (S8.6).
  receptionPhoto,

  /// A photo of a daily report (S8.6).
  dailyReportPhoto,

  /// A queue entity with no dedicated kind (it should not happen today).
  other,
}

/// A record the server rejected for good (`FAILED` row of the outbox).
///
/// [queueId] identifies the outbox row; [recordId] is the id of the local
/// record it sends (to mark it in its own list); [date] is the record date
/// when the record has one and still exists; [detail] says which record it
/// is (machine, task, client) so two rejections of the same kind can be told
/// apart; [message] is the server reason.
class RejectedSyncItem {
  const RejectedSyncItem({
    required this.queueId,
    required this.kind,
    this.recordId,
    this.date,
    this.detail,
    this.message,
  });

  final String queueId;
  final RejectedSyncKind kind;
  final String? recordId;
  final DateTime? date;
  final String? detail;
  final String? message;

  @override
  bool operator ==(Object other) =>
      other is RejectedSyncItem &&
      other.queueId == queueId &&
      other.kind == kind &&
      other.recordId == recordId &&
      other.date == date &&
      other.detail == detail &&
      other.message == message;

  @override
  int get hashCode =>
      Object.hash(queueId, kind, recordId, date, detail, message);
}
