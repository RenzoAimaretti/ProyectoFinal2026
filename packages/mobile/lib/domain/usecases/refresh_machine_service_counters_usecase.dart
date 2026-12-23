import '../errors.dart';
import '../models/machine_service_counter.dart';
import '../repositories/access_token_refresher.dart';
import '../repositories/machine_service_counter_remote_repository.dart';
import '../repositories/machine_service_counter_repository.dart';
import '../repositories/session_repository.dart';

/// Downloads the service counters behind the maintenance notices (R021).
///
/// Without a session token (demo) it does nothing. A 401 renews the token
/// once. Any other error reaches the caller and the stored counters stay.
class RefreshMachineServiceCountersUseCase {
  const RefreshMachineServiceCountersUseCase({
    required MachineServiceCounterRemoteRepository remoteRepository,
    required MachineServiceCounterRepository repository,
    required SessionRepository sessionRepository,
    required AccessTokenRefresher tokenRefresher,
  }) : _remoteRepository = remoteRepository,
       _repository = repository,
       _sessionRepository = sessionRepository,
       _tokenRefresher = tokenRefresher;

  final MachineServiceCounterRemoteRepository _remoteRepository;
  final MachineServiceCounterRepository _repository;
  final SessionRepository _sessionRepository;
  final AccessTokenRefresher _tokenRefresher;

  Future<void> execute() async {
    final session = await _sessionRepository.current();
    if (session == null || session.token.isEmpty) return;

    final counters = await _fetchRefreshingOnce(session.token);
    // The operator may have signed out while it downloaded: the next user
    // must not find these machines.
    final current = await _sessionRepository.current();
    if (current?.userId != session.userId) return;
    await _repository.replaceWith(counters);
  }

  Future<List<MachineServiceCounter>> _fetchRefreshingOnce(String token) async {
    try {
      return await _remoteRepository.fetch(token: token);
    } on SyncUnauthorizedException {
      final renewed = await _tokenRefresher.refreshAccessToken();
      return _remoteRepository.fetch(token: renewed);
    }
  }
}
