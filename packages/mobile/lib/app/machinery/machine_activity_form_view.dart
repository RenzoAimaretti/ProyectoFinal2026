import 'dart:async';

import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';
import '../../core/utils/decimal_parser.dart';
import '../../domain/models/catalogs.dart';
import '../../domain/models/enums.dart';
import '../../domain/models/machine_activity.dart';
import '../../presentation/components/buttons/primary_button.dart';
import '../../presentation/components/dialogs/unsaved_changes_guard.dart';
import '../../presentation/components/inputs/custom_dropdown.dart';
import '../../presentation/components/inputs/custom_text_field.dart';
import '../../presentation/components/inputs/date_field.dart';
import '../../presentation/components/selectors/activity_type_selector.dart';
import '../common/user_message.dart';
import 'machine_activity_form_view_model.dart';

/// Formulario de alta de actividad de maquinaria (CUU08).
///
/// Formulario dinámico según el tipo de actividad seleccionado:
/// - Combustible: litros + comprobante; la firma (obligatoria, R019) es la
///   del selector global del dashboard (H24), como en el parte diario.
/// - Mantenimiento / Reparación: costo + descripción del trabajo.
/// - Uso en campo: horas de uso + hectáreas.
///
/// Valida en el form (espejo del `RegisterMachineActivityUseCase`), delega la
/// persistencia al ViewModel y al guardar vuelve a la lista (que se refresca
/// vía stream).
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
  MachineActivityType? _type;

  /// Catalog stream, opened once per form instead of on each build (H52).
  late final Stream<List<Machine>> _machines = widget.viewModel.machines;

  /// Name of the global firm, from one subscription kept for the form's life
  /// (the firm row comes and goes with the activity type).
  StreamSubscription<List<Company>>? _companiesSubscription;
  String? _companyName;

  /// Shown when fuel is chosen and the dashboard has no firm selected.
  static const _noFirmMessage =
      'Elegí una firma en la pantalla principal para cargar combustible.';

  // Controllers por campo (persisten el texto al alternar entre tipos).
  final _fechaController = TextEditingController();
  final _litrosController = TextEditingController();
  final _comprobanteController = TextEditingController();
  final _costoController = TextEditingController();
  final _descripcionController = TextEditingController();
  final _horasController = TextEditingController();
  final _hectareasController = TextEditingController();
  final _observacionesController = TextEditingController();

  late final List<TextEditingController> _textControllers = [
    _fechaController,
    _litrosController,
    _comprobanteController,
    _costoController,
    _descripcionController,
    _horasController,
    _hectareasController,
    _observacionesController,
  ];

  /// Rebuilds the leave guard while the operator types.
  late final Listenable _textFields = Listenable.merge(_textControllers);

  /// Whether the operator entered anything that leaving would discard.
  bool get _hasUnsavedData =>
      _machineId != null ||
      _type != null ||
      _textControllers.any((controller) => controller.text.trim().isNotEmpty);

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
    _costoController.dispose();
    _descripcionController.dispose();
    _horasController.dispose();
    _hectareasController.dispose();
    _observacionesController.dispose();
    super.dispose();
  }

  void _showMessage(String message) {
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(message)));
  }

  /// Espejo de las reglas de dominio (R018–R021): valida máquina, tipo, fecha
  /// y los campos numéricos del tipo elegido. Devuelve el mensaje de error, o
  /// null si es válido.
  String? _validar() {
    if (_machineId == null) {
      return 'Seleccioná la máquina.';
    }
    if (_type == null) {
      return 'Seleccioná un tipo de actividad.';
    }
    if (!isValidDate(_fechaController.text)) {
      return fechaInvalidaMensaje;
    }
    switch (_type!) {
      case MachineActivityType.FUEL:
        final litros = parseDecimal(_litrosController.text);
        if (litros == null || litros <= 0) {
          return 'Los litros de combustible deben ser mayores a 0.';
        }
        if (widget.companyId == null) {
          return _noFirmMessage;
        }
        break;
      case MachineActivityType.MAINTENANCE:
      case MachineActivityType.REPAIR:
        final costo = parseDecimal(_costoController.text);
        if (costo == null || costo <= 0) {
          return 'El costo debe ser mayor a 0.';
        }
        if (_descripcionController.text.trim().isEmpty) {
          return 'Ingresá la descripción del trabajo.';
        }
        break;
      case MachineActivityType.FIELD_USAGE:
        final horas = parseDecimal(_horasController.text);
        if (horas == null || horas <= 0) {
          return 'Las horas de uso deben ser mayores a 0.';
        }
        final hectareas = parseDecimal(_hectareasController.text);
        if (hectareas == null || hectareas <= 0) {
          return 'Las hectáreas deben ser mayores a 0.';
        }
        break;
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
      type: _type!,
      date: _parseDate(_fechaController.text),
      liters: parseDecimal(_litrosController.text),
      receipt: _orNull(_comprobanteController.text),
      cost: parseDecimal(_costoController.text),
      spareParts: _orNull(_descripcionController.text),
      usageHours: parseDecimal(_horasController.text),
      hectares: parseDecimal(_hectareasController.text),
      companyId: widget.companyId,
      observations: _orNull(_observacionesController.text),
    );
  }

  static String? _orNull(String value) {
    final trimmed = value.trim();
    return trimmed.isEmpty ? null : trimmed;
  }

  static DateTime _parseDate(String value) {
    final match =
        RegExp(r'^(\d{2})/(\d{2})/(\d{4})$').firstMatch(value.trim())!;
    final day = int.parse(match.group(1)!);
    final month = int.parse(match.group(2)!);
    final year = int.parse(match.group(3)!);
    return DateTime(year, month, day);
  }

  /// Construye la sección dinámica según el tipo seleccionado.
  List<Widget> _dynamicFields() {
    switch (_type) {
      case MachineActivityType.FUEL:
        return [
          CustomTextField(
            label: 'Litros',
            hint: '0',
            controller: _litrosController,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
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
          _firmaInfo(),
        ];
      case MachineActivityType.MAINTENANCE:
      case MachineActivityType.REPAIR:
        return [
          CustomTextField(
            label: 'Costo',
            hint: '0.00',
            controller: _costoController,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            prefixIcon: Icons.attach_money,
          ),
          const SizedBox(height: 16),
          CustomTextField(
            label: 'Descripción del trabajo',
            hint: 'Descripción del trabajo realizado...',
            controller: _descripcionController,
            maxLines: 3,
            prefixIcon: Icons.settings_suggest,
          ),
        ];
      case MachineActivityType.FIELD_USAGE:
        return [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: CustomTextField(
                  label: 'Horas de uso',
                  hint: '0',
                  controller: _horasController,
                  keyboardType:
                      const TextInputType.numberWithOptions(decimal: true),
                  prefixIcon: Icons.timer_outlined,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: CustomTextField(
                  label: 'Hectáreas',
                  hint: '0.0',
                  controller: _hectareasController,
                  keyboardType:
                      const TextInputType.numberWithOptions(decimal: true),
                  prefixIcon: Icons.landscape,
                ),
              ),
            ],
          ),
        ];
      case null:
        return const [
          Text(
            'Seleccioná un tipo de actividad para ver los campos.',
            style: TextStyle(fontSize: 13, color: AppColors.onSurfaceVariant),
          ),
        ];
    }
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
  Widget _firmaInfo() {
    final companyId = widget.companyId;
    if (companyId == null) {
      return Container(
        width: double.infinity,
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: AppColors.pendingBg,
          borderRadius: BorderRadius.circular(12),
        ),
        child: const Text(
          _noFirmMessage,
          style: TextStyle(fontSize: 13, color: AppColors.pending),
        ),
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Text(
          'Firma',
          style: TextStyle(
            fontSize: 13,
            fontWeight: FontWeight.w500,
            color: AppColors.onSurfaceVariant,
          ),
        ),
        const SizedBox(height: 6),
        Row(
          children: [
            const Icon(
              Icons.business,
              size: 20,
              color: AppColors.onSurfaceVariant,
            ),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                _companyName ?? 'Firma seleccionada',
                style: const TextStyle(
                  fontSize: 15,
                  color: AppColors.onSurface,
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
          backgroundColor: AppColors.surface,
          appBar: AppBar(title: const Text('Actividad de Maquinaria')),
          body: SingleChildScrollView(
            padding: const EdgeInsets.all(20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Máquina',
                  style: TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w700,
                    color: AppColors.onSurface,
                  ),
                ),
                const SizedBox(height: 4),
                const Text(
                  'Registrá una actividad sobre la máquina seleccionada.',
                  style: TextStyle(
                    fontSize: 13,
                    color: AppColors.onSurfaceVariant,
                  ),
                ),
                const SizedBox(height: 16),
                _machineDropdown(),
                const SizedBox(height: 16),
                DateField(controller: _fechaController),
                const SizedBox(height: 24),

                // ── Tipo de actividad + campos dinámicos ────────────────
                ActivityTypeSelector(
                  selected: _type,
                  onChanged: (tipo) => setState(() => _type = tipo),
                ),
                const SizedBox(height: 20),
                ..._dynamicFields(),
                const SizedBox(height: 24),

                // ── Observaciones ───────────────────────────────────────
                CustomTextField(
                  label: 'Observaciones',
                  hint: 'Detalles adicionales de la actividad...',
                  controller: _observacionesController,
                  maxLines: 3,
                  prefixIcon: Icons.notes,
                ),
                const SizedBox(height: 32),
                PrimaryButton(
                  label: 'Guardar actividad',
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
