import '../models/machine_usage.dart';

/// Puerto remoto del uso de maquinaria ligado a tarea (push al backend).
///
/// The HTTP adapter builds the wire payload from [MachineUsage] with the local
/// UUID, which the backend uses so a retry does not duplicate hours. Lanza las
/// excepciones de sync ante 401/4xx/5xx/red.
abstract class MachineUsageRemoteRepository {
  Future<void> push(MachineUsage usage, {required String token});
}
