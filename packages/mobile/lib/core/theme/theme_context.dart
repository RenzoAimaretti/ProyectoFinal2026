import 'package:flutter/material.dart';

import 'app_palette.dart';
import 'app_text_styles.dart';

export 'app_palette.dart';
export 'app_text_styles.dart';

/// Short reads of the app theme from a [BuildContext].
///
/// The extensions fall back to today's values when the theme has none (a
/// widget pumped without `AppTheme.lightTheme` in a test).
extension AppThemeContext on BuildContext {
  ColorScheme get colorScheme => Theme.of(this).colorScheme;

  AppPalette get palette =>
      Theme.of(this).extension<AppPalette>() ?? AppPalette.light;

  AppTextStyles get textStyles =>
      Theme.of(this).extension<AppTextStyles>() ?? AppTextStyles.standard;
}
