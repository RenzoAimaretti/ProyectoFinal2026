import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_theme.dart';
import 'package:mobile/core/theme/theme_context.dart';

/// Pins every theme value to what the screens showed before they started
/// reading the theme (H53), so moving them to `Theme.of(context)` is proven
/// to change nothing. A palette change (H9) updates these values on purpose.
void main() {
  late ThemeData theme;

  setUp(() => theme = AppTheme.lightTheme);

  test('the color scheme keeps every color', () {
    final s = theme.colorScheme;
    final actual = <String, Color>{
      'primary': s.primary,
      'onPrimary': s.onPrimary,
      'primaryContainer': s.primaryContainer,
      'onPrimaryContainer': s.onPrimaryContainer,
      'primaryFixed': s.primaryFixed,
      'primaryFixedDim': s.primaryFixedDim,
      'onPrimaryFixed': s.onPrimaryFixed,
      'onPrimaryFixedVariant': s.onPrimaryFixedVariant,
      'secondary': s.secondary,
      'onSecondary': s.onSecondary,
      'secondaryContainer': s.secondaryContainer,
      'onSecondaryContainer': s.onSecondaryContainer,
      'secondaryFixed': s.secondaryFixed,
      'secondaryFixedDim': s.secondaryFixedDim,
      'onSecondaryFixed': s.onSecondaryFixed,
      'onSecondaryFixedVariant': s.onSecondaryFixedVariant,
      'tertiary': s.tertiary,
      'onTertiary': s.onTertiary,
      'tertiaryContainer': s.tertiaryContainer,
      'onTertiaryContainer': s.onTertiaryContainer,
      'tertiaryFixed': s.tertiaryFixed,
      'tertiaryFixedDim': s.tertiaryFixedDim,
      'onTertiaryFixed': s.onTertiaryFixed,
      'onTertiaryFixedVariant': s.onTertiaryFixedVariant,
      'error': s.error,
      'onError': s.onError,
      'errorContainer': s.errorContainer,
      'onErrorContainer': s.onErrorContainer,
      'surface': s.surface,
      'onSurface': s.onSurface,
      'surfaceDim': s.surfaceDim,
      'surfaceBright': s.surfaceBright,
      'surfaceContainerLowest': s.surfaceContainerLowest,
      'surfaceContainerLow': s.surfaceContainerLow,
      'surfaceContainer': s.surfaceContainer,
      'surfaceContainerHigh': s.surfaceContainerHigh,
      'surfaceContainerHighest': s.surfaceContainerHighest,
      'onSurfaceVariant': s.onSurfaceVariant,
      'outline': s.outline,
      'outlineVariant': s.outlineVariant,
      'shadow': s.shadow,
      'scrim': s.scrim,
      'inverseSurface': s.inverseSurface,
      'onInverseSurface': s.onInverseSurface,
      'inversePrimary': s.inversePrimary,
      'surfaceTint': s.surfaceTint,
    };

    expect(s.brightness, Brightness.light);
    expect(actual, const <String, Color>{
      'primary': Color(0xFF2E6F40),
      'onPrimary': Color(0xFFFFFFFF),
      'primaryContainer': Color(0xFFB7F0C5),
      'onPrimaryContainer': Color(0xFF002109),
      'primaryFixed': Color(0xFF2E6F40),
      'primaryFixedDim': Color(0xFF2E6F40),
      'onPrimaryFixed': Color(0xFFFFFFFF),
      'onPrimaryFixedVariant': Color(0xFFFFFFFF),
      'secondary': Color(0xFF795548),
      'onSecondary': Color(0xFFFFFFFF),
      'secondaryContainer': Color(0xFFEFEBE9),
      'onSecondaryContainer': Color(0xFF3E2723),
      'secondaryFixed': Color(0xFF795548),
      'secondaryFixedDim': Color(0xFF795548),
      'onSecondaryFixed': Color(0xFFFFFFFF),
      'onSecondaryFixedVariant': Color(0xFFFFFFFF),
      'tertiary': Color(0xFF795548),
      'onTertiary': Color(0xFFFFFFFF),
      'tertiaryContainer': Color(0xFF795548),
      'onTertiaryContainer': Color(0xFFFFFFFF),
      'tertiaryFixed': Color(0xFF795548),
      'tertiaryFixedDim': Color(0xFF795548),
      'onTertiaryFixed': Color(0xFFFFFFFF),
      'onTertiaryFixedVariant': Color(0xFFFFFFFF),
      'error': Color(0xFFD32F2F),
      'onError': Color(0xFFFFFFFF),
      'errorContainer': Color(0xFFD32F2F),
      'onErrorContainer': Color(0xFFFFFFFF),
      'surface': Color(0xFFFBFDF7),
      'onSurface': Color(0xFF1C1B1F),
      'surfaceDim': Color(0xFFFBFDF7),
      'surfaceBright': Color(0xFFFBFDF7),
      'surfaceContainerLowest': Color(0xFFFBFDF7),
      'surfaceContainerLow': Color(0xFFFBFDF7),
      'surfaceContainer': Color(0xFFFBFDF7),
      'surfaceContainerHigh': Color(0xFFFBFDF7),
      'surfaceContainerHighest': Color(0xFFFBFDF7),
      'onSurfaceVariant': Color(0xFF49454F),
      'outline': Color(0xFF79747E),
      'outlineVariant': Color(0xFFCAC4D0),
      'shadow': Color(0xFF000000),
      'scrim': Color(0xFF000000),
      'inverseSurface': Color(0xFF1C1B1F),
      'onInverseSurface': Color(0xFFFBFDF7),
      'inversePrimary': Color(0xFFFFFFFF),
      'surfaceTint': Color(0xFF2E6F40),
    });
  });

  testWidgets('the Material text theme keeps every style', (tester) async {
    // The geometry (size, weight, spacing, height) is merged in by
    // `Theme.of`, so read it the way the screens do.
    late TextTheme t;
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.lightTheme,
        home: Builder(
          builder: (context) {
            t = Theme.of(context).textTheme;
            return const SizedBox();
          },
        ),
      ),
    );
    String describe(TextStyle? s) =>
        'size=${s!.fontSize} weight=${s.fontWeight?.value} '
        'spacing=${s.letterSpacing} height=${s.height} '
        'color=${s.color?.toARGB32().toRadixString(16)}';

    expect(
      <String, String>{
        'displayLarge': describe(t.displayLarge),
        'displayMedium': describe(t.displayMedium),
        'displaySmall': describe(t.displaySmall),
        'headlineLarge': describe(t.headlineLarge),
        'headlineMedium': describe(t.headlineMedium),
        'headlineSmall': describe(t.headlineSmall),
        'titleLarge': describe(t.titleLarge),
        'titleMedium': describe(t.titleMedium),
        'titleSmall': describe(t.titleSmall),
        'bodyLarge': describe(t.bodyLarge),
        'bodyMedium': describe(t.bodyMedium),
        'bodySmall': describe(t.bodySmall),
        'labelLarge': describe(t.labelLarge),
        'labelMedium': describe(t.labelMedium),
        'labelSmall': describe(t.labelSmall),
      },
      <String, String>{
        'displayLarge':
            'size=57.0 weight=400 spacing=-0.25 height=1.12 color=ff1c1b1f',
        'displayMedium':
            'size=45.0 weight=400 spacing=0.0 height=1.16 color=ff1c1b1f',
        'displaySmall':
            'size=36.0 weight=400 spacing=0.0 height=1.22 color=ff1c1b1f',
        'headlineLarge':
            'size=32.0 weight=400 spacing=0.0 height=1.25 color=ff1c1b1f',
        'headlineMedium':
            'size=28.0 weight=400 spacing=0.0 height=1.29 color=ff1c1b1f',
        'headlineSmall':
            'size=24.0 weight=400 spacing=0.0 height=1.33 color=ff1c1b1f',
        'titleLarge':
            'size=22.0 weight=400 spacing=0.0 height=1.27 color=ff1c1b1f',
        'titleMedium':
            'size=16.0 weight=500 spacing=0.15 height=1.5 color=ff1c1b1f',
        'titleSmall':
            'size=14.0 weight=500 spacing=0.1 height=1.43 color=ff1c1b1f',
        'bodyLarge':
            'size=16.0 weight=400 spacing=0.5 height=1.5 color=ff1c1b1f',
        'bodyMedium':
            'size=14.0 weight=400 spacing=0.25 height=1.43 color=ff1c1b1f',
        'bodySmall':
            'size=12.0 weight=400 spacing=0.4 height=1.33 color=ff1c1b1f',
        'labelLarge':
            'size=14.0 weight=500 spacing=0.1 height=1.43 color=ff1c1b1f',
        'labelMedium':
            'size=12.0 weight=500 spacing=0.5 height=1.33 color=ff1c1b1f',
        'labelSmall':
            'size=11.0 weight=500 spacing=0.5 height=1.45 color=ff1c1b1f',
      },
    );
  });

  test('the palette extension keeps every semantic color', () {
    final p = theme.extension<AppPalette>()!;
    String pair(StatusColors c) =>
        '${c.color.toARGB32().toRadixString(16)}/'
        '${c.container.toARGB32().toRadixString(16)}';
    String one(Color c) => c.toARGB32().toRadixString(16);

    expect(
      <String, String>{
        'success': pair(p.success),
        'warning': pair(p.warning),
        'info': pair(p.info),
        'error': pair(p.error),
        'danger': pair(p.danger),
        'approved': pair(p.approved),
        'pending': pair(p.pending),
        'rejected': pair(p.rejected),
        'taskInProgress': pair(p.taskInProgress),
        'taskCompleted': pair(p.taskCompleted),
        'taskCancelled': pair(p.taskCancelled),
        'syncPending': pair(p.syncPending),
        'syncSynced': pair(p.syncSynced),
        'syncFailed': pair(p.syncFailed),
        'online': pair(p.online),
        'offline': pair(p.offline),
        'surfaceContainer': one(p.surfaceContainer),
        'surfaceContainerHigh': one(p.surfaceContainerHigh),
        'primaryStrong': one(p.primaryStrong),
        'firmColors': p.firmColors.map(one).join(','),
      },
      <String, String>{
        'success': 'ff2e7d32/ffe8f5e9',
        'warning': 'ffed6c02/fffff3e0',
        'info': 'ff0288d1/ffe1f5fe',
        'error': 'ffd32f2f/ffffebee',
        'danger': 'ffc62828/fffff5f5',
        'approved': 'ff2e7d32/ffe8f5e9',
        'pending': 'ffed6c02/fffff3e0',
        'rejected': 'ffd32f2f/ffffebee',
        'taskInProgress': 'ff0288d1/ffe1f5fe',
        'taskCompleted': 'ff2e7d32/ffe8f5e9',
        'taskCancelled': 'ffd32f2f/ffffebee',
        'syncPending': 'ffed6c02/fffff3e0',
        'syncSynced': 'ff2e7d32/ffe8f5e9',
        'syncFailed': 'ffc62828/fffff5f5',
        'online': 'ff0288d1/ffe1f5fe',
        'offline': 'ffd32f2f/ffffebee',
        'surfaceContainer': 'fff1f5ed',
        'surfaceContainerHigh': 'ffe6eae2',
        'primaryStrong': 'ff1b4d2a',
        'firmColors': 'ff2e6f40,ff795548,ff0288d1,ff6a1b9a,ffb26500',
      },
    );
  });

  test('the text style extension keeps every size and only sets the size', () {
    final s = theme.extension<AppTextStyles>()!;

    expect(
      <String, TextStyle>{
        'display': s.display,
        'headline': s.headline,
        'title': s.title,
        'emphasis': s.emphasis,
        'body': s.body,
        'label': s.label,
        'caption': s.caption,
      },
      const <String, TextStyle>{
        'display': TextStyle(fontSize: 28),
        'headline': TextStyle(fontSize: 24),
        'title': TextStyle(fontSize: 16),
        'emphasis': TextStyle(fontSize: 15),
        'body': TextStyle(fontSize: 14),
        'label': TextStyle(fontSize: 13),
        'caption': TextStyle(fontSize: 12),
      },
    );
  });

  testWidgets('context reads the theme, and today\'s values without one', (
    tester,
  ) async {
    late AppPalette themed;
    late AppTextStyles themedText;
    late AppPalette bare;
    late AppTextStyles bareText;

    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.lightTheme,
        home: Builder(
          builder: (context) {
            themed = context.palette;
            themedText = context.textStyles;
            return const SizedBox();
          },
        ),
      ),
    );
    await tester.pumpWidget(
      MaterialApp(
        home: Builder(
          builder: (context) {
            bare = context.palette;
            bareText = context.textStyles;
            return const SizedBox();
          },
        ),
      ),
    );

    expect(themed, same(theme.extension<AppPalette>()));
    expect(themedText, same(theme.extension<AppTextStyles>()));
    expect(bare, same(AppPalette.light));
    expect(bareText, same(AppTextStyles.standard));
  });
}
