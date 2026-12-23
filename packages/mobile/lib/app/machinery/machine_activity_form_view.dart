import 'dart:async';

import 'package:flutter/material.dart';

import '../../core/theme/theme_context.dart';
import '../../core/utils/decimal_parser.dart';
import '../../domain/models/catalogs.dart';
import '../../domain/models/enums.dart';
import '../../domain/models/machine_activity.dart';
import '../../presentation/components/buttons/primary_button.dart';
import '../../presentation/components/dialogs/unsaved_changes_guard.dart';
import '../../presentation/components/inputs/custom_dropdown.dart';
import '../../presentation/components/inputs/custom_text_field.dart';
import '../../presentation/components/inputs/date_field.dart';
import '../common/date_text.dart';
import '../common/user_message.dart';
import 'machine_activity_form_view_model.dart';

/// Fuel load form (CUU08): litres and receipt; the firm that pays it
/// (mandatory, R019) is the one of the dashboard selector (H24).
///
/// Only fuel is registered here: the server rejects maintenance and repairs
/// from an operator (H83), and field usage is registered on a task
/// (`MachineUsageFormView`). The history still lists stored activities of
/// every type.
///
/// The form checks only what the use case cannot see (machine chosen, a
/// readable date, the dashboard firm); the amounts and the
/// no-future date are `RegisterMachineActivityUseCase` rules, whose message is
/// shown as is (H45). Al guardar vuelve a la lista (que se refresca vía
/// stream).
class MachineActivityFormView extends StatefulWidget {
  const MachineActivityFormView({
    super.key,
    required this.viewModel,
    this.companyId,
  });

  final MachineActivityFormViewModel viewModel;

  /// Firm selected on the dashboard (`Session.companyId`). The activity is
  /// stored with it (R019); the form does not ask for it again (H24).
  final String? companyId;

  @override
  State<MachineActivityFormView> createState() =>
      _MachineActivityFormViewState();
}

class _MachineActivityFormViewState extends State<MachineActivityFormView> {
  String? _machineId;

  /// Catalog stream, opened once per form instead of on each build (H52).
  late final Stream<List<Machine>> _machines =
      widget.viewModel.machinesFor(widget.companyId);

  /// Name of the global firm, from one subscription kept for the form's life.
  StreamSubscription<List<Company>>? _companiesSubscription;
  String? _companyName;

  /// Shown when the dashboard has no firm selected.
  static const _noCompanyMessage =
      'Elegí una firma en la pantalla principal para cargar combustible.';

  /// The date starts as today, editable, like every form (H15).
  final String _initialDate = formatDateText(DateTime.now());
  late final _fechaController = TextEditingController(text: _initialDate);
  final _litrosController = TextEditingController();
  final _comprobanteController = TextEditingController();
  final _observacionesController = TextEditingController();

  late final List<TextEditingController> _textControllers = [
    _fechaController,
    _litrosController,
    _comprobanteController,
    _observacionesController,
  ];

  /// Rebuilds the leave guard while the operator types.
  late final Listenable _textFields = Listenable.merge(_textControllers);

  /// Whether the operator entered anything that leaving would discard. The
  /// date prefilled with today only counts once it was changed.
  bool get _hasUnsavedData =>
      _machineId != null ||
      _fechaController.text != _initialDate ||
      _textControllers
          .where((controller) => controller != _fechaController)
          .any((controller) => controller.text.trim().isNotEmpty);

  @override
  void initState() {
    super.initState();
    final companyId = widget.companyId;
    if (companyId != null) {
      _companiesSubscription = widget.viewModel.companies.listen((companies) {
        final name = companies
            .where((c) => c.id == companyId)
            .map((c) => c.name)
            .firstOrNull;
        if (mounted && name != _companyName) {
          setState(() => _companyName = name);
        }
      });
    }
  }

  @override
  void dispose() {
    _companiesSubscription?.cancel();
    _fechaController.dispose();
    _litrosController.dispose();
    _comprobanteController.dispose();
    _observacionesController.dispose();
    super.dispose();
  }

  void _showMessage(String message) {
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(message)));
  }

  /// Checks the machine, the date text and the dashboard firm; the litres
  /// (R018) are checked by the use case. Devuelve el mensaje de error, o null
  /// si es válido.
  String? _validar() {
    final decimalError = decimalCommaError([_litrosController.text]);
    if (decimalError != null) return decimalError;
    if (_machineId == null) {
      return 'Seleccioná la máquina.';
    }
    if (!isValidDate(_fechaController.text)) {
      return fechaInvalidaMensaje;
    }
    // Fuel is paid by the dashboard firm (R019): the form says where to
    // choose it, which the use case cannot.
    if (widget.companyId == null) {
      return _noCompanyMessage;
    }
    return null;
  }

  Future<void> _save() async {
    final error = _validar();
    if (error != null) {
      _showMessage(error);
      return;
    }

    try {
      await widget.viewModel.register(_buildActivity());
      if (mounted) Navigator.pop(context);
    } catch (error, stackTrace) {
      // The form may have been closed while saving (H51).
      if (!mounted) return;
      _showMessage(userMessage(error, stackTrace));
    }
  }

  /// Construye la [MachineActivity] desde el estado del form. Los campos
  /// vacíos se mapean a null; la fecha se parsea a `DateTime` (ya validada).
  MachineActivity _buildActivity() {
    return MachineActivity(
      machineId: _machineId!,
      type: MachineActivityType.fuel,
      date: parseDateText(_fechaController.text)!,
      liters: parseDecimal(_litrosController.text),
      receipt: _orNull(_comprobanteController.text),
      companyId: widget.companyId,
      observations: _orNull(_observacionesController.text),
    );
  }

  static String? _orNull(String value) {
    final trimmed = value.trim();
    return trimmed.isEmpty ? null : trimmed;
  }

  Widget _machineDropdown() {
    return StreamBuilder<List<Machine>>(
      stream: _machines,
      builder: (context, snapshot) {
        final machines = snapshot.data ?? const <Machine>[];
        return CustomDropdown<String>(
          label: 'Máquina',
          hint: 'Seleccionar máquina...',
          items: machines
              .map(
                (m) => DropdownMenuItem<String>(
                  value: m.id,
                  child: Text(m.name),
                ),
              )
              .toList(),
          value: _machineId,
          prefixIcon: Icons.agriculture,
          onChanged: (v) => setState(() => _machineId = v),
        );
      },
    );
  }

  /// Read-only firm that pays the fuel (R019): the dashboard's global firm.
  Widget _companyInfo() {
    final companyId = widget.companyId;
    if (companyId == null) {
      return Container(
        width: double.infinity,
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: context.palette.warning.container,
          borderRadius: BorderRadius.circular(12),
        ),
        child: Text(
          _noCompanyMessage,
          style: context.textStyles.label.copyWith(
            color: context.palette.warning.color,
          ),
        ),
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          'Firma',
          style: context.textStyles.label.copyWith(
            fontWeight: FontWeight.w500,
            color: context.colorScheme.onSurfaceVariant,
          ),
        ),
        const SizedBox(height: 6),
        Row(
          children: [
            Icon(
              Icons.business,
              size: 20,
              color: context.colorScheme.onSurfaceVariant,
            ),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                _companyName ?? 'Firma seleccionada',
                style: context.textStyles.emphasis.copyWith(
                  color: context.colorScheme.onSurface,
                ),
              ),
            ),
          ],
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      // The guard follows the typed text and the saving state (H51).
      listenable: Listenable.merge([_textFields, widget.viewModel]),
      builder: (context, child) => UnsavedChangesGuard(
        hasUnsavedChanges: _hasUnsavedData,
        isSaving: widget.viewModel.isSaving,
        child: child!,
      ),
      child: _buildForm(),
    );
  }

  Widget _buildForm() {
    return ListenableBuilder(
      listenable: widget.viewModel,
      builder: (context, _) {
        return Scaffold(
          backgroundColor: context.colorScheme.surface,
          appBar: AppBar(title: const Text('Carga de Combustible')),
          body: SingleChildScrollView(
            padding: const EdgeInsets.all(20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Máquina',
                  style: context.textStyles.title.copyWith(
                    fontWeight: FontWeight.w700,
                    color: context.colorScheme.onSurface,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  'Registrá una compra o ingreso de combustible para la máquina.',
                  style: context.textStyles.label.copyWith(
                    color: context.colorScheme.onSurfaceVariant,
                  ),
                ),
                const SizedBox(height: 16),
                _machineDropdown(),
                const SizedBox(height: 16),
                DateField(controller: _fechaController),
                const SizedBox(height: 24),

                // ── Combustible ─────────────────────────────────────────
                CustomTextField(
                  label: 'Litros',
                  hint: '0',
                  controller: _litrosController,
                  keyboardType:
                      const TextInputType.numberWithOptions(decimal: true),
                  prefixIcon: Icons.local_gas_station,
                ),
                const SizedBox(height: 16),
                CustomTextField(
                  label: 'Comprobante',
                  hint: 'Nº de comprobante / ticket...',
                  controller: _comprobanteController,
                  prefixIcon: Icons.receipt_long,
                ),
                const SizedBox(height: 16),
                _companyInfo(),
                const SizedBox(height: 24),

                // ── Observaciones ───────────────────────────────────────
                CustomTextField(
                  label: 'Observaciones',
                  hint: 'Detalles adicionales de la carga...',
                  controller: _observacionesController,
                  maxLines: 3,
                  prefixIcon: Icons.notes,
                ),
                const SizedBox(height: 32),
                PrimaryButton(
                  label: 'Guardar carga',
                  icon: Icons.save,
                  isFullWidth: true,
                  isLoading: widget.viewModel.isSaving,
                  onPressed: _save,
                ),
              ],
            ),
          ),
        );
      },
    );
  }
}
