import 'package:flutter/material.dart';

/// The text sizes the screens use, one per role.
///
/// Each style only sets `fontSize` and keeps `inherit: true`, so it merges
/// with the ambient `DefaultTextStyle` exactly like the literal
/// `TextStyle(fontSize: …)` it replaces. The Material `TextTheme` slots are
/// not used for this: they are complete styles (letter spacing, height,
/// weight) that Material widgets also read, and they have no 13 or 15 size.
///
/// Screens read it with `context.textStyles` and add weight and color with
/// `copyWith`.
@immutable
class AppTextStyles extends ThemeExtension<AppTextStyles> {
  const AppTextStyles({
    required this.display,
    required this.headline,
    required this.title,
    required this.emphasis,
    required this.body,
    required this.label,
    required this.caption,
  });

  /// Today's sizes.
  /// Display face of the web (Fraunces): names and numbers read at a glance
  /// (the Serif Protagonist Rule). Everything else is Inter.
  static const String displayFamily = 'Fraunces';
  static const String bodyFamily = 'Inter';

  static const AppTextStyles standard = AppTextStyles(
    display: TextStyle(fontSize: 28, fontFamily: displayFamily),
    headline: TextStyle(fontSize: 24, fontFamily: displayFamily),
    title: TextStyle(fontSize: 16, fontFamily: displayFamily),
    emphasis: TextStyle(fontSize: 15),
    body: TextStyle(fontSize: 14),
    label: TextStyle(fontSize: 13),
    caption: TextStyle(fontSize: 12),
  );

  /// Brand name on the login screen.
  final TextStyle display;

  /// Protagonist numbers (the weather temperature).
  final TextStyle headline;

  /// Section and summary titles, empty-state titles.
  final TextStyle title;

  /// Field text and highlighted values.
  final TextStyle emphasis;

  /// List item titles and body copy.
  final TextStyle body;

  /// Labels, hints and secondary lines.
  final TextStyle label;

  /// Metadata, badges and timestamps.
  final TextStyle caption;

  @override
  AppTextStyles copyWith({
    TextStyle? display,
    TextStyle? headline,
    TextStyle? title,
    TextStyle? emphasis,
    TextStyle? body,
    TextStyle? label,
    TextStyle? caption,
  }) {
    return AppTextStyles(
      display: display ?? this.display,
      headline: headline ?? this.headline,
      title: title ?? this.title,
      emphasis: emphasis ?? this.emphasis,
      body: body ?? this.body,
      label: label ?? this.label,
      caption: caption ?? this.caption,
    );
  }

  @override
  AppTextStyles lerp(ThemeExtension<AppTextStyles>? other, double t) {
    if (other is! AppTextStyles) return this;
    TextStyle l(TextStyle a, TextStyle b) => TextStyle.lerp(a, b, t)!;
    return AppTextStyles(
      display: l(display, other.display),
      headline: l(headline, other.headline),
      title: l(title, other.title),
      emphasis: l(emphasis, other.emphasis),
      body: l(body, other.body),
      label: l(label, other.label),
      caption: l(caption, other.caption),
    );
  }
}
