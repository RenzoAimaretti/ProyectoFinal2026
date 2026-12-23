import 'package:flutter/material.dart';

import 'app_colors.dart';

/// A foreground color and the soft container it sits on (badges, notices).
@immutable
class StatusColors {
  const StatusColors({required this.color, required this.container});

  /// Text, icon and border color.
  final Color color;

  /// Background of the badge or notice.
  final Color container;

  static StatusColors lerp(StatusColors a, StatusColors b, double t) {
    return StatusColors(
      color: Color.lerp(a.color, b.color, t)!,
      container: Color.lerp(a.container, b.container, t)!,
    );
  }

  @override
  bool operator ==(Object other) =>
      other is StatusColors &&
      other.color == color &&
      other.container == container;

  @override
  int get hashCode => Object.hash(color, container);
}

/// The semantic colors [ColorScheme] has no slot for.
///
/// Screens read it with `context.palette` (see `theme_context.dart`).
@immutable
class AppPalette extends ThemeExtension<AppPalette> {
  const AppPalette({
    required this.success,
    required this.warning,
    required this.info,
    required this.error,
    required this.danger,
    required this.approved,
    required this.pending,
    required this.rejected,
    required this.taskInProgress,
    required this.taskCompleted,
    required this.taskCancelled,
    required this.syncPending,
    required this.syncSynced,
    required this.syncFailed,
    required this.online,
    required this.offline,
    required this.surfaceContainer,
    required this.surfaceContainerHigh,
    required this.primaryStrong,
    required this.companyColors,
  });

  /// Today's light palette.
  static const AppPalette light = AppPalette(
    success: StatusColors(
      color: AppColors.approved,
      container: AppColors.approvedBg,
    ),
    warning: StatusColors(
      color: AppColors.pending,
      container: AppColors.pendingBg,
    ),
    info: StatusColors(color: AppColors.online, container: AppColors.onlineBg),
    error: StatusColors(
      color: AppColors.offline,
      container: AppColors.offlineBg,
    ),
    danger: StatusColors(
      color: AppColors.danger,
      container: AppColors.dangerBg,
    ),
    approved: StatusColors(
      color: AppColors.approved,
      container: AppColors.approvedBg,
    ),
    pending: StatusColors(
      color: AppColors.pending,
      container: AppColors.pendingBg,
    ),
    rejected: StatusColors(
      color: AppColors.offline,
      container: AppColors.offlineBg,
    ),
    taskInProgress: StatusColors(
      color: AppColors.online,
      container: AppColors.onlineBg,
    ),
    taskCompleted: StatusColors(
      color: AppColors.approved,
      container: AppColors.approvedBg,
    ),
    taskCancelled: StatusColors(
      color: AppColors.offline,
      container: AppColors.offlineBg,
    ),
    syncPending: StatusColors(
      color: AppColors.pending,
      container: AppColors.pendingBg,
    ),
    syncSynced: StatusColors(
      color: AppColors.approved,
      container: AppColors.approvedBg,
    ),
    syncFailed: StatusColors(
      color: AppColors.danger,
      container: AppColors.dangerBg,
    ),
    online: StatusColors(
      color: AppColors.online,
      container: AppColors.onlineBg,
    ),
    offline: StatusColors(
      color: AppColors.offline,
      container: AppColors.offlineBg,
    ),
    surfaceContainer: AppColors.surfaceContainer,
    surfaceContainerHigh: AppColors.surfaceContainerHigh,
    primaryStrong: AppColors.primaryDark,
    companyColors: [
      AppColors.primary,
      AppColors.secondary,
      AppColors.primaryLight,
      AppColors.companyWheat,
      AppColors.companySlate,
    ],
  );

  // ── Generic feedback ────────────────────────────────────────────────────
  final StatusColors success;
  final StatusColors warning;
  final StatusColors info;

  /// Blocking notices and error text on a soft background.
  final StatusColors error;

  /// Destructive actions and alerts that need attention (login error box).
  final StatusColors danger;

  // ── Review state of a record (daily reports, receptions) ───────────────
  final StatusColors approved;
  final StatusColors pending;
  final StatusColors rejected;

  // ── Task states (pending uses [pending]) ───────────────────────────────
  final StatusColors taskInProgress;
  final StatusColors taskCompleted;
  final StatusColors taskCancelled;

  // ── Sync queue states ───────────────────────────────────────────────────
  final StatusColors syncPending;
  final StatusColors syncSynced;
  final StatusColors syncFailed;

  // ── Connectivity ────────────────────────────────────────────────────────
  final StatusColors online;
  final StatusColors offline;

  // ── Surfaces ────────────────────────────────────────────────────────────
  /// Filled fields, cards and chips. Not `ColorScheme.surfaceContainer`: that
  /// slot would also recolor the Material widgets that read it by default.
  final Color surfaceContainer;

  /// Disabled fields and drop zones.
  final Color surfaceContainerHigh;

  /// A darker primary for emphasized values.
  final Color primaryStrong;

  /// Avatar colors of the firm selector, cycled by index.
  final List<Color> companyColors;

  /// The firm avatar color for [index], cycling through [companyColors].
  Color companyColor(int index) => companyColors[index % companyColors.length];

  @override
  AppPalette copyWith({
    StatusColors? success,
    StatusColors? warning,
    StatusColors? info,
    StatusColors? error,
    StatusColors? danger,
    StatusColors? approved,
    StatusColors? pending,
    StatusColors? rejected,
    StatusColors? taskInProgress,
    StatusColors? taskCompleted,
    StatusColors? taskCancelled,
    StatusColors? syncPending,
    StatusColors? syncSynced,
    StatusColors? syncFailed,
    StatusColors? online,
    StatusColors? offline,
    Color? surfaceContainer,
    Color? surfaceContainerHigh,
    Color? primaryStrong,
    List<Color>? companyColors,
  }) {
    return AppPalette(
      success: success ?? this.success,
      warning: warning ?? this.warning,
      info: info ?? this.info,
      error: error ?? this.error,
      danger: danger ?? this.danger,
      approved: approved ?? this.approved,
      pending: pending ?? this.pending,
      rejected: rejected ?? this.rejected,
      taskInProgress: taskInProgress ?? this.taskInProgress,
      taskCompleted: taskCompleted ?? this.taskCompleted,
      taskCancelled: taskCancelled ?? this.taskCancelled,
      syncPending: syncPending ?? this.syncPending,
      syncSynced: syncSynced ?? this.syncSynced,
      syncFailed: syncFailed ?? this.syncFailed,
      online: online ?? this.online,
      offline: offline ?? this.offline,
      surfaceContainer: surfaceContainer ?? this.surfaceContainer,
      surfaceContainerHigh: surfaceContainerHigh ?? this.surfaceContainerHigh,
      primaryStrong: primaryStrong ?? this.primaryStrong,
      companyColors: companyColors ?? this.companyColors,
    );
  }

  @override
  AppPalette lerp(ThemeExtension<AppPalette>? other, double t) {
    if (other is! AppPalette) return this;
    StatusColors s(StatusColors a, StatusColors b) =>
        StatusColors.lerp(a, b, t);
    Color c(Color a, Color b) => Color.lerp(a, b, t)!;
    return AppPalette(
      success: s(success, other.success),
      warning: s(warning, other.warning),
      info: s(info, other.info),
      error: s(error, other.error),
      danger: s(danger, other.danger),
      approved: s(approved, other.approved),
      pending: s(pending, other.pending),
      rejected: s(rejected, other.rejected),
      taskInProgress: s(taskInProgress, other.taskInProgress),
      taskCompleted: s(taskCompleted, other.taskCompleted),
      taskCancelled: s(taskCancelled, other.taskCancelled),
      syncPending: s(syncPending, other.syncPending),
      syncSynced: s(syncSynced, other.syncSynced),
      syncFailed: s(syncFailed, other.syncFailed),
      online: s(online, other.online),
      offline: s(offline, other.offline),
      surfaceContainer: c(surfaceContainer, other.surfaceContainer),
      surfaceContainerHigh: c(surfaceContainerHigh, other.surfaceContainerHigh),
      primaryStrong: c(primaryStrong, other.primaryStrong),
      companyColors: t < 0.5 ? companyColors : other.companyColors,
    );
  }
}
