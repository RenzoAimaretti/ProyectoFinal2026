import '../../domain/errors.dart';
import '../../domain/models/daily_report.dart' as domain;
import '../../domain/repositories/daily_report_remote_repository.dart';
import '../services/daily_report_api_service.dart';

/// Implementación HTTP del puerto [DailyReportRemoteRepository].
///
/// Arma el payload wire `{id, taskId, date, hectares, hours, items[]}` —sin
/// `lotId`/`taskTypeId`/`companyId`/`operatorId`, que deriva el backend— y
/// delega el transporte en [DailyReportApiService].
class HttpDailyReportRepository implements DailyReportRemoteRepository {
  HttpDailyReportRepository({DailyReportApiService? apiService})
      : _ownsService = apiService == null,
        _apiService = apiService ?? DailyReportApiService();

  final DailyReportApiService _apiService;
  final bool _ownsService;

  /// Closes the API service when this repository created it.
  void close() {
    if (_ownsService) _apiService.close();
  }

  @override
  Future<void> push(
    domain.DailyReport report,
    List<domain.DailyReportItem> items, {
    required String token,
  }) {
    final id = report.id;
    if (id == null) {
      // No debería ocurrir: el handler resuelve un parte ya persistido en drift.
      throw const SyncPermanentException('El parte diario no tiene id');
    }

    return _apiService.create(
      token: token,
      payload: {
        'id': id,
        'taskId': report.taskId,
        // An explicit UTC instant: the backend parses a string without an
        // offset in the server's time zone, which can shift the day (H68).
        'date': report.date.toUtc().toIso8601String(),
        'hectares': report.hectares,
        'hours': report.hours,
        'items': [
          for (final item in items)
            {
              'inputId': item.inputId,
              'quantity': item.quantity,
              'unit': item.unit,
            },
        ],
      },
    );
  }
}
