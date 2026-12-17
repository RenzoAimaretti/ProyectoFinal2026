import 'package:flutter/material.dart';
import '../../core/theme/theme_context.dart';
import '../../presentation/components/buttons/primary_button.dart';
import '../../presentation/components/inputs/custom_text_field.dart';
import 'login_view_model.dart';

/// Vista de inicio de sesión de la aplicación móvil Agropecuario.
class LoginView extends StatelessWidget {
  const LoginView({
    super.key,
    required this.viewModel,
    this.onLoginSuccess,
  });

  final LoginViewModel viewModel;
  final VoidCallback? onLoginSuccess;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: context.colorScheme.surface,
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 32),
            child: ListenableBuilder(
              listenable: viewModel,
              builder: (context, _) {
                return Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    // ── Header Brand Logo ──────────────────────────────
                    Center(
                      child: Container(
                        width: 72,
                        height: 72,
                        decoration: BoxDecoration(
                          color: context.colorScheme.primaryContainer,
                          borderRadius: BorderRadius.circular(20),
                        ),
                        child: Icon(
                          Icons.agriculture_rounded,
                          size: 40,
                          color: context.colorScheme.primary,
                        ),
                      ),
                    ),
                    const SizedBox(height: 16),
                    Text(
                      'Agrolify',
                      textAlign: TextAlign.center,
                      style: context.textStyles.display.copyWith(
                        fontWeight: FontWeight.bold,
                        color: context.colorScheme.onSurface,
                        letterSpacing: -0.5,
                      ),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      'Plataforma de Gestión Agrícola y Ganadera',
                      textAlign: TextAlign.center,
                      style: context.textStyles.body.copyWith(
                        color: context.colorScheme.onSurfaceVariant,
                      ),
                    ),
                    const SizedBox(height: 36),

                    // ── Error Banner ────────────────────────────────────
                    if (viewModel.errorMessage != null) ...[
                      Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: context.palette.danger.container,
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(
                            color: context.palette.danger.color.withValues(
                              alpha: 0.3,
                            ),
                          ),
                        ),
                        child: Row(
                          children: [
                            Icon(
                              Icons.error_outline,
                              color: context.palette.danger.color,
                              size: 20,
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Text(
                                viewModel.errorMessage!,
                                style: context.textStyles.label.copyWith(
                                  color: context.palette.danger.color,
                                  fontWeight: FontWeight.w500,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 20),
                    ],

                    // ── Campo de Email ──────────────────────────────────
                    CustomTextField(
                      label: 'Correo electrónico',
                      hint: 'ejemplo@empresa.com',
                      keyboardType: TextInputType.emailAddress,
                      prefixIcon: Icons.email_outlined,
                      errorText: viewModel.emailError,
                      enabled: !viewModel.isLoading,
                      onChanged: viewModel.setEmail,
                    ),
                    const SizedBox(height: 16),

                    // ── Campo de Contraseña ─────────────────────────────
                    CustomTextField(
                      label: 'Contraseña',
                      hint: '••••••••',
                      obscureText: viewModel.obscurePassword,
                      prefixIcon: Icons.lock_outline,
                      suffixIcon: viewModel.obscurePassword
                          ? Icons.visibility_outlined
                          : Icons.visibility_off_outlined,
                      suffixTooltip: viewModel.obscurePassword
                          ? 'Mostrar contraseña'
                          : 'Ocultar contraseña',
                      onSuffixTap: viewModel.toggleObscurePassword,
                      errorText: viewModel.passwordError,
                      enabled: !viewModel.isLoading,
                      onChanged: viewModel.setPassword,
                      onTap: null,
                    ),
                    const SizedBox(height: 28),

                    // ── Botón de Login ──────────────────────────────────
                    PrimaryButton(
                      label: 'Iniciar sesión',
                      isLoading: viewModel.isLoading,
                      isFullWidth: true,
                      onPressed: () async {
                        final success = await viewModel.login();
                        if (success && context.mounted) {
                          onLoginSuccess?.call();
                        }
                      },
                    ),
                    const SizedBox(height: 12),

                    // ── Modo Demo (offline) ─────────────────────────────
                    TextButton(
                      onPressed: viewModel.isLoading
                          ? null
                          : () async {
                              final success = await viewModel.demoLogin();
                              if (success && context.mounted) {
                                onLoginSuccess?.call();
                              }
                            },
                      child: const Text('Entrar modo demo'),
                    ),
                  ],
                );
              },
            ),
          ),
        ),
      ),
    );
  }
}
