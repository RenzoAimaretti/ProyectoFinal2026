import 'package:flutter/material.dart';

import '../../core/theme/theme_context.dart';
import '../../core/utils/decimal_parser.dart';
import '../../domain/errors.dart';
import '../../domain/models/catalogs.dart';
import '../../domain/models/daily_report.dart';
import '../../domain/models/task.dart';
import '../../domain/validation/daily_report_rules.dart';
import '../../presentation/components/buttons/primary_button.dart';
import '../../presentation/components/buttons/secondary_button.dart';
import '../../presentation/components/inputs/custom_text_field.dart';
import '../../presentation/components/inputs/date_field.dart';
import '../../presentation/components/inputs/input_items_editor.dart';
import '../../presentation/components/photos/photo_picker_grid.dart';
import '../../presentation/components/dialogs/unsaved_changes_guard.dart';
import '../../presentation/components/steppers/wizard_stepper.dart';
import '../common/date_text.dart';
import '../common/decimal_format.dart';
import '../common/user_message.dart';
import 'daily_report_form_view_model.dart';

/// Formulario de alta de parte diario (CUU05) como wizard de 3 pasos.
///
/// El parte nace de una [Task] (R007): la firma (`companyId`) y el operario
/// llegan por parámetro (selector global + sesión), y el lote/labor se heredan
/// de la tarea (solo lectura en el encabezado). Ya no hay dropdown de firma ni
/// cascada Cliente → Campo → Lote → Labor.
///
/// Pasos: (1) Jornada (fecha + hectáreas + horas), (2) Insumos, (3) Fotos +
/// resumen. La fecha bloquea valores futuros (C1).
///
/// Validates as the operator acts (H23): the load does not start on a lot
/// without a recipe (R009, checked when the wizard opens), and each step
/// applies the same [DailyReportRules] the use case applies on save (H45).
class DailyReportFormView extends StatefulWidget {
  const DailyReportFormView({
    super.key,
    required this.viewModel,
    required this.task,
    required this.companyId,
    required this.operatorId,
  });

  final DailyReportFormViewModel viewModel;

  /// Tarea sobre la que se carga el parte (hereda lote/labor).
  final Task task;

  /// Firma heredada del selector global (post-login).
  final String companyId;

  /// `userId` del operario de la sesión activa.
  final String operatorId;

  @override
  State<DailyReportFormView> createState() => _DailyReportFormViewState();
}

class _DailyReportFormViewState extends State<DailyReportFormView> {
  /// Body height the task summary, the step indicator and one field need with
  /// large text; a small screen has less once the keyboard opens (H84).
  static const double _minHeightForTaskHeader = 400;

  static const List<String> _stepLabels = [
    'Jornada',
    'Insumos',
    'Fotos y resumen',
  ];

  int _currentStep = 0;

  // ── Paso 1: jornada ────────────────────────────────────────────────────
  late final TextEditingController _dateController;
  late final String _initialDateText;
  String _dateText = '';
  String? _dateError;
  String _hectares = '';
  String _horas = '';

  // ── Paso 2 ──────────────────────────────────────────────────────────────
  List<InputItemValue> _items = const [];
  late Stream<List<({Input input, bool compatible})>> _inputChoices;

  // ── Encabezado (nombres resueltos de la tarea) ──────────────────────────
  String? _lotLabel;
  String? _laborLabel;

  @override
  void initState() {
    super.initState();
    // Fecha por defecto = hoy (C1: no se permiten fechas futuras).
    final today = formatDateText(DateTime.now());
    _dateController = TextEditingController(text: today);
    _dateText = today;
    _initialDateText = today;
    // R009 when the load starts, not only on Guardar (H23).
    widget.viewModel.checkRecipe(widget.task);
    _inputChoices = widget.viewModel.watchInputChoices(widget.task.laborTypeId);
    _loadTaskLabels();
  }

  @override
  void didUpdateWidget(covariant DailyReportFormView oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.task.laborTypeId != widget.task.laborTypeId ||
        oldWidget.viewModel != widget.viewModel) {
      _inputChoices = widget.viewModel.watchInputChoices(widget.task.laborTypeId);
    }
  }

  @override
  void dispose() {
    _dateController.dispose();
    super.dispose();
  }

  /// Resuelve los nombres de lote/labor de la tarea para el encabezado.
  Future<void> _loadTaskLabels() async {
    final lot = await widget.viewModel.lotName(widget.task.lotId);
    final labor = await widget.viewModel.laborName(widget.task.laborTypeId);
    if (mounted) {
      setState(() {
        _lotLabel = lot;
        _laborLabel = labor;
      });
    }
  }

  // ── Helpers ─────────────────────────────────────────────────────────────

  bool get _isLastStep => _currentStep == _stepLabels.length - 1;

  /// Whether leaving now would lose something the operator entered (H13).
  bool get _hasUnsavedData =>
      _dateText != _initialDateText ||
      _hectares.trim().isNotEmpty ||
      _horas.trim().isNotEmpty ||
      _items.isNotEmpty ||
      widget.viewModel.pickedPhotoPaths.isNotEmpty;

  /// Paso 1 completo: fecha válida y no futura.
  bool get _step1Complete => _validateDate(_dateText) == null;

  /// Quantities of the lines with an input chosen (empty lines are ignored).
  List<double> get _itemQuantities => [
        for (final item in _items)
          if (item.inputId.isNotEmpty) item.quantity,
      ];

  /// The step's own rule, checked when the operator taps Siguiente (H23):
  /// the day's hectares and hours on step 1, at least one input with a
  /// positive quantity on step 2. Returns the message to show, or null.
  String? _stepError() {
    switch (_currentStep) {
      case 0:
        return decimalCommaError([_hectares, _horas]) ??
            _ruleMessage(
          () => DailyReportRules.checkWork(
            hectares: parseDecimal(_hectares),
            hours: parseDecimal(_horas),
          ),
        );
      case 1:
        return decimalCommaError(
              [for (final item in _items) item.quantityText],
            ) ??
            _ruleMessage(() => DailyReportRules.checkItems(_itemQuantities));
      default:
        return null;
    }
  }

  void _next() {
    if (!_isLastStep) {
      final error = _stepError();
      if (error != null) {
        _showMessage(error);
        return;
      }
      setState(() => _currentStep++);
      return;
    }
    _save();
  }

  void _back() {
    if (_currentStep > 0) setState(() => _currentStep--);
  }

  void _showMessage(String message) {
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(message)));
  }

  /// Saves the report. The use case applies R009 and every
  /// [DailyReportRules] check again; its message is shown if one fails.
  Future<void> _save() async {
    final date = parseDateText(_dateText);
    if (date == null) {
      _showMessage(fechaInvalidaMensaje);
      return;
    }

    final taskId = widget.task.id;
    if (taskId == null) {
      _showMessage('La tarea no tiene identificador');
      return;
    }

    final items = [
      for (final item in _items)
        if (item.inputId.isNotEmpty)
          DailyReportItem(
            inputId: item.inputId,
            quantity: item.quantity,
            unit: item.unit,
          ),
    ];

    try {
      await widget.viewModel.create(
        operatorId: widget.operatorId,
        companyId: widget.companyId,
        taskId: taskId,
        date: date,
        // An empty or non-numeric field is rejected by the rule (> 0).
        hectares: parseDecimal(_hectares) ?? 0,
        hours: parseDecimal(_horas) ?? 0,
        items: items,
      );
      if (mounted) Navigator.pop(context);
    } catch (error, stackTrace) {
      // The form may have been closed while saving (H51).
      if (!mounted) return;
      _showMessage(userMessage(error, stackTrace));
    }
  }

  // ── Build ───────────────────────────────────────────────────────────────

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: widget.viewModel,
      builder: (context, _) {
        final recipeBlock = widget.viewModel.recipeBlockMessage;
        final canContinue = recipeBlock == null &&
            (_currentStep == 0 ? _step1Complete : true);

        return UnsavedChangesGuard(
          hasUnsavedChanges: _hasUnsavedData,
          isSaving: widget.viewModel.isSaving,
          child: Scaffold(
            appBar: AppBar(title: const Text('Parte Diario')),
            body: LayoutBuilder(
              builder: (context, constraints) => Column(
                children: [
                  // With the keyboard open on a small screen the summary steps
                  // aside, so the focused field stays visible (H84).
                  Visibility(
                    visible: constraints.maxHeight >= _minHeightForTaskHeader,
                    child: _buildTaskHeader(),
                  ),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(20, 16, 20, 0),
                    child: WizardStepper(
                      currentStep: _currentStep,
                      steps: _stepLabels,
                    ),
                  ),
                  const SizedBox(height: 16),
                  Expanded(
                    child: recipeBlock != null
                        ? _buildRecipeBlock(recipeBlock)
                        : IndexedStack(
                            index: _currentStep,
                            children: [
                              _buildStep1(),
                              _buildStep2(),
                              _buildStep3(),
                            ],
                          ),
                  ),
                ],
              ),
            ),
            bottomNavigationBar: SafeArea(
              minimum: const EdgeInsets.fromLTRB(20, 8, 20, 16),
              child: Row(
                children: [
                  if (_currentStep > 0) ...[
                    Expanded(
                      child: SecondaryButton(
                        label: 'Atrás',
                        icon: Icons.arrow_back,
                        isFullWidth: true,
                        // Changing step mid-save is blocked too (H51).
                        onPressed:
                            widget.viewModel.isSaving ? null : _back,
                      ),
                    ),
                    const SizedBox(width: 12),
                  ],
                  Expanded(
                    child: PrimaryButton(
                      label: _isLastStep ? 'Guardar' : 'Siguiente',
                      icon: _isLastStep ? Icons.check : Icons.arrow_forward,
                      isFullWidth: true,
                      isLoading: widget.viewModel.isSaving,
                      onPressed: canContinue ? _next : null,
                    ),
                  ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }

  /// Encabezado resumen de la tarea (lote + labor heredados, solo lectura).
  Widget _buildTaskHeader() {
    return Container(
      width: double.infinity,
      margin: const EdgeInsets.fromLTRB(20, 8, 20, 0),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: context.palette.surfaceContainer,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: context.colorScheme.outlineVariant),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'Tarea',
            style: context.textStyles.label.copyWith(
              fontWeight: FontWeight.w600,
              color: context.colorScheme.onSurfaceVariant,
            ),
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(
                child: _HeaderField(label: 'Lote', value: _lotLabel ?? '…'),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: _HeaderField(label: 'Labor', value: _laborLabel ?? '…'),
              ),
            ],
          ),
        ],
      ),
    );
  }

  /// R009: the lot has no agronomic recipe, so the load does not start (H23).
  Widget _buildRecipeBlock(String message) {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(20),
      child: Container(
        width: double.infinity,
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: context.palette.error.container,
          borderRadius: BorderRadius.circular(16),
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(Icons.block, color: context.palette.error.color),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    message,
                    style: context.textStyles.emphasis.copyWith(
                      fontWeight: FontWeight.w600,
                      color: context.palette.error.color,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    'Sin receta agronómica no se puede cargar el parte de esta tarea.',
                    style: context.textStyles.label.copyWith(
                      color: context.colorScheme.onSurfaceVariant,
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  // ── Paso 1: jornada ─────────────────────────────────────────────────────

  Widget _sectionTitle(String title, String subtitle) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          title,
          style: context.textStyles.title.copyWith(
            fontWeight: FontWeight.w700,
            color: context.colorScheme.onSurface,
          ),
        ),
        const SizedBox(height: 4),
        Text(
          subtitle,
          style: context.textStyles.label.copyWith(
            color: context.colorScheme.onSurfaceVariant,
          ),
        ),
      ],
    );
  }

  Widget _buildStep1() {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _sectionTitle(
            'Jornada',
            'Completá la fecha, las hectáreas y las horas trabajadas.',
          ),
          const SizedBox(height: 20),
          DateField(
            label: 'Fecha',
            controller: _dateController,
            errorText: _dateError,
            onChanged: (v) {
              setState(() {
                _dateText = v;
                _dateError = _validateDate(v);
              });
            },
          ),
          const SizedBox(height: 16),
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: CustomTextField(
                  label: 'Hectáreas',
                  hint: '0,0',
                  keyboardType: const TextInputType.numberWithOptions(
                    decimal: true,
                  ),
                  prefixIcon: Icons.landscape,
                  onChanged: (v) => setState(() => _hectares = v),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: CustomTextField(
                  label: 'Horas',
                  hint: '0',
                  keyboardType: const TextInputType.numberWithOptions(
                    decimal: true,
                  ),
                  prefixIcon: Icons.timer_outlined,
                  onChanged: (v) => setState(() => _horas = v),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  // ── Paso 2: insumos ─────────────────────────────────────────────────────

  Widget _buildStep2() {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _sectionTitle(
            'Insumos consumidos',
            'Agregá los insumos y cantidades aplicadas en la jornada.',
          ),
          const SizedBox(height: 16),
          _inputsEditor(),
        ],
      ),
    );
  }

  Widget _inputsEditor() {
    return StreamBuilder<List<({Input input, bool compatible})>>(
      stream: _inputChoices,
      builder: (context, snapshot) {
        final inputs = snapshot.data ?? const <({Input input, bool compatible})>[];
        final options = inputs
            .map(
              (choice) => InputOption(
                id: choice.input.id,
                label: choice.input.name,
                unit: choice.input.unit,
                compatible: choice.compatible,
              ),
            )
            .toList();
        return InputItemsEditor(
          inputs: options,
          onItemsChanged: (items) => setState(() => _items = items),
        );
      },
    );
  }

  // ── Paso 3: fotos + resumen ─────────────────────────────────────────────

  Widget _buildStep3() {
    final itemCount = _itemQuantities.length;

    return SingleChildScrollView(
      padding: const EdgeInsets.all(20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          PhotoPickerGrid(
            photoPickerService: widget.viewModel.photoPickerService,
            initialPaths: widget.viewModel.pickedPhotoPaths,
            onPathsChanged: widget.viewModel.setPickedPhotos,
          ),
          const SizedBox(height: 24),
          Text(
            'Resumen',
            style: context.textStyles.title.copyWith(
              fontWeight: FontWeight.w700,
              color: context.colorScheme.onSurface,
            ),
          ),
          const SizedBox(height: 12),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: context.colorScheme.surfaceContainerLowest,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: context.colorScheme.outlineVariant),
            ),
            child: Column(
              children: [
                _SummaryRow(label: 'Lote', value: _lotLabel ?? '—'),
                const Divider(height: 20),
                _SummaryRow(label: 'Labor', value: _laborLabel ?? '—'),
                const Divider(height: 20),
                _SummaryRow(label: 'Fecha', value: _dateText),
                const Divider(height: 20),
                _SummaryRow(
                  label: 'Hectáreas',
                  value: _hectares.isEmpty ? '—' : '${_number(_hectares)} ha',
                ),
                const Divider(height: 20),
                _SummaryRow(
                  label: 'Horas',
                  value: _horas.isEmpty ? '—' : '${_number(_horas)} hs',
                ),
                const Divider(height: 20),
                _SummaryRow(
                  label: 'Ítems de consumo',
                  value: '$itemCount',
                ),
                const Divider(height: 20),
                _SummaryRow(
                  label: 'Fotos',
                  value: '${widget.viewModel.pickedPhotoPaths.length}',
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// Runs a domain [check] and returns its message, or null when it passes.
String? _ruleMessage(void Function() check) {
  try {
    check();
    return null;
  } on DomainException catch (error) {
    return error.message;
  }
}

/// Valida el texto de fecha: formato válido + no futura (C1, H45: después del
/// fin de hoy, la misma regla que aplica el use case).
String? _validateDate(String text) {
  final date = isValidDate(text) ? parseDateText(text) : null;
  if (date == null) return fechaInvalidaMensaje;
  return _ruleMessage(
    () => DailyReportRules.checkDate(date, now: DateTime.now()),
  );
}

/// A typed number shown the es-AR way ("12.5" or "12,5" → "12,5", H16); text
/// that is not a number is shown as typed.
String _number(String text) {
  final value = parseDecimal(text);
  return value == null ? text.trim() : formatDecimal(value);
}

/// Campo label/valor del encabezado de tarea (solo lectura).
class _HeaderField extends StatelessWidget {
  const _HeaderField({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          label,
          style: context.textStyles.caption.copyWith(
            color: context.colorScheme.onSurfaceVariant,
          ),
        ),
        const SizedBox(height: 2),
        Text(
          value,
          style: context.textStyles.body.copyWith(
            fontWeight: FontWeight.w600,
            color: context.colorScheme.onSurface,
          ),
        ),
      ],
    );
  }
}

/// Fila label/valor de la tarjeta resumen.
class _SummaryRow extends StatelessWidget {
  const _SummaryRow({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Text(
          label,
          style: context.textStyles.label.copyWith(
            color: context.colorScheme.onSurfaceVariant,
          ),
        ),
        Text(
          value,
          style: context.textStyles.body.copyWith(
            fontWeight: FontWeight.w600,
            color: context.colorScheme.onSurface,
          ),
        ),
      ],
    );
  }
}
