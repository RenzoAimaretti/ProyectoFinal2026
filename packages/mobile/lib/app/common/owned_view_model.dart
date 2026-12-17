import 'package:flutter/widgets.dart';

/// Gives a screen its own view model: [create] runs once when the widget is
/// inserted, the result is handed to [builder] on every build, and it is
/// disposed when the widget leaves the tree (for a route, when it pops).
///
/// Form screens use it so each opening starts clean with the session's
/// current operator and firm, instead of reusing an app-lifetime instance
/// (H50).
class OwnedViewModel<T extends ChangeNotifier> extends StatefulWidget {
  const OwnedViewModel({
    super.key,
    required this.create,
    required this.builder,
  });

  /// Builds the view model; called once per mounted widget.
  final T Function() create;

  /// Builds the screen on top of the owned view model.
  final Widget Function(BuildContext context, T viewModel) builder;

  @override
  State<OwnedViewModel<T>> createState() => _OwnedViewModelState<T>();
}

class _OwnedViewModelState<T extends ChangeNotifier>
    extends State<OwnedViewModel<T>> {
  late final T _viewModel;

  @override
  void initState() {
    super.initState();
    _viewModel = widget.create();
  }

  @override
  void dispose() {
    // The screen below is unmounted first, so its own dispose still sees a
    // live view model.
    _viewModel.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => widget.builder(context, _viewModel);
}
