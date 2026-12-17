import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/app/common/owned_view_model.dart';

class _Counter extends ChangeNotifier {
  int value = 0;
  bool disposed = false;

  void increment() {
    value++;
    notifyListeners();
  }

  @override
  void dispose() {
    disposed = true;
    super.dispose();
  }
}

void main() {
  testWidgets('creates its view model once across rebuilds', (tester) async {
    final created = <_Counter>[];
    var label = 'a';
    late StateSetter rebuild;

    await tester.pumpWidget(
      MaterialApp(
        home: StatefulBuilder(
          builder: (context, setState) {
            rebuild = setState;
            return OwnedViewModel<_Counter>(
              create: () {
                final counter = _Counter();
                created.add(counter);
                return counter;
              },
              builder: (context, counter) => Text('$label ${counter.value}'),
            );
          },
        ),
      ),
    );
    expect(find.text('a 0'), findsOneWidget);

    created.single.increment();
    rebuild(() => label = 'b');
    await tester.pump();

    expect(created, hasLength(1));
    expect(find.text('b 1'), findsOneWidget);
    expect(created.single.disposed, isFalse);
  });

  testWidgets('disposes its view model when removed', (tester) async {
    final created = <_Counter>[];

    await tester.pumpWidget(
      MaterialApp(
        home: OwnedViewModel<_Counter>(
          create: () {
            final counter = _Counter();
            created.add(counter);
            return counter;
          },
          builder: (context, counter) => const Text('form'),
        ),
      ),
    );
    expect(created.single.disposed, isFalse);

    await tester.pumpWidget(const MaterialApp(home: Text('other')));

    expect(created, hasLength(1));
    expect(created.single.disposed, isTrue);
  });
}
