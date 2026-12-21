import 'package:flutter/material.dart';

/// Agrolify palette, aligned with the web Incumbent world (D1, L64):
/// `packages/nextjs/src/app/globals.css` greens, terracotta, wheat, paper and
/// ink. One green, one earth: no third brand hue (no blue, no orange).
///
/// These are the raw values. Screens never read them directly: they read
/// `Theme.of(context)` (`colorScheme`, [AppPalette], [AppTextStyles]) through
/// `context.colorScheme`, `context.palette` and `context.textStyles`, so a
/// palette change only touches `lib/core/theme/`.
abstract final class AppColors {
  // ── Verde Agro (Primary) ──────────────────────────────────────────────
  static const Color primary = Color(0xFF3A7D44);
  static const Color primaryLight = Color(0xFF6B8F4E);
  static const Color primaryDark = Color(0xFF2F6B38);
  static const Color onPrimary = Color(0xFFFFFFFF);
  static const Color primaryContainer = Color(0xFFE8EFE6);
  static const Color onPrimaryContainer = Color(0xFF1A3323);

  // ── Tierra (Secondary) ────────────────────────────────────────────────
  static const Color secondary = Color(0xFFC8754F);
  static const Color secondaryLight = Color(0xFFD9C9A8);
  static const Color onSecondary = Color(0xFFFFFFFF);
  static const Color secondaryContainer = Color(0xFFF6E9E3);
  static const Color onSecondaryContainer = Color(0xFF9C4F2F);

  // ── Superficies / Grises Cálidos ──────────────────────────────────────
  static const Color surface = Color(0xFFF4F5F1);
  static const Color surfaceContainer = Color(0xFFECEEE8);
  static const Color surfaceContainerHigh = Color(0xFFE3E7E0);
  /// Text color of the web (`--text`); secondary text is [onSurfaceVariant].
  static const Color textMuted = Color(0xFF616C78);
  static const Color card = Color(0xFFFFFFFF);
  static const Color onSurface = Color(0xFF151A20);
  static const Color onSurfaceVariant = Color(0xFF545F6B);
  static const Color outline = Color(0xFFCED6CB);
  static const Color outlineVariant = Color(0xFFE3E7E0);

  // ── Estados / Badges ──────────────────────────────────────────────────
  /// Aprobado / Éxito
  static const Color approved = Color(0xFF2F6B38);
  static const Color approvedBg = Color(0xFFE8EFE6);

  /// Pendiente / Advertencia
  static const Color pending = Color(0xFF8A6A12);
  static const Color pendingBg = Color(0xFFF6EFDC);

  /// Offline / Error / Alerta
  static const Color offline = Color(0xFF9C4F2F);
  static const Color offlineBg = Color(0xFFF6E9E3);

  /// Online / Info
  static const Color online = Color(0xFF2F6B38);
  static const Color onlineBg = Color(0xFFE8EFE6);

  // ── Alertas Extra ─────────────────────────────────────────────────────
  static const Color warning = Color(0xFF8A6A12);
  static const Color warningBg = Color(0xFFF6EFDC);
  static const Color danger = Color(0xFF9C4F2F);
  static const Color dangerBg = Color(0xFFF6E9E3);

  // ── Firmas (avatares del selector de razón social) ────────────────────
  static const Color companyWheat = Color(0xFFB9821A);
  static const Color companySlate = Color(0xFF545F6B);
}
