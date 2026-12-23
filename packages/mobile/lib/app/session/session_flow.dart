import 'dart:async';

import 'package:flutter/foundation.dart';

import '../../domain/models/session.dart';
import '../../domain/services/outbox_sync_trigger.dart';
import '../../domain/services/sync_engine.dart';
import '../../domain/usecases/logout_usecase.dart';
import '../../domain/usecases/refresh_field_catalog_usecase.dart';
import '../../domain/usecases/refresh_machine_service_counters_usecase.dart';
import '../../domain/usecases/restore_session_usecase.dart';
import 'session_controller.dart';

/// The session flow of the app (CUU00): start-up restore, login, firm change
/// and logout, and the triggers that run a sync cycle and refresh the field
/// catalog.
///
/// [SessionController] owns the session on screen; this class decides when it
/// changes and what follows each change. It notifies its listeners when the
/// restore finishes and whenever the session changes, so the app shell only
/// has to rebuild.
///
/// Connectivity arrives as plain booleans (true when any network is up), so
/// this class does not depend on the connectivity plugin. It is a trigger
/// heuristic only; the HTTP attempt is the real probe.
class SessionFlow extends ChangeNotifier {
  SessionFlow({
    required SessionController sessionController,
    required RestoreSessionUseCase restoreSessionUseCase,
    required LogoutUseCase logoutUseCase,
    required SyncEngine syncEngine,
    required RefreshFieldCatalogUseCase refreshFieldCatalogUseCase,
    required RefreshMachineServiceCountersUseCase
    refreshMachineServiceCountersUseCase,
    required Stream<int> queuedSyncRows,
    required Stream<bool> connectivityChanges,
    required Future<bool> Function() checkOnline,
    List<void Function()> logoutResets = const [],
  }) : _sessionController = sessionController,
       _restoreSessionUseCase = restoreSessionUseCase,
       _logoutUseCase = logoutUseCase,
       _syncEngine = syncEngine,
       _refreshFieldCatalogUseCase = refreshFieldCatalogUseCase,
       _refreshMachineServiceCountersUseCase =
           refreshMachineServiceCountersUseCase,
       _queuedSyncRows = queuedSyncRows,
       _connectivityChanges = connectivityChanges,
       _checkOnline = checkOnline,
       _logoutResets = List.unmodifiable(logoutResets) {
    _sessionController.addListener(_onSessionChanged);
  }

  final SessionController _sessionController;
  final RestoreSessionUseCase _restoreSessionUseCase;
  final LogoutUseCase _logoutUseCase;
  final SyncEngine _syncEngine;
  final RefreshFieldCatalogUseCase _refreshFieldCatalogUseCase;
  final RefreshMachineServiceCountersUseCase
  _refreshMachineServiceCountersUseCase;
  final Stream<int> _queuedSyncRows;
  final Stream<bool> _connectivityChanges;
  final Future<bool> Function() _checkOnline;

  /// State that must not reach the next user (weather card, login form); run
  /// after a successful logout, before the session is dropped.
  final List<void Function()> _logoutResets;

  StreamSubscription<int>? _outboxSubscription;
  StreamSubscription<bool>? _connectivitySubscription;
  bool _disposed = false;
  bool _refreshingCounters = false;
  bool _refreshCountersAgain = false;

  /// True until the start-up restore finishes, so the app shows a loading
  /// screen instead of flashing the login.
  bool get restoring => _restoring;
  bool _restoring = true;

  /// The session on screen, or null when nobody is signed in.
  Session? get session => _sessionController.session;

  /// Online state for the dashboard status strip (H17). It replays the last
  /// value to each new listener, because the dashboard is rebuilt on each
  /// login.
  late final Stream<bool> online = Stream<bool>.multi((controller) {
    final last = _lastOnline;
    if (last != null) controller.add(last);
    final subscription = _onlineController.stream.listen(controller.add);
    controller.onCancel = subscription.cancel;
  });
  final _onlineController = StreamController<bool>.broadcast();
  bool? _lastOnline;

  /// Restores the stored session and starts the sync triggers: a new row in
  /// the outbox and a network that comes back each run a cycle.
  void start() {
    unawaited(_restore());
    _outboxSubscription = OutboxSyncTrigger(
      queuedRows: _queuedSyncRows,
      runSync: runSync,
    ).start();
    unawaited(
      Future.sync(_checkOnline).then(_publishOnline, onError: (Object _) {}),
    );
    _connectivitySubscription = _connectivityChanges.listen(
      (online) {
        _publishOnline(online);
        if (online) _syncAndRefreshCatalog();
      },
      onError: (Object _) {
        // No platform plugin (tests) or a transient error: ignore it.
      },
    );
  }

  /// Shows the session the login just stored and syncs right away.
  void loginSucceeded(Session session) {
    _adopt(session);
    _syncAndRefreshCatalog();
  }

  /// The app came back to the foreground.
  void appResumed() => _syncAndRefreshCatalog();

  /// Global firm change (after login): stores `Session.companyId` on the
  /// stored session (H64) and refreshes the lists filtered by firm (H42). Best
  /// effort, it never blocks the UI.
  void changeCompany(String companyId) {
    unawaited(_changeCompany(companyId));
  }

  /// Logout (CUU00). With unconfirmed pending rows the use case throws
  /// `PendingSyncOnLogoutException`, which `LogoutButton` turns into the
  /// "Descartar y salir" warning; then nothing is reset.
  Future<void> logout({required bool discardPending}) async {
    await _logoutUseCase.execute(discardPending: discardPending);
    // The app was torn down while the logout ran: the forms and the session
    // controller are already disposed, so there is nothing left to reset.
    if (_disposed) return;
    for (final reset in _logoutResets) {
      reset();
    }
    // Drops the session and resets the firm filters for the next user (H42).
    _sessionController.clear();
  }

  /// Runs one sync cycle when there is a session with a token (the demo
  /// session has an empty one) and a network. A network failure leaves the
  /// row PENDING (spec A5).
  Future<void> runSync() async {
    final session = this.session;
    if (session == null || session.token.isEmpty) return;
    if (!await _isOnline()) return;
    // Every caller fires this with `unawaited`: an error the engine cannot
    // pin on a row (for example the local database failing) is logged here
    // instead of escaping as an uncaught error. Rows left PROCESSING are
    // recovered at the start of the next cycle (H39).
    try {
      await _syncEngine.runCycle();
    } catch (e, stack) {
      debugPrint('Sync cycle failed: $e\n$stack');
    }
    // After the cycle, so the counters include the usage it just sent.
    unawaited(_refreshMachineServiceCounters());
  }

  /// Best-effort download behind the maintenance notices (R021). A call that
  /// arrives while one is running makes it run once more, so an older answer
  /// never ends up on top of a newer one.
  Future<void> _refreshMachineServiceCounters() async {
    if (_refreshingCounters) {
      _refreshCountersAgain = true;
      return;
    }
    _refreshingCounters = true;
    try {
      do {
        _refreshCountersAgain = false;
        try {
          await _refreshMachineServiceCountersUseCase.execute();
        } catch (e) {
          debugPrint('Service counters refresh failed: $e');
        }
      } while (_refreshCountersAgain && !_disposed);
    } finally {
      _refreshingCounters = false;
    }
  }

  /// Best-effort pull of the field catalog: a network failure does not block
  /// the app, which keeps working with what it already has.
  Future<void> refreshFieldCatalog() async {
    try {
      await _refreshFieldCatalogUseCase.execute();
    } catch (e) {
      debugPrint('Field catalog refresh failed: $e');
    }
  }

  @override
  void dispose() {
    _disposed = true;
    _connectivitySubscription?.cancel();
    _onlineController.close();
    _outboxSubscription?.cancel();
    _sessionController.removeListener(_onSessionChanged);
    super.dispose();
  }

  Future<void> _restore() async {
    Session? restored;
    try {
      restored = await _restoreSessionUseCase.execute();
    } catch (e) {
      // The secure storage or the database could not be read (H30): start at
      // login instead of staying on the loading screen.
      debugPrint('Session restore failed: $e');
    }
    if (!_disposed) {
      if (restored != null) _adopt(restored);
      _restoring = false;
      notifyListeners();
    }
    _syncAndRefreshCatalog();
  }

  void _adopt(Session session) {
    _sessionController.adopt(session);
  }

  Future<void> _changeCompany(String companyId) async {
    try {
      await _sessionController.changeCompany(companyId);
    } catch (e, stack) {
      debugPrint('Firm change failed: $e\n$stack');
    }
  }

  void _syncAndRefreshCatalog() {
    unawaited(runSync());
    unawaited(refreshFieldCatalog());
  }

  Future<bool> _isOnline() async {
    try {
      return await _checkOnline();
    } catch (_) {
      // Platform error (tests without the plugin): let the real HTTP attempt
      // decide instead of blocking the flow.
      return true;
    }
  }

  void _publishOnline(bool online) {
    if (_onlineController.isClosed) return;
    _lastOnline = online;
    _onlineController.add(online);
  }

  void _onSessionChanged() => notifyListeners();
}
