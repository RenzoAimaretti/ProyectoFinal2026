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
import '../../presentation/components/selectors/activity_type_selector.dart';
import '../common/date_text.dart';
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
/// The form checks only what the use case cannot see (machine and type chosen,
/// a readable date, the dashboard firm); the amounts, the description and the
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
  MachineActivityType? _type;

  /// Catalog stream, opened once per form instead of on each build (H52).
  late final Stream<List<Machine>> _machines =
      widget.viewModel.machinesFor(widget.companyId);

  /// Name of the global firm, from one subscription kept for the form's life
  /// (the firm row comes and goes with the activity type).
  StreamSubscription<List<Company>>? _companiesSubscription;
  String? _companyName;

  /// Shown when fuel is chosen and the dashboard has no firm selected.
  static const _noCompanyMessage =
      'Elegí una firma en la pantalla principal para cargar combustible.';

  // Controllers por campo (persisten el texto al alternar entre tipos).
  /// The date starts as today, editable, like every form (H15).
  final String _initialDate = formatDateText(DateTime.now());
  late final _fechaController = TextEditingController(text: _initialDate);
  final _litrosController = TextEditingController();
  final _comprobanteController = TextEditingController();
  final _costoController = TextEditingController();
  final _descripcionController = TextEditingController();
  final _horasController = TextEditingController();
  final _hectaresController = TextEditingController();
  final _observacionesController = TextEditingController();

  late final List<TextEditingController> _textControllers = [
    _fechaController,
    _litrosController,
    _comprobanteController,
    _costoController,
    _descripcionController,
    _horasController,
    _hectaresController,
    _observacionesController,
  ];

  /// Rebuilds the leave guard while the operator types.
  late final Listenable _textFields = Listenable.merge(_textControllers);

  /// Whether the operator entered anything that leaving would discard. The
  /// date prefilled with today only counts once it was changed.
  bool get _hasUnsavedData =>
      _machineId != null ||
      _type != null ||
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
    _costoController.dispose();
    _descripcionController.dispose();
    _horasController.dispose();
    _hectaresController.dispose();
    _observacionesController.dispose();
    super.dispose();
  }

  void _showMessage(String message) {
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(message)));
  }

  /// Checks the choices, the date text and the dashboard firm. The fields of
  /// each type (R018–R021) are checked by the use case. Devuelve el mensaje de
  /// error, o null si es válido.
  String? _validar() {
    final decimalError = decimalCommaError(_shownNumberTexts);
    if (decimalError != null) return decimalError;
    if (_machineId == null) {
      return 'Seleccioná la máquina.';
    }
    if (_type == null) {
      return 'Seleccioná un tipo de actividad.';
    }
    if (!isValidDate(_fechaController.text)) {
      return fechaInvalidaMensaje;
    }
    // Fuel is paid by the dashboard firm (R019): the form says where to
    // choose it, which the use case cannot.
    if (_type == MachineActivityType.fuel && widget.companyId == null) {
      return _noCompanyMessage;
    }
    return null;
  }

  /// Numeric fields shown for the chosen type; text left in another type's
  /// fields is not reported (H78).
  List<String> get _shownNumberTexts => switch (_type) {
        MachineActivityType.fuel => [_litrosController.text],
        MachineActivityType.maintenance ||
        MachineActivityType.repair =>
          [_costoController.text],
        MachineActivityType.fieldUsage => [
            _hectaresController.text,
            _horasController.text,
          ],
        _ => const [],
      };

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
      date: parseDateText(_fechaController.text)!,
      liters: parseDecimal(_litrosController.text),
      receipt: _orNull(_comprobanteController.text),
      cost: parseDecimal(_costoController.text),
      spareParts: _orNull(_descripcionController.text),
      usageHours: parseDecimal(_horasController.text),
      hectares: parseDecimal(_hectaresController.text),
      companyId: widget.companyId,
      observations: _orNull(_observacionesController.text),
    );
  }

  static String? _orNull(String value) {
    final trimmed = value.trim();
    return trimmed.isEmpty ? null : trimmed;
  }

  /// Construye la sección dinámica según el tipo seleccionado.
  List<Widget> _dynamicFields() {
    switch (_type) {
      case MachineActivityType.fuel:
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
          _companyInfo(),
        ];
      case MachineActivityType.maintenance:
      case MachineActivityType.repair:
        return [
          CustomTextField(
            label: 'Costo',
            hint: '0,00',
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
      case MachineActivityType.fieldUsage:
        return [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: CustomTextField(
                  label: 'Hectáreas',
                  hint: '0,0',
                  controller: _hectaresController,
                  keyboardType:
                      const TextInputType.numberWithOptions(decimal: true),
                  prefixIcon: Icons.landscape,
                ),
              ),
              const SizedBox(width: 12),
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
            ],
          ),
        ];
      case null:
        return [
          Text(
            'Seleccioná un tipo de actividad para ver los campos.',
            style: context.textStyles.label.copyWith(
              color: context.colorScheme.onSurfaceVariant,
            ),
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
          appBar: AppBar(title: const Text('Actividad de Maquinaria')),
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
                  'Registrá una actividad sobre la máquina seleccionada.',
                  style: context.textStyles.label.copyWith(
                    color: context.colorScheme.onSurfaceVariant,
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
