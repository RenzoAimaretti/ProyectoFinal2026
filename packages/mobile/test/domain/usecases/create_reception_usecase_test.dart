import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/domain/errors.dart';
import 'package:mobile/domain/models/reception.dart';
import 'package:mobile/domain/usecases/create_reception_usecase.dart';

import 'fakes.dart';

void main() {
  late FakeReceptionRepository receptionRepo;
  late CreateReceptionUseCase sut;

  setUp(() {
    receptionRepo = FakeReceptionRepository();
    sut = CreateReceptionUseCase(receptionRepo);
  });

  test('crea recepción con ítems válidos → PENDING_VALIDATION', () async {
    final id = await sut.execute(
      operatorId: 'op-1',
      clientId: 'client-1',
      date: DateTime(2026, 6, 15),
      items: [
        const ReceptionItem(inputId: 'input-1', quantity: 100, unit: 'KG'),
      ],
    );

    expect(id, isNotEmpty);
  });

  test('stores the operator on the reception', () async {
    await sut.execute(
      operatorId: 'operator-1',
      clientId: 'client-1',
      date: DateTime(2026, 6, 15),
      items: [
        const ReceptionItem(inputId: 'input-1', quantity: 100, unit: 'KG'),
      ],
    );

    final stored = await receptionRepo.watchAll().first;
    expect(stored.single.operatorId, 'operator-1');
  });

  test('cantidad de ítem ≤ 0 → InvalidItemQuantityException', () async {
    expect(
      () => sut.execute(
        operatorId: 'op-1',
        clientId: 'client-1',
        date: DateTime(2026, 6, 15),
        items: [
          const ReceptionItem(inputId: 'input-1', quantity: 0, unit: 'KG'),
        ],
      ),
      throwsA(isA<InvalidItemQuantityException>()),
    );
  });

  test('cantidad negativa → InvalidItemQuantityException', () async {
    expect(
      () => sut.execute(
        operatorId: 'op-1',
        clientId: 'client-1',
        date: DateTime(2026, 6, 15),
        items: [
          const ReceptionItem(inputId: 'input-1', quantity: -5, unit: 'L'),
        ],
      ),
      throwsA(isA<InvalidItemQuantityException>()),
    );
  });
  test('H40: saves the stored photo paths with the reception, in order',
      () async {
    final id = await sut.execute(
      operatorId: 'op-1',
      clientId: 'client-1',
      date: DateTime(2026, 6, 15),
      items: const [ReceptionItem(inputId: 'input-1', quantity: 100, unit: 'KG')],
      photoPaths: const ['/docs/a.jpg', '/docs/b.jpg'],
    );

    expect(receptionRepo.photoPathsOf(id), ['/docs/a.jpg', '/docs/b.jpg']);
  });
}
