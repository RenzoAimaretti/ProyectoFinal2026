/// Modelo de dominio para el usuario autenticado.
///
/// Plain data: its wire shape lives in `data/models/auth_user_mapper.dart`
/// (H47).
class AuthUser {
  const AuthUser({
    required this.id,
    required this.email,
    required this.role,
    required this.companyId,
  });

  final String id;
  final String email;
  final String role;

  /// The server sends it as `firmaId`.
  final String companyId;
}
