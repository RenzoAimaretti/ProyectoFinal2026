import 'models/enums.dart';

/// Errores de dominio (application errors).
///
/// El dominio no conoce HTTP ni widgets; lanza estas excepciones y la capa de
/// presentación las traduce a mensajes de UI (ver `hexagonal-conventions.md`).
class DomainException implements Exception {
  const DomainException(this.message);

  final String message;

  @override
  String toString() => message;
}

/// R009: el lote no tiene receta agronómica, por lo que no se puede cargar el
/// parte diario. El mensaje es para el operario: nombra el lote y nunca muestra
/// su id; [lotId] queda para quien necesite identificarlo.
class LotWithoutRecipeException extends DomainException {
  LotWithoutRecipeException(this.lotId, {String? lotName})
      : super(lotName != null && lotName.trim().isNotEmpty
            ? '${lotName.trim()} no tiene una receta agronómica asociada'
            : 'El lote de la tarea no tiene una receta agronómica asociada');

  final String lotId;
}

/// Parte diario sin insumos consumidos. El backend exige al menos uno: sin esta
/// validación local el parte se guardaría, el envío fallaría con 4xx y quedaría
/// FAILED sin llegar nunca.
class DailyReportWithoutItemsException extends DomainException {
  const DailyReportWithoutItemsException()
      : super('El parte debe tener al menos un insumo consumido');
}

/// La tarea referenciada al cargar un parte diario no existe.
class TaskNotFoundException extends DomainException {
  TaskNotFoundException(String taskId)
      : super('La tarea $taskId no existe');
}

/// R018–R021: campos requeridos según el tipo de actividad de maquinaria.
class InvalidMachineActivityException extends DomainException {
  const InvalidMachineActivityException(super.message);
}

/// R021: el uso de maquinaria debe estar ligado a una tarea válida con al
/// menos una medición positiva.
class InvalidMachineUsageException extends DomainException {
  const InvalidMachineUsageException(super.message);
}

/// R008: no se pueden adjuntar más de 5 fotos por entidad.
class MaxPhotosExceededException extends DomainException {
  MaxPhotosExceededException(PhotoEntityType entityType, String entityId)
      : super(
          'Máximo de 5 fotos alcanzado para ${entityType.name} ($entityId)',
        );
}

/// R008 (S8.4, S8.5): a picked photo is not JPEG, PNG or WEBP, or is over
/// 6 MB. [message] is the text the form shows.
class InvalidPhotoFileException extends DomainException {
  const InvalidPhotoFileException(super.message);
}

/// Hectáreas y horas deben ser mayores a cero (jornada obligatoria).
class InvalidWorkDataException extends DomainException {
  const InvalidWorkDataException(super.message);
}

/// A reception describes goods already received: its date cannot be future
/// (H78).
class InvalidReceptionException extends DomainException {
  const InvalidReceptionException(super.message);
}

/// La cantidad de un ítem de consumo/recepción debe ser mayor a cero.
class InvalidItemQuantityException extends DomainException {
  const InvalidItemQuantityException(super.message);
}

// ─── Authentication ──────────────────────────────────────────────────────────

/// Why the auth port could not log the user in.
enum LoginFailure {
  /// The backend rejected the email or password (HTTP 401).
  invalidCredentials,

  /// Too many failed attempts: the account is locked for a while (HTTP 423).
  accountLocked,

  /// The backend answered with a server error (HTTP 5xx).
  serverUnavailable,

  /// The request never got an answer (no network, timeout).
  noConnection,

  /// The backend answered 200 with a body the app cannot read.
  invalidResponse,

  /// Any other rejection (another 4xx).
  rejected,
}

/// A login attempt failed. The auth adapter translates its transport errors
/// into this, so nothing from the HTTP layer crosses the `AuthRepository` port
/// (H47). The presentation layer turns [failure] into a message for the user.
///
/// [serverMessage] is the message the backend wrote, when it sent one (for
/// example the lockout text with the remaining time); [remainingSeconds] is
/// the lockout time left, when known.
class LoginFailedException extends DomainException {
  LoginFailedException(
    this.failure, {
    this.serverMessage,
    this.remainingSeconds,
  }) : super('Login failed: ${failure.name}');

  final LoginFailure failure;
  final String? serverMessage;
  final int? remainingSeconds;
}

// ─── Sincronización (Sprint 2) ────────────────────────────────────────────────

/// Error de sync retriable (5xx/red): el engine reintenta con backoff.
class SyncRetriableException extends DomainException {
  const SyncRetriableException(super.message);
}

/// A retriable error that is not retried in the same cycle: the row stays
/// `PENDING` after one try and the cycle stops, so the next trigger tries
/// again. A photo upload that got no answer uses it: each try may wait
/// minutes, and the rows behind it should not wait five of them.
class SyncRetryNextCycleException extends SyncRetriableException {
  const SyncRetryNextCycleException(super.message);
}

/// Error de sync permanente (4xx): poison message, la fila queda `FAILED` sin
/// reintentar y sin bloquear la cola.
class SyncPermanentException extends DomainException {
  const SyncPermanentException(super.message);
}

/// No active session to push with (for example, a rejected refresh already
/// cleared it). The engine leaves the row `PENDING` and stops the cycle, so
/// the queue syncs again once the operator logs back in.
class SyncSessionUnavailableException extends DomainException {
  const SyncSessionUnavailableException(super.message);
}

/// HTTP 401: la maneja el handler (refresh-on-401 con un retry), no el engine.
class SyncUnauthorizedException extends DomainException {
  const SyncUnauthorizedException(super.message);
}

/// Logout con registros del outbox sin enviar: si se cierra la sesión se
/// descartan (nunca se envían con el token de otro usuario). La UI pide
/// confirmación explícita antes de reintentar con `discardPending: true`.
///
/// [pendingCount] counts records still waiting to be sent (the same number as
/// the pending badge); [rejectedCount] counts the ones the server rejected.
class PendingSyncOnLogoutException extends DomainException {
  PendingSyncOnLogoutException(this.pendingCount, {this.rejectedCount = 0})
    : super(
        rejectedCount == 0
            ? 'Hay $pendingCount registros sin sincronizar'
            : pendingCount == 0
            ? 'Hay $rejectedCount '
                  '${rejectedCount == 1 ? 'registro' : 'registros'} con '
                  'error sin sincronizar'
            : 'Hay $pendingCount registros pendientes y $rejectedCount '
                  'con error sin sincronizar',
      );

  final int pendingCount;
  final int rejectedCount;
}
