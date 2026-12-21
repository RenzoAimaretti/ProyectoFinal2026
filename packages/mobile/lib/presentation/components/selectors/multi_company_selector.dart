import 'package:flutter/material.dart';
import '../../../core/theme/theme_context.dart';

/// Razón social disponible en el selector de firmas.
class CompanyOption {
  const CompanyOption({
    required this.id,
    required this.name,
    required this.initials,
    this.colorIndex = 0,
  });

  final String id;
  final String name;

  /// Iniciales que se muestran en el avatar (máx 2 chars).
  final String initials;

  /// Which of the theme's firm colors paints the avatar and the selected
  /// border (`AppPalette.companyColors`, cycled by index).
  final int colorIndex;

  /// Razones sociales predefinidas del grupo Eliggi.
  static const List<CompanyOption> predefined = [
    CompanyOption(
      id: 'eliggi',
      name: 'Eliggi',
      initials: 'EL',
    ),
    CompanyOption(
      id: 'eliggi_tufoni',
      name: 'Eliggi Tufoni',
      initials: 'ET',
      colorIndex: 1,
    ),
    CompanyOption(
      id: 'eliggi_nestor',
      name: 'Eliggi Néstor',
      initials: 'EN',
      colorIndex: 2,
    ),
  ];
}

/// Selector visual para alternar entre razones sociales.
///
/// Muestra chips horizontales con avatar de iniciales, nombre
/// y borde de selección. Diseñado para el selector de firma
/// del módulo de partes diarios y documentos.
class MultiCompanySelector extends StatelessWidget {
  const MultiCompanySelector({
    super.key,
    required this.companies,
    this.selectedId,
    this.onSelected,
    this.enabled = true,
    this.prompt,
  });

  /// Lista de razones sociales disponibles.
  final List<CompanyOption> companies;

  /// ID de la razón social actualmente seleccionada.
  final String? selectedId;

  /// Callback al seleccionar una razón social.
  final ValueChanged<CompanyOption>? onSelected;

  /// Si es false, el selector aparece deshabilitado.
  final bool enabled;

  /// Short call to action shown next to the label (for example while no firm
  /// is chosen). It is one line, so showing or hiding it never moves the
  /// chips (H12).
  final String? prompt;

  /// Constructor rápido con las razones sociales predefinidas.
  factory MultiCompanySelector.predefined({
    String? selectedId,
    ValueChanged<CompanyOption>? onSelected,
    bool enabled = true,
  }) {
    return MultiCompanySelector(
      companies: CompanyOption.predefined,
      selectedId: selectedId,
      onSelected: onSelected,
      enabled: enabled,
    );
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        // ── Label ───────────────────────────────────────────────────────
        Row(
          children: [
            Text(
              'Razón social / Firma',
              style: context.textStyles.label.copyWith(
                fontWeight: FontWeight.w500,
                color: context.colorScheme.onSurfaceVariant,
              ),
            ),
            if (prompt != null) ...[
              const SizedBox(width: 8),
              Flexible(
                child: Text(
                  prompt!,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: context.textStyles.label.copyWith(
                    fontWeight: FontWeight.w600,
                    color: context.palette.warning.color,
                  ),
                ),
              ),
            ],
          ],
        ),
        const SizedBox(height: 10),

        // ── Chips de selección ──────────────────────────────────────────
        Wrap(
          spacing: 10,
          runSpacing: 8,
          children: companies.map((company) {
            final isSelected = selectedId == company.id;
            return _CompanyChip(
              company: company,
              isSelected: isSelected,
              onTap: enabled
                  ? () => onSelected?.call(company)
                  : null,
            );
          }).toList(),
        ),
      ],
    );
  }
}

class _CompanyChip extends StatelessWidget {
  const _CompanyChip({
    required this.company,
    required this.isSelected,
    this.onTap,
  });

  final CompanyOption company;
  final bool isSelected;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final color = context.palette.companyColor(company.colorIndex);
    return GestureDetector(
      onTap: onTap,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 200),
        curve: Curves.easeInOut,
        // The selected border is 1 px thicker: the padding gives that pixel
        // back so the chip content does not move when selected (H12).
        padding: EdgeInsets.symmetric(
          horizontal: isSelected ? 14 : 15,
          vertical: isSelected ? 10 : 11,
        ),
        decoration: BoxDecoration(
          color: isSelected
              ? color.withValues(alpha: 0.1)
              : context.palette.surfaceContainer,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(
            color: isSelected ? color : context.colorScheme.outlineVariant,
            width: isSelected ? 2 : 1,
          ),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            // Avatar con iniciales
            Container(
              width: 32,
              height: 32,
              decoration: BoxDecoration(
                color: color,
                borderRadius: BorderRadius.circular(8),
              ),
              alignment: Alignment.center,
              child: Text(
                company.initials,
                style: context.textStyles.caption.copyWith(
                  fontWeight: FontWeight.w700,
                  color: context.colorScheme.onPrimary,
                ),
              ),
            ),
            const SizedBox(width: 8),

            // Nombre
            Text(
              company.name,
              style: context.textStyles.label.copyWith(
                fontWeight: isSelected ? FontWeight.w600 : FontWeight.w500,
                color: isSelected
                    ? color
                    : context.colorScheme.onSurfaceVariant,
              ),
            ),

            // Check de selección
            if (isSelected) ...[
              const SizedBox(width: 6),
              Icon(
                Icons.check_circle,
                size: 16,
                color: color,
              ),
            ],
          ],
        ),
      ),
    );
  }
}
