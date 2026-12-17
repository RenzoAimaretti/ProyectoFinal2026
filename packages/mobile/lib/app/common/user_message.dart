import 'package:flutter/foundation.dart';

import '../../domain/errors.dart';

/// Message shown for an error the operator cannot act on (a database or file
/// failure, a bug): it never carries the raw error text (H44).
const genericErrorMessage = 'Ocurrió un error inesperado. Intentá de nuevo.';

/// Turns any error into a Spanish message the operator can read.
///
/// Known domain errors keep their meaning; the ones whose text carries an
/// enum name or an id get a readable message instead. Anything else (for
/// example a `SqliteException` or a `FileSystemException` with device paths)
/// shows [genericErrorMessage]. The raw error is always logged with
/// [debugPrint], so it is not lost.
String userMessage(Object error, [StackTrace? stackTrace]) {
  debugPrint('Error shown to the user as a message: $error');
  if (stackTrace != null) debugPrint('$stackTrace');

  return switch (error) {
    MaxPhotosExceededException() => 'No se pueden adjuntar más de 5 fotos.',
    TaskNotFoundException() => 'La tarea seleccionada ya no existe.',
    InvalidItemQuantityException() =>
      'Las cantidades de los insumos deben ser mayores a 0',
    DomainException(:final message) when message.trim().isNotEmpty => message,
    _ => genericErrorMessage,
  };
}
