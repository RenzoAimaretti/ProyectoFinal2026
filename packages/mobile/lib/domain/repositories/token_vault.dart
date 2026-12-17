import 'dart:async';

/// The secrets of the local session: its access and refresh tokens, tied to
/// the user they were issued to.
class SessionTokens {
  const SessionTokens({
    required this.userId,
    required this.accessToken,
    this.refreshToken,
  });

  /// User the tokens belong to, so tokens left by another session are never
  /// paired with the stored session of a different user.
  final String userId;
  final String accessToken;
  final String? refreshToken;
}

/// Secret store for the session tokens, kept apart from the app database so
/// they never sit in plain text on disk or in a backup (H30).
///
/// It holds a single value: [write] replaces it in one operation, so the
/// access and the refresh token are always read back as the pair they were
/// written as.
abstract class TokenVault {
  /// The stored tokens, or null when there are none.
  Future<SessionTokens?> read();

  /// Replaces the stored tokens with [tokens].
  Future<void> write(SessionTokens tokens);

  /// Removes the stored tokens; a no-op when there are none.
  Future<void> delete();
}
