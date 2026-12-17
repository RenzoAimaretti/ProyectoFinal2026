import '../errors.dart';
import 'item_quantity_rule.dart';
import 'work_date_rule.dart';

/// Rules of a daily report (CUU05), shared by the wizard, which checks them
/// step by step, and by `CreateDailyReportUseCase`, which checks them again on
/// save (H45). Each check throws a [DomainException] whose message is shown
/// to the operator.
abstract final class DailyReportRules {
  /// C1: the report date cannot be after the end of today.
  static void checkDate(DateTime date, {required DateTime now}) {
    if (isAfterToday(date, now: now)) {
      throw const InvalidWorkDataException('No se permiten fechas futuras');
    }
  }

  /// Hectares and hours are required and greater than zero. A null value is a
  /// field left empty or that is not a number.
  static void checkWork({required double? hectares, required double? hours}) {
    if (hectares == null || hectares <= 0 || hours == null || hours <= 0) {
      throw const InvalidWorkDataException(
        'Las hectáreas y las horas deben ser mayores a 0',
      );
    }
  }

  /// At least one consumed input (the backend requires one), each with a
  /// quantity greater than zero.
  static void checkItems(List<double> quantities) {
    if (quantities.isEmpty) {
      throw const DailyReportWithoutItemsException();
    }
    checkItemQuantities(quantities);
  }
}
