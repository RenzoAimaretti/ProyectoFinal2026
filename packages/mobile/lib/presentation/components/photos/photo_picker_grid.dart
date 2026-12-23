import 'dart:io';

import 'package:flutter/material.dart';
import '../../../core/theme/theme_context.dart';
import '../../../domain/errors.dart';
import '../../../domain/repositories/photo_picker.dart';

const double _tileSize = 80;

enum _PhotoSource { camera, gallery }

/// Grilla de fotos del Design System Agropecuario (máx 5 por entidad, R008).
///
/// Captura fotos reales (cámara/galería) vía el puerto [PhotoPicker], muestra
/// miniaturas con `Image.file` y notifica la lista de rutas seleccionadas por
/// [onPathsChanged]. La persistencia en drift (vía `AddPhotoUseCase`) la
/// coordina el ViewModel del formulario al guardar: esta grilla solo gestiona
/// la selección de archivos, sin tocar repositorios.
class PhotoPickerGrid extends StatefulWidget {
  const PhotoPickerGrid({
    super.key,
    this.maxPhotos = 5,
    this.photoPickerService,
    this.initialPaths = const [],
    this.onPathsChanged,
  });

  /// Máximo de fotos permitidas (R008).
  final int maxPhotos;

  /// Photo source injected from the composition root. When null the grid only
  /// shows the given photos and the add tile stays disabled: the widget never
  /// creates a concrete picker.
  final PhotoPicker? photoPickerService;

  /// Rutas ya seleccionadas (modo controlado desde el ViewModel).
  final List<String> initialPaths;

  /// Se dispara con la lista actual de rutas seleccionadas cada vez que se
  /// agrega o quita una foto.
  final ValueChanged<List<String>>? onPathsChanged;

  @override
  State<PhotoPickerGrid> createState() => _PhotoPickerGridState();
}

class _PhotoPickerGridState extends State<PhotoPickerGrid> {
  late List<String> _paths;

  @override
  void initState() {
    super.initState();
    _paths = List.of(widget.initialPaths);
  }

  @override
  void didUpdateWidget(covariant PhotoPickerGrid oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.initialPaths != widget.initialPaths) {
      _paths = List.of(widget.initialPaths);
    }
  }

  Future<void> _addPhoto() async {
    final source = await showModalBottomSheet<_PhotoSource>(
      context: context,
      backgroundColor: context.colorScheme.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(16)),
      ),
      builder: (context) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(
              leading: Icon(
                Icons.photo_camera_outlined,
                color: context.colorScheme.primary,
              ),
              title: const Text('Cámara'),
              onTap: () => Navigator.pop(context, _PhotoSource.camera),
            ),
            ListTile(
              leading: Icon(
                Icons.photo_library_outlined,
                color: context.colorScheme.primary,
              ),
              title: const Text('Galería'),
              onTap: () => Navigator.pop(context, _PhotoSource.gallery),
            ),
          ],
        ),
      ),
    );

    final picker = widget.photoPickerService;
    if (source == null || picker == null || !mounted) return;

    final String? path;
    try {
      path = source == _PhotoSource.camera
          ? await picker.pickFromCamera()
          : await picker.pickFromGallery();
    } on PhotoPickFailure catch (e) {
      if (mounted) _showError(_failureMessage(source, e));
      return;
    } on InvalidPhotoFileException catch (e) {
      // Not JPG, PNG or WEBP, or over 6 MB (S8.4, S8.5): not added.
      if (mounted) _showError(e.message);
      return;
    } catch (_) {
      // Any other plugin error must not escape as an uncaught exception.
      if (mounted) _showError(_genericError);
      return;
    }

    // Usuario canceló la captura.
    final picked = path;
    if (picked == null || !mounted) return;

    setState(() => _paths.add(picked));
    widget.onPathsChanged?.call(List.unmodifiable(_paths));
  }

  static const _genericError = 'No se pudo obtener la foto. Intentá de nuevo.';

  String _failureMessage(_PhotoSource source, PhotoPickFailure failure) {
    if (!failure.permissionDenied) return _genericError;
    final target = source == _PhotoSource.camera ? 'la cámara' : 'la galería';
    return 'No hay permiso para usar $target. '
        'Se puede habilitar desde los ajustes del teléfono.';
  }

  void _showError(String message) {
    ScaffoldMessenger.maybeOf(context)
      ?..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(message)));
  }

  void _removePhoto(String path) {
    setState(() => _paths.remove(path));
    widget.onPathsChanged?.call(List.unmodifiable(_paths));
  }

  @override
  Widget build(BuildContext context) {
    final isFull = _paths.length >= widget.maxPhotos;
    final canAdd = !isFull && widget.photoPickerService != null;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        // ── Encabezado con contador ──────────────────────────────────────
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text(
              'Fotografías',
              style: context.textStyles.label.copyWith(
                fontWeight: FontWeight.w500,
                color: context.colorScheme.onSurfaceVariant,
              ),
            ),
            Text(
              '${_paths.length}/${widget.maxPhotos}',
              style: context.textStyles.label.copyWith(
                fontWeight: FontWeight.w600,
                color: context.colorScheme.primary,
              ),
            ),
          ],
        ),
        const SizedBox(height: 10),

        // ── Miniaturas + tile agregar ────────────────────────────────────
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            for (final path in _paths)
              _PhotoTile(path: path, onRemove: () => _removePhoto(path)),
            _AddTile(enabled: canAdd, onTap: canAdd ? _addPhoto : null),
          ],
        ),
      ],
    );
  }
}

/// Miniatura real (`Image.file`) con botón de quitar.
class _PhotoTile extends StatelessWidget {
  const _PhotoTile({required this.path, required this.onRemove});

  final String path;
  final VoidCallback onRemove;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: _tileSize,
      height: _tileSize,
      decoration: BoxDecoration(
        color: context.colorScheme.primaryContainer,
        borderRadius: BorderRadius.circular(12),
      ),
      child: Stack(
        children: [
          ClipRRect(
            borderRadius: BorderRadius.circular(12),
            child: Image.file(
              File(path),
              width: _tileSize,
              height: _tileSize,
              fit: BoxFit.cover,
              errorBuilder: (context, error, stack) => Center(
                child: Icon(
                  Icons.image_outlined,
                  size: 32,
                  color: context.colorScheme.primary,
                ),
              ),
            ),
          ),
          Positioned(
            top: 4,
            right: 4,
            child: Semantics(
              button: true,
              label: 'Quitar foto',
              child: GestureDetector(
                onTap: onRemove,
                child: Container(
                  width: 22,
                  height: 22,
                  decoration: BoxDecoration(
                    color: context.colorScheme.error,
                    shape: BoxShape.circle,
                  ),
                  child: Icon(
                    Icons.close,
                    size: 14,
                    color: context.colorScheme.onError,
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// Tile "agregar foto" con ícono de cámara; se apaga al llegar al máximo.
class _AddTile extends StatelessWidget {
  const _AddTile({required this.enabled, this.onTap});

  final bool enabled;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: true,
      enabled: enabled,
      label: 'Agregar foto',
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        child: Container(
          width: _tileSize,
          height: _tileSize,
          decoration: BoxDecoration(
            color: enabled
                ? context.palette.surfaceContainer
                : context.palette.surfaceContainerHigh,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(
              color: enabled
                  ? context.colorScheme.outlineVariant
                  : context.colorScheme.outline,
            ),
          ),
          child: Icon(
            Icons.add_a_photo_outlined,
            size: 28,
            color: enabled
                ? context.colorScheme.primary
                : context.colorScheme.outline,
          ),
        ),
      ),
    );
  }
}
