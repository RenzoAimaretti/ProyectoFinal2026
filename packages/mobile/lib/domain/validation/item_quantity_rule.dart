import '../errors.dart';

/// Message for an input line whose quantity is not greater than zero.
const itemQuantityMessage =
    'Las cantidades de los insumos deben ser mayores a 0';

/// Every consumed or received input must have a quantity greater than zero
/// (H45: one rule for the daily report and the reception, in the forms and in
/// the use cases).
///
/// Throws [InvalidItemQuantityException]. An empty list is accepted; whether a
/// record needs at least one item is the caller's rule.
void checkItemQuantities(Iterable<double> quantities) {
  for (final quantity in quantities) {
    if (quantity <= 0) {
      throw const InvalidItemQuantityException(itemQuantityMessage);
    }
  }
}
