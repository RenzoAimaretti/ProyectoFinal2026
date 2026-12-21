import 'package:flutter/material.dart';

import 'app/auth/login_view.dart';
import 'app/home/dashboard_view.dart';
import 'app/session/session_flow.dart';
import 'composition/app_dependencies.dart';
import 'core/config/app_locale.dart';
import 'core/theme/app_theme.dart';
import 'core/theme/theme_context.dart';
import 'data/services/app_database.dart';
import 'domain/repositories/token_vault.dart';

void main() {
  runApp(const MyApp());
}

class MyApp extends StatefulWidget {
  const MyApp({super.key, this.database, this.tokenVault});

  /// The local database; the app opens its own when null.
  final AppDatabase? database;

  /// Where the session tokens are kept; the platform secure storage when
  /// null (H30).
  final TokenVault? tokenVault;

  @override
  State<MyApp> createState() => _MyAppState();
}

/// Thin shell: builds the [AppDependencies], forwards the app lifecycle to the
/// [SessionFlow] and picks the screen for the session state.
class _MyAppState extends State<MyApp> with WidgetsBindingObserver {
  late final AppDependencies _dependencies;

  SessionFlow get _sessionFlow => _dependencies.sessionFlow;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _dependencies = AppDependencies(
      database: widget.database,
      tokenVault: widget.tokenVault,
    );
    _sessionFlow
      ..addListener(_onSessionChanged)
      ..start();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _sessionFlow.appResumed();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _sessionFlow.removeListener(_onSessionChanged);
    _dependencies.dispose();
    super.dispose();
  }

  /// Rebuilds when the restore finishes and whenever the session changes.
  void _onSessionChanged() {
    if (mounted) setState(() {});
  }

  void _onLoginSuccess() {
    final session = _dependencies.loginViewModel.session;
    if (session != null) _sessionFlow.loginSucceeded(session);
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Agrolify',
      debugShowCheckedModeBanner: false,
      // Argentine Spanish for Material widgets (date picker, dialogs) (H65).
      locale: appLocale,
      supportedLocales: appSupportedLocales,
      localizationsDelegates: appLocalizationsDelegates,
      theme: AppTheme.lightTheme,
      home: _home(),
    );
  }

  Widget _home() {
    if (_sessionFlow.restoring) return const _SessionLoadingView();
    final session = _sessionFlow.session;
    final deps = _dependencies;
    if (session == null) {
      return LoginView(
        viewModel: deps.loginViewModel,
        onLoginSuccess: _onLoginSuccess,
      );
    }
    return DashboardView(
      online: _sessionFlow.online,
      session: session,
      companies: deps.companies,
      onCompanyChanged: _sessionFlow.changeCompany,
      pendingSyncCount: deps.pendingSyncCount,
      rejectedSyncCount: deps.rejectedSyncCount,
      rejectedSyncViewModel: deps.rejectedSyncViewModel,
      onLogout: _sessionFlow.logout,
      tasksViewModel: deps.tasksViewModel,
      dailyReportsViewModel: deps.dailyReportsViewModel,
      newDailyReportFormViewModel: deps.newDailyReportFormViewModel,
      receptionsViewModel: deps.receptionsViewModel,
      newReceptionFormViewModel: deps.newReceptionFormViewModel,
      machineActivitiesViewModel: deps.machineActivitiesViewModel,
      newMachineActivityFormViewModel: deps.newMachineActivityFormViewModel,
      weatherViewModel: deps.weatherViewModel,
      newMachineUsageFormViewModel: deps.newMachineUsageFormViewModel,
    );
  }
}

/// Startup screen while the stored session is restored (CUU00). It avoids
/// flashing the login before the app knows whether a session exists.
class _SessionLoadingView extends StatelessWidget {
  const _SessionLoadingView();

  @override
  Widget build(BuildContext context) {
    final colors = context.colorScheme;
    return Scaffold(
      backgroundColor: colors.surface,
      body: Center(child: CircularProgressIndicator(color: colors.primary)),
    );
  }
}
