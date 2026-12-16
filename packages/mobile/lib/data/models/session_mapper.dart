import 'package:drift/drift.dart' show Value;

import '../../domain/models/session.dart' as domain;
import '../../domain/repositories/token_vault.dart';
import '../services/app_database.dart';

/// Fila drift `SessionRow` + tokens del vault → modelo de dominio `Session`.
///
/// The `token` and `refresh_token` columns are never read here: since H30
/// the tokens live in the [TokenVault] only.
extension SessionRowMapper on SessionRow {
  domain.Session toDomain(SessionTokens tokens) => domain.Session(
        id: id,
        userId: userId,
        email: email,
        fullName: fullName,
        role: role,
        token: tokens.accessToken,
        companyId: companyId,
        refreshToken: tokens.refreshToken,
        lastAccessedAt: lastAccessedAt,
      );

  /// Whether this row still holds tokens written before H30.
  bool get hasTokensInDatabase =>
      token.isNotEmpty || (refreshToken?.isNotEmpty ?? false);
}

/// Modelo de dominio `Session` ↔ companion drift y tokens del vault.
extension SessionDomainMapper on domain.Session {
  /// The row to insert: the session without its secrets. The `token` column
  /// is NOT NULL in the schema, so it gets an empty string (H30).
  SessionsCompanion fromDomain({String? id}) {
    final resolvedId = id ?? this.id;
    return SessionsCompanion.insert(
      id: Value.absentIfNull(resolvedId),
      userId: userId,
      email: email,
      fullName: fullName,
      role: role,
      token: '',
      refreshToken: const Value(null),
      companyId: Value.absentIfNull(companyId),
      lastAccessedAt: lastAccessedAt,
    );
  }

  /// The secrets of this session, for the [TokenVault].
  SessionTokens toTokens() => SessionTokens(
        userId: userId,
        accessToken: token,
        refreshToken: refreshToken,
      );
}
