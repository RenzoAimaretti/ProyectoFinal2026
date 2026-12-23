import 'dart:async';

/// Emits [combine] of the last value of [first] and [second], once both have
/// one and then on every change of either. It ends when both sources end.
Stream<T> combineLatest2<A, B, T>(
  Stream<A> first,
  Stream<B> second,
  T Function(A a, B b) combine,
) {
  late StreamController<T> controller;
  final subscriptions = <StreamSubscription<Object?>>[];
  // Records, so a null value still counts as received.
  (A,)? lastFirst;
  (B,)? lastSecond;
  var open = 2;

  void emit() {
    final a = lastFirst;
    final b = lastSecond;
    if (a != null && b != null) controller.add(combine(a.$1, b.$1));
  }

  void close() {
    if (--open == 0) controller.close();
  }

  controller = StreamController<T>(
    onListen: () {
      subscriptions
        ..add(
          first.listen(
            (value) {
              lastFirst = (value,);
              emit();
            },
            onError: controller.addError,
            onDone: close,
          ),
        )
        ..add(
          second.listen(
            (value) {
              lastSecond = (value,);
              emit();
            },
            onError: controller.addError,
            onDone: close,
          ),
        );
    },
    onCancel: () async {
      for (final subscription in subscriptions) {
        await subscription.cancel();
      }
    },
  );
  return controller.stream;
}
