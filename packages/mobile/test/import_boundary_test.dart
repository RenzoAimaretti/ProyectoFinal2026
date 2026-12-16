import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

/// Import boundaries from `docs/hexagonal-conventions.md` (Flutter layout).
///
/// - `lib/domain` imports only `dart:*` and domain-local code: no Flutter,
///   no persistence, HTTP or platform plugins, and no `data/`, `app/` or
///   `presentation/` layer.
/// - `lib/app` (ViewModels and views) and `lib/presentation` (widgets) depend
///   on use cases and domain ports, never on concrete adapters in `lib/data`
///   nor on infrastructure packages ("Widgets do not instantiate repositories
///   or services").
/// - `lib/main.dart` and `lib/composition/` are the composition root and are
///   exempt: they wire the concrete implementations. Neither is scanned.
///
/// Both `import` and `export` directives count, with any relative depth or the
/// `package:mobile/` form.
void main() {
  group('lib/domain', () {
    for (final package in [
      'flutter',
      'drift',
      'http',
      'path_provider',
      'image_picker',
      'connectivity_plus',
    ]) {
      test('does not import package:$package', () {
        _expectNoViolations('lib/domain', _packageImport(package));
      });
    }

    test('does not import data/, app/ or presentation/', () {
      _expectNoViolations(
        'lib/domain',
        _layerImport(['data', 'app', 'presentation']),
      );
    });
  });

  for (final dir in ['lib/app', 'lib/presentation']) {
    group(dir, () {
      test('does not import data/ (concrete adapters)', () {
        _expectNoViolations(dir, _layerImport(['data']));
      });

      for (final package in [
        'http',
        'drift',
        'path_provider',
        'image_picker',
        'connectivity_plus',
      ]) {
        test('does not import package:$package', () {
          _expectNoViolations(dir, _packageImport(package));
        });
      }
    });
  }
}

/// Known violations that another task fixes, as `path:line` keys with the
/// finding that tracks them. Keep empty unless a violation is being routed;
/// every entry must name its finding.
const Map<String, String> _allowlist = {};

final RegExp _directive = RegExp(r'''^\s*(?:import|export)\s+['"]([^'"]+)['"]''');

/// Matches `package:<name>/...`.
bool Function(String uri) _packageImport(String name) =>
    (uri) => uri.startsWith('package:$name/');

/// Matches a relative (`../data/...`) or package (`package:mobile/data/...`)
/// import of any of [layers].
bool Function(String uri) _layerImport(List<String> layers) {
  final pattern = RegExp(
    '^(?:(?:\\.\\./)+|package:mobile/)(?:${layers.join('|')})/',
  );
  return pattern.hasMatch;
}

void _expectNoViolations(String root, bool Function(String uri) forbidden) {
  final dir = Directory(root);
  if (!dir.existsSync()) fail('$root does not exist');

  final violations = <String>[];
  for (final entity in dir.listSync(recursive: true)) {
    if (entity is! File || !entity.path.endsWith('.dart')) continue;
    final path = entity.path.replaceAll(r'\', '/');
    final lines = entity.readAsLinesSync();
    for (var i = 0; i < lines.length; i++) {
      final match = _directive.firstMatch(lines[i]);
      if (match == null || !forbidden(match.group(1)!)) continue;
      final key = '$path:${i + 1}';
      if (_allowlist.containsKey(key)) continue;
      violations.add('  $key -> ${lines[i].trim()}');
    }
  }
  expect(
    violations,
    isEmpty,
    reason: 'Forbidden imports in $root:\n${violations.join('\n')}',
  );
}
