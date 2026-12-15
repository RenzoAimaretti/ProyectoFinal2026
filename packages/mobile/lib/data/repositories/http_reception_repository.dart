import '../../domain/models/reception.dart' as domain;
import '../../domain/repositories/reception_remote_repository.dart';
import '../services/reception_api_service.dart';

/// HTTP implementation of [ReceptionRemoteRepository].
///
/// Builds the backend `CreateReceptionBody` `{id, clientId, date,
/// items[{inputId, quantity}]}`. The local uuid travels as `id` so a retry
/// after a lost response returns the existing reception instead of a
/// duplicate. Status, unit and operator are not sent: the backend always starts
/// the reception pending validation, takes the unit from its input catalogue
/// and the user from the token.
class HttpReceptionRepository implements ReceptionRemoteRepository {
  HttpReceptionRepository({ReceptionApiService? apiService})
      : _ownsService = apiService == null,
        _apiService = apiService ?? ReceptionApiService();

  final ReceptionApiService _apiService;
  final bool _ownsService;

  /// Closes the API service when this repository created it.
  void close() {
    if (_ownsService) _apiService.close();
  }

  @override
  Future<void> push(
    domain.Reception reception,
    List<domain.ReceptionItem> items, {
    required String token,
  }) {
    return _apiService.create(
      token: token,
      payload: {
        if (reception.id != null) 'id': reception.id,
        'clientId': reception.clientId,
        'date': reception.date.toUtc().toIso8601String(),
        'items': [
          for (final item in items)
            {'inputId': item.inputId, 'quantity': item.quantity},
        ],
      },
    );
  }
}
