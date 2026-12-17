import 'dart:convert';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import '../../domain/repositories/token_vault.dart';

/// [TokenVault] on `flutter_secure_storage`: on Android the value is
/// encrypted with a key held by the Android Keystore (H30).
///
/// Both tokens and their user go in one JSON entry, so every write replaces
/// the whole pair in a single platform call and a reader never sees an access
/// token next to the refresh token of another write.
class SecureTokenVault implements TokenVault {
  SecureTokenVault([this._storage = const FlutterSecureStorage()]);

  /// The single secure-storage key this vault uses.
  static const storageKey = 'agrolify.session_tokens';

  final FlutterSecureStorage _storage;

  @override
  Future<SessionTokens?> read() async {
    final raw = await _storage.read(key: storageKey);
    if (raw == null) return null;
    try {
      final json = jsonDecode(raw);
      if (json is! Map<String, dynamic>) return null;
      final userId = json['userId'];
      final accessToken = json['accessToken'];
      final refreshToken = json['refreshToken'];
      if (userId is! String ||
          accessToken is! String ||
          (refreshToken != null && refreshToken is! String)) {
        return null;
      }
      return SessionTokens(
        userId: userId,
        accessToken: accessToken,
        refreshToken: refreshToken as String?,
      );
    } on FormatException {
      // An unreadable entry holds no usable session: the user signs in again.
      return null;
    }
  }

  @override
  Future<void> write(SessionTokens tokens) {
    return _storage.write(
      key: storageKey,
      value: jsonEncode({
        'userId': tokens.userId,
        'accessToken': tokens.accessToken,
        'refreshToken': tokens.refreshToken,
      }),
    );
  }

  @override
  Future<void> delete() => _storage.delete(key: storageKey);
}

/// [TokenVault] kept in memory for the life of the process. Only for tests and
/// for repositories built without a real vault: the tokens do not survive a
/// restart, but they never reach the database either.
class InMemoryTokenVault implements TokenVault {
  SessionTokens? _tokens;

  @override
  Future<SessionTokens?> read() async => _tokens;

  @override
  Future<void> write(SessionTokens tokens) async => _tokens = tokens;

  @override
  Future<void> delete() async => _tokens = null;
}
