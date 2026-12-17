import 'package:flutter/widgets.dart';

/// Builds a list with the ids of the records the server rejected (H59), so
/// each row can mark itself. Without a stream every record counts as fine.
class RejectedIdsBuilder extends StatelessWidget {
  const RejectedIdsBuilder({
    super.key,
    required this.rejectedIds,
    required this.builder,
  });

  /// Ids of the rejected records; created once by the owner, not in `build`.
  final Stream<Set<String>>? rejectedIds;

  final Widget Function(BuildContext context, Set<String> rejectedIds) builder;

  @override
  Widget build(BuildContext context) {
    final stream = rejectedIds;
    if (stream == null) return builder(context, const <String>{});
    return StreamBuilder<Set<String>>(
      stream: stream,
      builder: (context, snapshot) =>
          builder(context, snapshot.data ?? const <String>{}),
    );
  }
}
