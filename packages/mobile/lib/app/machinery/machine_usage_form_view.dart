import 'package:flutter/material.dart';

import '../../core/theme/theme_context.dart';
import '../../core/utils/decimal_parser.dart';
import '../../domain/models/catalogs.dart';
import '../../domain/models/machine_usage.dart';
import '../../presentation/components/buttons/primary_button.dart';
import '../../presentation/components/dialogs/unsaved_changes_guard.dart';
import '../../presentation/components/inputs/custom_dropdown.dart';
import '../../presentation/components/inputs/custom_text_field.dart';
import '../../presentation/components/inputs/date_field.dart';
import '../common/date_text.dart';
import '../common/user_message.dart';
import 'machine_usage_form_view_model.dart';

/// Formulario de uso de maquinaria ligado a una tarea (CUU08, R021).
///
/// Todo el uso en campo corresponde a una tarea: se elige la tarea asignada, la
/// máquina, las horas y/o hectáreas, la fecha real del trabajo y notas
/// opcionales. El guardado local encola el push idempotente (T12).
///
/// The form only checks what the use case cannot see (choices made and a
/// readable date); the measures and the no-future date are the use case's
/// rules, whose message is shown as is (H45).
class MachineUsageFormView extends StatefulWidget {
  const MachineUsageFormView({super.key, required this.viewModel});

  final MachineUsageFormViewModel viewModel;

  @override
  State<MachineUsageFormView> createState() => _MachineUsageFormViewState();
}

class _MachineUsageFormViewState extends State<MachineUsageFormView> {
  String? _taskId;
  String? _machineId;
  /// The date starts as today, editable, like every form (H15).
  final String _initialDate = formatDateText(DateTime.now());
  late final _fechaController = TextEditingController(text: _initialDate);
  final _horasController = TextEditingController();
  final _hectareasController = TextEditingController();
  final _observacionesController = TextEditingController();

  late final List<TextEditingController> _textControllers = [
    _fechaController,
    _horasController,
    _hectareasController,
    _observacionesController,
  ];

  /// Rebuilds the leave guard while the operator types.
  late final Listenable _textFields = Listenable.merge(_textControllers);

  /// Whether the operator entered anything that leaving would discard. The
  /// date prefilled with today only counts once it was changed.
  bool get _hasUnsavedData =>
      _taskId != null ||
      _machineId != null ||
      _fechaController.text != _initialDate ||
      _textControllers
          .where((controller) => controller != _fechaController)
          .any((controller) => controller.text.trim().isNotEmpty);

  @override
  void dispose() {
    _fechaController.dispose();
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

  String? _validar() {
    final decimalError = decimalCommaError(
      [_horasController.text, _hectareasController.text],
    );
    if (decimalError != null) return decimalError;
    if (_taskId == null) {
      return 'Seleccioná la tarea a la que corresponde el uso.';
    }
    if (_machineId == null) {
      return 'Seleccioná la máquina.';
    }
    if (!isValidDate(_fechaController.text)) {
      return fechaInvalidaMensaje;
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
      await widget.viewModel.register(
        MachineUsage(
          taskId: _taskId!,
          machineId: _machineId!,
          operatorId: widget.viewModel.operatorId,
          usageHours: parseDecimal(_horasController.text),
          hectares: parseDecimal(_hectareasController.text),
          workDate: parseDateText(_fechaController.text)!,
          observations: _orNull(_observacionesController.text),
        ),
      );
      if (mounted) Navigator.pop(context);
    } catch (error, stackTrace) {
      // The form may have been closed while saving (H51).
      if (!mounted) return;
      _showMessage(userMessage(error, stackTrace));
    }
  }

  static String? _orNull(String value) {
    final trimmed = value.trim();
    return trimmed.isEmpty ? null : trimmed;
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
          appBar: AppBar(title: const Text('Uso de Maquinaria')),
          body: SingleChildScrollView(
            padding: const EdgeInsets.all(20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Uso por tarea',
                  style: context.textStyles.title.copyWith(
                    fontWeight: FontWeight.w700,
                    color: context.colorScheme.onSurface,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  'Todo el uso en campo se registra sobre la tarea donde se trabajó.',
                  style: context.textStyles.label.copyWith(
                    color: context.colorScheme.onSurfaceVariant,
                  ),
                ),
                const SizedBox(height: 16),
                _taskDropdown(),
                const SizedBox(height: 16),
                _machineDropdown(),
                const SizedBox(height: 16),
                DateField(controller: _fechaController),
                const SizedBox(height: 16),
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(
                      child: CustomTextField(
                        label: 'Hectáreas',
                        hint: '0,0',
                        controller: _hectareasController,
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
                const SizedBox(height: 16),
                CustomTextField(
                  label: 'Observaciones',
                  hint: 'Detalles del trabajo...',
                  controller: _observacionesController,
                  maxLines: 3,
                  prefixIcon: Icons.notes,
                ),
                const SizedBox(height: 32),
                PrimaryButton(
                  label: 'Guardar uso',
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

  Widget _taskDropdown() {
    return StreamBuilder<List<MachineUsageTaskOption>>(
      stream: widget.viewModel.taskOptions,
      builder: (context, snapshot) {
        final options = snapshot.data ?? const <MachineUsageTaskOption>[];
        return CustomDropdown<String>(
          label: 'Tarea',
          hint: options.isEmpty
              ? 'No tenés tareas asignadas'
              : 'Seleccionar tarea...',
          items: options
              .map(
                (option) => DropdownMenuItem<String>(
                  value: option.task.id,
                  child: Text(option.label),
                ),
              )
              .toList(),
          value: _taskId,
          prefixIcon: Icons.assignment_outlined,
          onChanged: (value) => setState(() => _taskId = value),
        );
      },
    );
  }

  Widget _machineDropdown() {
    return StreamBuilder<List<Machine>>(
      stream: widget.viewModel.machines,
      builder: (context, snapshot) {
        final machines = snapshot.data ?? const <Machine>[];
        return CustomDropdown<String>(
          label: 'Máquina',
          // An empty list disables the dropdown, so say why instead of
          // inviting a pick that cannot happen.
          hint: machines.isNotEmpty
              ? 'Seleccionar máquina...'
              : widget.viewModel.hasCompany
                  ? 'No hay máquinas activas para esta firma'
                  : 'No hay máquinas activas',
          items: machines
              .map(
                (machine) => DropdownMenuItem<String>(
                  value: machine.id,
                  child: Text(machine.name),
                ),
              )
              .toList(),
          value: _machineId,
          prefixIcon: Icons.agriculture,
          onChanged: (value) => setState(() => _machineId = value),
        );
      },
    );
  }
}
