import '../../domain/models/auth_user.dart';

/// The `user` object of `/auth/login` → domain [AuthUser].
AuthUser authUserFromJson(Map<String, dynamic> json) {
  return AuthUser(
    id: json['id'] as String,
    email: json['email'] as String,
    role: json['role'] as String,
    companyId: json['firmaId'] as String,
  );
}

/// Domain [AuthUser] → its wire shape.
extension AuthUserJsonMapper on AuthUser {
  Map<String, dynamic> toJson() {
    return {'id': id, 'email': email, 'role': role, 'firmaId': companyId};
  }
}
