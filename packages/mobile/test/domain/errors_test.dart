import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/domain/errors.dart';

void main() {
  group('PendingSyncOnLogoutException message', () {
    test('pending only keeps the original text', () {
      expect(
        PendingSyncOnLogoutException(2).message,
        'Hay 2 registros sin sincronizar',
      );
    });

    test('rejected only does not mention zero pending records', () {
      expect(
        PendingSyncOnLogoutException(0, rejectedCount: 1).message,
        'Hay 1 registro con error sin sincronizar',
      );
    });

    test('both counts are reported separately', () {
      expect(
        PendingSyncOnLogoutException(2, rejectedCount: 1).message,
        'Hay 2 registros pendientes y 1 con error sin sincronizar',
      );
    });
  });
}
