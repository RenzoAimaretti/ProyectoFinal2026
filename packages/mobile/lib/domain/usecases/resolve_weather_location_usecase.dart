import 'dart:async';

import '../repositories/session_repository.dart';
import '../repositories/task_reader.dart';
import '../repositories/weather_repository.dart';

/// Picks the lot whose weather the dashboard card shows (spec A12).
///
/// The app has no GPS and no selected lot, so it uses the lot of the first
/// task assigned to the signed-in operator. Without such a task it falls back
/// to the backend default lot (the first one with coordinates), like the web
/// dashboard. Returns null when nothing resolves, so the card keeps the local
/// cache.
class ResolveWeatherLocationUseCase {
  ResolveWeatherLocationUseCase({
    required SessionRepository sessionRepository,
    required TaskReader taskReader,
    required WeatherRepository weatherRepository,
  }) : _sessionRepository = sessionRepository,
       _taskReader = taskReader,
       _weatherRepository = weatherRepository;

  final SessionRepository _sessionRepository;
  final TaskReader _taskReader;
  final WeatherRepository _weatherRepository;

  /// The lot id to ask the weather for, or null.
  ///
  /// With no stored session it returns null without asking the backend.
  Future<String?> execute() async {
    try {
      final session = await _sessionRepository.current();
      if (session == null) return null;
      final tasks = await _taskReader.watchAssignedTo(session.userId).first;
      for (final task in tasks) {
        if (task.lotId.isNotEmpty) return task.lotId;
      }
    } catch (_) {
      // No local tasks or no platform plugin: try the backend.
    }
    try {
      return await _weatherRepository.defaultLotId();
    } catch (_) {
      // No network or no session: the card keeps the local cache.
      return null;
    }
  }
}
