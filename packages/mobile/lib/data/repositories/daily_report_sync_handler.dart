import '../../domain/repositories/daily_report_remote_repository.dart';
import '../models/daily_report_mapper.dart';
import '../services/app_database.dart';
import 'owned_row_sync_handler.dart';

/// A daily report row with its consumed inputs.
typedef DailyReportRows = ({DailyReport report, List<DailyReportItem> items});

/// Handler concreto de `DAILY_REPORT` (Sprint 2, CUU05).
///
/// Resuelve el parte y sus insumos desde drift y los envía con el access token
/// de la sesión. The backend attributes the report to the JWT user, so a row
/// of another user is never sent with this token. Session, ownership and
/// refresh-on-401 follow [OwnedRowSyncHandler].
class DailyReportSyncHandler extends OwnedRowSyncHandler<DailyReportRows> {
  DailyReportSyncHandler({
    required AppDatabase db,
    required DailyReportRemoteRepository remoteRepository,
    required super.sessionRepository,
    required super.tokenRefresher,
  })  : _db = db,
        _remoteRepository = remoteRepository;

  final AppDatabase _db;
  final DailyReportRemoteRepository _remoteRepository;

  @override
  Future<DailyReportRows?> loadRow(String entityId) async {
    final report = await _db.dailyReportsDao.getById(entityId);
    if (report == null) return null;
    final items = await _db.dailyReportsDao.itemsByReportId(entityId);
    return (report: report, items: items);
  }

  @override
  String? ownerOf(DailyReportRows row) => row.report.operatorId;

  @override
  Future<void> push(DailyReportRows row, String token) {
    return _remoteRepository.push(
      row.report.toDomain(),
      row.items.map((i) => i.toDomain()).toList(),
      token: token,
    );
  }

  @override
  String notFoundMessage(String entityId) =>
      'Parte diario $entityId no encontrado';

  @override
  String get foreignRowMessage =>
      'El parte pertenece a otro usuario: no se envía con esta sesión';
}
