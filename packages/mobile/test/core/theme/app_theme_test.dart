import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_theme.dart';
import 'package:mobile/core/theme/theme_context.dart';

/// Pins every theme value, so a theme change is always deliberate. The
/// values follow the web's palette and fonts (H9): Inter for the body,
/// Fraunces for display, headline and title styles.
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
      'primary': Color(0xFF3A7D44),
      'onPrimary': Color(0xFFFFFFFF),
      'primaryContainer': Color(0xFFE8EFE6),
      'onPrimaryContainer': Color(0xFF1A3323),
      'primaryFixed': Color(0xFF3A7D44),
      'primaryFixedDim': Color(0xFF3A7D44),
      'onPrimaryFixed': Color(0xFFFFFFFF),
      'onPrimaryFixedVariant': Color(0xFFFFFFFF),
      'secondary': Color(0xFFC8754F),
      'onSecondary': Color(0xFFFFFFFF),
      'secondaryContainer': Color(0xFFF6E9E3),
      'onSecondaryContainer': Color(0xFF9C4F2F),
      'secondaryFixed': Color(0xFFC8754F),
      'secondaryFixedDim': Color(0xFFC8754F),
      'onSecondaryFixed': Color(0xFFFFFFFF),
      'onSecondaryFixedVariant': Color(0xFFFFFFFF),
      'tertiary': Color(0xFFC8754F),
      'onTertiary': Color(0xFFFFFFFF),
      'tertiaryContainer': Color(0xFFC8754F),
      'onTertiaryContainer': Color(0xFFFFFFFF),
      'tertiaryFixed': Color(0xFFC8754F),
      'tertiaryFixedDim': Color(0xFFC8754F),
      'onTertiaryFixed': Color(0xFFFFFFFF),
      'onTertiaryFixedVariant': Color(0xFFFFFFFF),
      'error': Color(0xFF9C4F2F),
      'onError': Color(0xFFFFFFFF),
      'errorContainer': Color(0xFF9C4F2F),
      'onErrorContainer': Color(0xFFFFFFFF),
      'surface': Color(0xFFF4F5F1),
      'onSurface': Color(0xFF151A20),
      'surfaceDim': Color(0xFFF4F5F1),
      'surfaceBright': Color(0xFFF4F5F1),
      'surfaceContainerLowest': Color(0xFFFFFFFF),
      'surfaceContainerLow': Color(0xFFF4F5F1),
      'surfaceContainer': Color(0xFFF4F5F1),
      'surfaceContainerHigh': Color(0xFFF4F5F1),
      'surfaceContainerHighest': Color(0xFFF4F5F1),
      'onSurfaceVariant': Color(0xFF545F6B),
      'outline': Color(0xFFCED6CB),
      'outlineVariant': Color(0xFFE3E7E0),
      'shadow': Color(0xFF000000),
      'scrim': Color(0xFF000000),
      'inverseSurface': Color(0xFF151A20),
      'onInverseSurface': Color(0xFFF4F5F1),
      'inversePrimary': Color(0xFFFFFFFF),
      'surfaceTint': Color(0xFF3A7D44),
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
        'color=${s.color?.toARGB32().toRadixString(16)} '
        'family=${s.fontFamily}';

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
            'size=57.0 weight=400 spacing=-0.25 height=1.12 color=ff151a20 family=Inter',
        'displayMedium':
            'size=45.0 weight=400 spacing=0.0 height=1.16 color=ff151a20 family=Inter',
        'displaySmall':
            'size=36.0 weight=400 spacing=0.0 height=1.22 color=ff151a20 family=Inter',
        'headlineLarge':
            'size=32.0 weight=400 spacing=0.0 height=1.25 color=ff151a20 family=Inter',
        'headlineMedium':
            'size=28.0 weight=400 spacing=0.0 height=1.29 color=ff151a20 family=Inter',
        'headlineSmall':
            'size=24.0 weight=400 spacing=0.0 height=1.33 color=ff151a20 family=Inter',
        'titleLarge':
            'size=22.0 weight=400 spacing=0.0 height=1.27 color=ff151a20 family=Inter',
        'titleMedium':
            'size=16.0 weight=500 spacing=0.15 height=1.5 color=ff151a20 family=Inter',
        'titleSmall':
            'size=14.0 weight=500 spacing=0.1 height=1.43 color=ff151a20 family=Inter',
        'bodyLarge':
            'size=16.0 weight=400 spacing=0.5 height=1.5 color=ff151a20 family=Inter',
        'bodyMedium':
            'size=14.0 weight=400 spacing=0.25 height=1.43 color=ff151a20 family=Inter',
        'bodySmall':
            'size=12.0 weight=400 spacing=0.4 height=1.33 color=ff151a20 family=Inter',
        'labelLarge':
            'size=14.0 weight=500 spacing=0.1 height=1.43 color=ff151a20 family=Inter',
        'labelMedium':
            'size=12.0 weight=500 spacing=0.5 height=1.33 color=ff151a20 family=Inter',
        'labelSmall':
            'size=11.0 weight=500 spacing=0.5 height=1.45 color=ff151a20 family=Inter',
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
        'companyColors': p.companyColors.map(one).join(','),
      },
      <String, String>{
        'success': 'ff2f6b38/ffe8efe6',
        'warning': 'ff8a6a12/fff6efdc',
        'info': 'ff2f6b38/ffe8efe6',
        'error': 'ff9c4f2f/fff6e9e3',
        'danger': 'ff9c4f2f/fff6e9e3',
        'approved': 'ff2f6b38/ffe8efe6',
        'pending': 'ff8a6a12/fff6efdc',
        'rejected': 'ff9c4f2f/fff6e9e3',
        'taskInProgress': 'ff2f6b38/ffe8efe6',
        'taskCompleted': 'ff2f6b38/ffe8efe6',
        'taskCancelled': 'ff9c4f2f/fff6e9e3',
        'syncPending': 'ff8a6a12/fff6efdc',
        'syncSynced': 'ff2f6b38/ffe8efe6',
        'syncFailed': 'ff9c4f2f/fff6e9e3',
        'online': 'ff2f6b38/ffe8efe6',
        'offline': 'ff9c4f2f/fff6e9e3',
        'surfaceContainer': 'ffeceee8',
        'surfaceContainerHigh': 'ffe3e7e0',
        'primaryStrong': 'ff2f6b38',
        'companyColors': 'ff3a7d44,ffc8754f,ff6b8f4e,ffb9821a,ff545f6b',
      },
    );
  });

  test('the text style extension keeps every size and the display face', () {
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
        'display': TextStyle(fontFamily: 'Fraunces', fontSize: 28),
        'headline': TextStyle(fontFamily: 'Fraunces', fontSize: 24),
        'title': TextStyle(fontFamily: 'Fraunces', fontSize: 16),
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
