import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/config/api_config.dart';

void main() {
  group('ApiConfig.resolveBaseUrl', () {
    test('an API_BASE_URL override wins on every platform', () {
      for (final (isWeb, isAndroid) in [
        (false, true),
        (true, false),
        (false, false),
      ]) {
        expect(
          ApiConfig.resolveBaseUrl(
            override: 'http://192.168.0.10:3001',
            isWeb: isWeb,
            isAndroid: isAndroid,
          ),
          'http://192.168.0.10:3001',
        );
      }
    });

    test('the override is trimmed and loses its trailing slashes', () {
      expect(
        ApiConfig.resolveBaseUrl(
          override: '  https://api.agrolify.com/  ',
          isWeb: false,
          isAndroid: true,
        ),
        'https://api.agrolify.com',
      );
    });

    test('without an override Android keeps the emulator host', () {
      expect(
        ApiConfig.resolveBaseUrl(override: '', isWeb: false, isAndroid: true),
        'http://10.0.2.2:3001',
      );
    });

    test('a blank override counts as no override', () {
      expect(
        ApiConfig.resolveBaseUrl(override: '   ', isWeb: false, isAndroid: true),
        'http://10.0.2.2:3001',
      );
    });

    test('without an override web and desktop use localhost', () {
      expect(
        ApiConfig.resolveBaseUrl(override: '', isWeb: true, isAndroid: false),
        'http://localhost:3001',
      );
      expect(
        ApiConfig.resolveBaseUrl(override: '', isWeb: false, isAndroid: false),
        'http://localhost:3001',
      );
    });
  });

  test('ApiConfig.baseUrl keeps the platform default when no '
      'API_BASE_URL is defined', () {
    // flutter test runs on the host (not Android) without --dart-define.
    expect(ApiConfig.baseUrl, 'http://localhost:3001');
  });
}
