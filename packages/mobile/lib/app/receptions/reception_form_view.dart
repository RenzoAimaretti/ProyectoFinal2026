import 'package:flutter/material.dart';

import '../../core/theme/theme_context.dart';
import '../../core/utils/decimal_parser.dart';
import '../../domain/models/catalogs.dart';
import '../../domain/models/reception.dart';
import '../../presentation/components/buttons/primary_button.dart';
import '../../presentation/components/dialogs/unsaved_changes_guard.dart';
import '../../presentation/components/inputs/custom_dropdown.dart';
import '../../presentation/components/inputs/date_field.dart';
import '../../presentation/components/inputs/input_items_editor.dart';
import '../../presentation/components/photos/photo_picker_grid.dart';
import '../common/date_text.dart';
import '../common/user_message.dart';
import 'reception_form_view_model.dart';

/// Formulario de alta de recepción de insumos (CUU06).
///
/// Cliente (catálogo real de drift) + ítems de insumo (insumo + cantidad +
/// unidad, reales) + galería de fotos (captura real, persistencia al guardar).
/// Sin número de remito (R014). The date starts as today and is editable
/// (H78); the no-future rule is the use case's. Al guardar valida el
/// cliente; la regla `cantidad > 0` es la del `CreateReceptionUseCase` (H45), cuyo mensaje se
/// muestra tal cual. Delega la persistencia al ViewModel y vuelve a la lista.
class ReceptionFormView extends StatefulWidget {
  const ReceptionFormView({super.key, required this.viewModel});

  final ReceptionFormViewModel viewModel;

  @override
  State<ReceptionFormView> createState() => _ReceptionFormViewState();
}

class _ReceptionFormViewState extends State<ReceptionFormView> {
  String? _clientId;
  List<InputItemValue> _items = const [];

  /// The date starts as today, editable, like every form (H15, H78).
  final String _initialDate = formatDateText(DateTime.now());
  late final _fechaController = TextEditingController(text: _initialDate)
    ..addListener(_onDateChanged);

  /// Whether the operator entered anything that leaving would discard: a
  /// client, a changed date, an input line (even an empty one) or a picked
  /// photo.
  bool get _hasUnsavedData =>
      _clientId != null ||
      _fechaController.text != _initialDate ||
      _items.isNotEmpty ||
      widget.viewModel.pickedPhotoPaths.isNotEmpty;

  @override
  void initState() {
    super.initState();
    // Arranca limpio: descarta fotos/flag de un intento previo cancelado.
    widget.viewModel.reset();
  }

  /// Rebuilds the leave guard while the operator edits the date.
  void _onDateChanged() => setState(() {});

  @override
  void dispose() {
    _fechaController.dispose();
    super.dispose();
  }

  void _showMessage(String message) {
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(message)));
  }

  Future<void> _save() async {
    final decimalError =
        decimalCommaError([for (final item in _items) item.quantityText]);
    if (decimalError != null) {
      _showMessage(decimalError);
      return;
    }
    if (_clientId == null) {
      _showMessage('Seleccioná el cliente que entrega los insumos');
      return;
    }
    if (!isValidDate(_fechaController.text)) {
      _showMessage(fechaInvalidaMensaje);
      return;
    }

    final items = [
      for (final item in _items)
        if (item.inputId.isNotEmpty)
          ReceptionItem(
            inputId: item.inputId,
            quantity: item.quantity,
            unit: item.unit,
          ),
    ];

    try {
      await widget.viewModel.create(
        clientId: _clientId!,
        date: parseDateText(_fechaController.text)!,
        items: items,
      );
      if (mounted) Navigator.pop(context);
    } catch (error, stackTrace) {
      // The form may have been closed while saving (H51).
      if (!mounted) return;
      _showMessage(userMessage(error, stackTrace));
    }
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: widget.viewModel,
      builder: (context, _) {
        return UnsavedChangesGuard(
          hasUnsavedChanges: _hasUnsavedData,
          isSaving: widget.viewModel.isSaving,
          child: Scaffold(
            backgroundColor: context.colorScheme.surface,
            appBar: AppBar(title: const Text('Recepción de Insumos')),
            body: SingleChildScrollView(
              padding: const EdgeInsets.all(20),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Cliente',
                    style: context.textStyles.title.copyWith(
                      fontWeight: FontWeight.w700,
                      color: context.colorScheme.onSurface,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    'Seleccioná el cliente que entrega los insumos.',
                    style: context.textStyles.label.copyWith(
                      color: context.colorScheme.onSurfaceVariant,
                    ),
                  ),
                  const SizedBox(height: 16),
                  _clientDropdown(),
                  const SizedBox(height: 16),
                  DateField(controller: _fechaController),
                  const SizedBox(height: 24),
                  Text(
                    'Insumos recibidos',
                    style: context.textStyles.title.copyWith(
                      fontWeight: FontWeight.w700,
                      color: context.colorScheme.onSurface,
                    ),
                  ),
                  const SizedBox(height: 12),
                  _inputsEditor(),
                  const SizedBox(height: 24),
                  PhotoPickerGrid(
                    photoPickerService: widget.viewModel.photoPickerService,
                    initialPaths: widget.viewModel.pickedPhotoPaths,
                    onPathsChanged: widget.viewModel.setPickedPhotos,
                  ),
                  const SizedBox(height: 32),
                  PrimaryButton(
                    label: 'Guardar recepción',
                    icon: Icons.check,
                    isFullWidth: true,
                    isLoading: widget.viewModel.isSaving,
                    onPressed: _save,
                  ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }

  Widget _clientDropdown() {
    return StreamBuilder<List<Client>>(
      stream: widget.viewModel.clients,
      builder: (context, snapshot) {
        final clients = snapshot.data ?? const <Client>[];
        return CustomDropdown<String>(
          label: 'Cliente',
          hint: 'Seleccionar cliente...',
          items: clients
              .map(
                (c) => DropdownMenuItem<String>(
                  value: c.id,
                  child: Text(c.name),
                ),
              )
              .toList(),
          value: _clientId,
          prefixIcon: Icons.storefront_outlined,
          onChanged: (v) => setState(() => _clientId = v),
        );
      },
    );
  }

  Widget _inputsEditor() {
    return StreamBuilder<List<Input>>(
      stream: widget.viewModel.inputs,
      builder: (context, snapshot) {
        final inputs = snapshot.data ?? const <Input>[];
        final options = inputs
            .map(
              (i) => InputOption(id: i.id, label: i.name, unit: i.unit),
            )
            .toList();
        return InputItemsEditor(
          inputs: options,
          onItemsChanged: (items) => setState(() => _items = items),
        );
      },
    );
  }
}
