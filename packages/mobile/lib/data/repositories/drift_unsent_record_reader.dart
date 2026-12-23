import '../../domain/repositories/unsent_record_reader.dart';
import '../services/app_database.dart';

/// Reads the unsent records from the `SyncQueue` outbox: a row leaves it once
/// the server has the record.
class DriftUnsentRecordReader implements UnsentRecordReader {
  DriftUnsentRecordReader(this._db);

  final AppDatabase _db;

  @override
  Stream<Set<String>> watchWaitingIds() => _db.syncQueueDao.watchWaitingIds();

  @override
  Stream<Set<String>> watchUnsentIds() => _db.syncQueueDao.watchUnsentIds();
}
