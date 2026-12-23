import 'dart:convert';

import 'package:http/http.dart' as http;

import '../../core/config/api_config.dart';
import '../../domain/errors.dart';
import '../../domain/models/machine_service_counter.dart';
import '../../domain/repositories/machine_service_counter_remote_repository.dart';
import '../../domain/services/clock.dart';
import 'api_response_errors.dart';
import 'resilient_http_client.dart';

/// Service counters from `GET /machines/alerts` (R021).
class MachineServiceCounterApiService
    implements MachineServiceCounterRemoteRepository {
  MachineServiceCounterApiService({
    required Clock clock,
    http.Client? client,
    String? baseUrl,
  }) : _clock = clock,
       _ownsClient = client == null,
       _client = client ?? ResilientHttpClient(),
       _baseUrl = baseUrl ?? ApiConfig.baseUrl;

  /// Argentina is a fixed UTC-3, without daylight saving.
  static const _argentinaOffset = Duration(hours: -3);

  final Clock _clock;
  final http.Client _client;
  final bool _ownsClient;
  final String _baseUrl;

  @override
  Future<List<MachineServiceCounter>> fetch({required String token}) async {
    final http.Response response;
    try {
      response = await _client.get(
        Uri.parse('$_baseUrl/machines/alerts'),
        headers: {
          'Content-Type': 'application/json; charset=UTF-8',
          'Authorization': 'Bearer $token',
        },
      );
    } catch (_) {
      throw const SyncRetriableException(
        'No se pudo conectar con el servidor. Verifique su conexión.',
      );
    }
    throwOnErrorStatus(response);
    try {
      final now = _clock.now();
      return [
        for (final row in jsonDecode(response.body) as List<dynamic>)
          ?_counter(row as Map<String, dynamic>, now),
      ];
    } catch (_) {
      // The result replaces the stored counters, so a body in another shape
      // is an error and never an empty list.
      throw const SyncPermanentException(
        'Respuesta inválida del servidor al consultar los mantenimientos',
      );
    }
  }

  /// Null when the type of the machine has no limit: nothing to notify.
  MachineServiceCounter? _counter(Map<String, dynamic> row, DateTime now) {
    final hoursLimit = (row['hoursLimit'] as num?)?.toDouble();
    final hectaresLimit = (row['hectaresLimit'] as num?)?.toDouble();
    if (hoursLimit == null && hectaresLimit == null) return null;
    final lastServiceAt = row['lastServiceAt'] as String?;
    return MachineServiceCounter(
      machineId: row['id'] as String,
      companyId: row['companyId'] as String,
      machineName: row['name'] as String,
      hours: (row['hoursSinceService'] as num).toDouble(),
      hectares: (row['hectaresSinceService'] as num).toDouble(),
      hoursLimit: hoursLimit,
      hectaresLimit: hectaresLimit,
      lastServiceDay: lastServiceAt == null ? null : _day(lastServiceAt),
      updatedAt: now,
    );
  }

  DateTime _day(String instant) {
    final local = DateTime.parse(instant).toUtc().add(_argentinaOffset);
    return DateTime(local.year, local.month, local.day);
  }

  /// Closes the HTTP client when this service created it.
  void close() {
    if (_ownsClient) _client.close();
  }
}
