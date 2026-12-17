import '../models/reception.dart';

/// Remote port of the reception (push to the backend, CUU06).
///
/// The HTTP adapter sends `{clientId, date, items[{inputId, quantity}]}`: the
/// backend sets the initial status and resolves each unit from its input
/// catalogue. It throws the sync exceptions on 401/4xx/5xx/network errors.
abstract class ReceptionRemoteRepository {
  Future<void> push(
    Reception reception,
    List<ReceptionItem> items, {
    required String token,
  });
}
