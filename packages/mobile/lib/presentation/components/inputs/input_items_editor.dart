import 'package:flutter/material.dart';
import '../../../core/theme/theme_context.dart';
import '../../../core/utils/decimal_parser.dart';
import '../buttons/secondary_button.dart';
import 'custom_dropdown.dart';
import 'custom_text_field.dart';

/// Opción de insumo (catálogo) para el editor de ítems.
class InputOption {
  const InputOption({required this.id, required this.label, required this.unit,
    this.compatible = true});

  final String id;
  final String label;

  /// Unidad por defecto del insumo (L | KG | UNIT).
  final String unit;
  final bool compatible;
}

/// Valor estructurado de una línea de consumo, listo para mapear a
/// `DailyReportItem`/`ReceptionItem` en el ViewModel (CUU05/06).
class InputItemValue {
  const InputItemValue({
    required this.inputId,
    required this.unit,
    required this.quantity,
    this.quantityText = '',
  });

  /// Id del insumo seleccionado (`''` si la línea está vacía).
  final String inputId;
  final String unit;

  /// Cantidad ya parseada (`0` si está vacía o no es numérica).
  final double quantity;

  /// Quantity as typed, so a form can say why it is not a number (H78).
  final String quantityText;
}

// ── Datos dummy (reemplazables por catálogos reales de drift) ──────────
const List<InputOption> _inputsDummy = [
  InputOption(id: 'inp-1', label: 'Glifosato', unit: 'L'),
  InputOption(id: 'inp-2', label: 'Urea', unit: 'KG'),
  InputOption(id: 'inp-3', label: 'Semilla', unit: 'UNIT'),
];

const List<String> _unitsDummy = ['L', 'KG', 'UNIT'];

/// Línea de consumo (insumo + cantidad + unidad) mantenida por el editor.
class _InputLine {
  String? inputId;
  String? unit;
  String quantity = '';
}

/// Editor de ítems de consumo del Design System Agropecuario.
///
/// Lista dinámica de líneas insumo + cantidad + unidad con botón
/// "Agregar insumo" y borrado por línea. Reusa [CustomDropdown] y
/// [CustomTextField]. La unidad se autocompleta al elegir el insumo.
class InputItemsEditor extends StatefulWidget {
  const InputItemsEditor({
    super.key,
    this.inputs = _inputsDummy,
    this.onChanged,
    this.onQuantitiesChanged,
    this.onItemsChanged,
  });

  /// Opciones de insumo disponibles.
  final List<InputOption> inputs;

  /// Se dispara con la cantidad de líneas cada vez que cambia.
  final ValueChanged<int>? onChanged;

  /// Se dispara con la lista de cantidades (una por línea) cada vez que se
  /// agrega, quita o edita una línea. Permite validar `cantidad > 0` en los
  /// formularios (CUU05/06).
  final ValueChanged<List<String>>? onQuantitiesChanged;

  /// Se dispara con el estado estructurado de cada línea (insumo + unidad +
  /// cantidad) para que los formularios reales armen `DailyReportItem` /
  /// `ReceptionItem` sin re-implementar el editor.
  final ValueChanged<List<InputItemValue>>? onItemsChanged;

  @override
  State<InputItemsEditor> createState() => _InputItemsEditorState();
}

class _InputItemsEditorState extends State<InputItemsEditor> {
  final List<_InputLine> _lines = [];

  InputOption? _findInput(String? id) {
    for (final input in widget.inputs) {
      if (input.id == id) return input;
    }
    return null;
  }

  List<DropdownMenuItem<String>> _inputItems() {
    return widget.inputs
        .map(
          (o) => DropdownMenuItem<String>(
            value: o.id,
            child: Text(
              o.compatible ? o.label : '${o.label} · Fuera de labor',
              style: TextStyle(
                color: o.compatible ? null : context.palette.warning.color,
              ),
              overflow: TextOverflow.ellipsis,
            ),
          ),
        )
        .toList();
  }

  List<DropdownMenuItem<String>> _unitItems() {
    return _unitsDummy
        .map((u) => DropdownMenuItem<String>(value: u, child: Text(u)))
        .toList();
  }

  void _notifyChanged() {
    widget.onChanged?.call(_lines.length);
    widget.onQuantitiesChanged?.call(
      _lines.map((l) => l.quantity).toList(),
    );
    widget.onItemsChanged?.call(
      _lines
          .map(
            (l) => InputItemValue(
              inputId: l.inputId ?? '',
              unit: l.unit ?? '',
              quantity: parseDecimal(l.quantity) ?? 0,
              quantityText: l.quantity,
            ),
          )
          .toList(),
    );
  }

  void _addLine() {
    setState(() => _lines.add(_InputLine()));
    _notifyChanged();
  }

  void _removeLine(int index) {
    setState(() => _lines.removeAt(index));
    _notifyChanged();
  }

  Widget _buildLine(_InputLine line, int index) {
    return Container(
      key: ValueKey(line),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: context.colorScheme.surfaceContainerLowest,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: context.colorScheme.outlineVariant),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: CustomDropdown<String>(
                  label: 'Insumo',
                  hint: 'Seleccionar insumo...',
                  items: _inputItems(),
                  value: line.inputId,
                  prefixIcon: Icons.inventory_2_outlined,
                  onChanged: (value) {
                    setState(() {
                      line.inputId = value;
                      final input = _findInput(value);
                      if (input != null) line.unit = input.unit;
                    });
                    _notifyChanged();
                  },
                ),
              ),
              const SizedBox(width: 4),
              IconButton(
                onPressed: () => _removeLine(index),
                tooltip: 'Quitar insumo',
                icon: Icon(
                  Icons.delete_outline,
                  color: context.colorScheme.error,
                ),
              ),
            ],
          ),
          if (line.inputId != null &&
              _findInput(line.inputId)?.compatible == false) ...[
            const SizedBox(height: 8),
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(8),
              decoration: BoxDecoration(
                color: context.palette.warning.container,
                borderRadius: BorderRadius.circular(8),
              ),
              child: Text(
                'Este insumo está fuera de las categorías de la labor. Podés continuar.',
                style: context.textStyles.caption.copyWith(
                  color: context.palette.warning.color,
                ),
              ),
            ),
          ],
          const SizedBox(height: 12),
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: CustomTextField(
                  label: 'Cantidad',
                  hint: '0',
                  keyboardType:
                      const TextInputType.numberWithOptions(decimal: true),
                  prefixIcon: Icons.scale_outlined,
                  onChanged: (v) {
                    line.quantity = v;
                    _notifyChanged();
                  },
                ),
              ),
              const SizedBox(width: 12),
              SizedBox(
                width: 110,
                child: CustomDropdown<String>(
                  label: 'Unidad',
                  items: _unitItems(),
                  value: line.unit,
                  onChanged: (value) {
                    setState(() => line.unit = value);
                    _notifyChanged();
                  },
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final lineWidgets = <Widget>[];
    for (var i = 0; i < _lines.length; i++) {
      lineWidgets.add(_buildLine(_lines[i], i));
      lineWidgets.add(const SizedBox(height: 12));
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        if (_lines.isEmpty)
          Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: Text(
              'Sin insumos cargados',
              style: context.textStyles.label.copyWith(
                color: context.colorScheme.onSurfaceVariant,
              ),
            ),
          ),
        ...lineWidgets,
        SecondaryButton(
          label: 'Agregar insumo',
          icon: Icons.add,
          onPressed: _addLine,
          isFullWidth: true,
        ),
      ],
    );
  }
}
