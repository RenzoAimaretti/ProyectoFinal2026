import 'dart:io' show Platform;
import 'package:flutter/foundation.dart' show kIsWeb;

class ApiConfig {
  /// Backend base URL given at build time, e.g.
  /// `flutter run --dart-define=API_BASE_URL=http://192.168.0.10:3001`.
  /// Empty when not defined.
  static const String _override = String.fromEnvironment('API_BASE_URL');

  /// Retorna la URL base adecuada según la plataforma de ejecución.
  /// El backend NestJS escucha en el puerto 3001 (el 3000 es el front de Next).
  static String get baseUrl => resolveBaseUrl(
    override: _override,
    isWeb: kIsWeb,
    isAndroid: !kIsWeb && Platform.isAndroid,
  );

  /// A non-blank [override] wins on every platform; otherwise the local
  /// development backend for the platform is used.
  static String resolveBaseUrl({
    required String override,
    required bool isWeb,
    required bool isAndroid,
  }) {
    final trimmed = override.trim();
    if (trimmed.isNotEmpty) {
      return trimmed.replaceFirst(RegExp(r'/+$'), '');
    }
    if (isWeb) {
      return 'http://localhost:3001';
    }
    if (isAndroid) {
      // 10.0.2.2 mapea a localhost de la máquina host en el emulador de Android
      return 'http://10.0.2.2:3001';
    }
    return 'http://localhost:3001';
  }
}
