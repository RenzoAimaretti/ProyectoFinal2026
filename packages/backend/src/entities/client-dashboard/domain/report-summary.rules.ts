import type {
  ClientDashboardOutput,
  ClientDashboardReportSummaryOutput,
} from './client-dashboard.types';

const MAX_LIST_ITEMS = 4;

function stripMarkdownMarkers(value: string): string {
  return value.replace(/\*\*|\*/g, '').replace(/`/g, '').trim();
}

function sanitizeStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .filter((item): item is string => typeof item === 'string')
    .map((item) => stripMarkdownMarkers(item))
    .filter((item) => item.length > 0)
    .slice(0, MAX_LIST_ITEMS);
}

function roundTo1(value: number): number {
  return Math.round(value * 10) / 10;
}

function formatKgAsTonsOrKg(kg: number): string {
  if (kg >= 1000) {
    return `${roundTo1(kg / 1000)} tn`;
  }
  return `${roundTo1(kg)} kg`;
}

function daysBetweenCalendarDates(targetIso: string, base: Date): number | null {
  const target = new Date(targetIso);
  if (Number.isNaN(target.getTime())) {
    return null;
  }

  const baseMid = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  const targetMid = new Date(
    target.getFullYear(),
    target.getMonth(),
    target.getDate(),
  );
  return Math.round(
    (targetMid.getTime() - baseMid.getTime()) / (24 * 60 * 60 * 1000),
  );
}

/**
 * Builds a compact, PII-free prompt containing only aggregated agronomic
 * metrics focused on the producer's field decisions and campaign results.
 */
export function buildReportSummaryPrompt(
  dashboard: ClientDashboardOutput,
  options?: { periodLabel?: string; selectedMetrics?: string[] },
): string {
  const { summary, cropBreakdown, laborProgress, stockBalance, lots, recentActivities } =
    dashboard;

  const missingStockToReplenish = stockBalance
    .filter((item) => item.status === 'FALTANTE')
    .map(
      (item) =>
        `${item.inputName}: faltan ${Math.abs(item.netVsPlanned)} ${item.unit} (disponible ${item.availableQuantity}, necesario en recetas ${item.plannedQuantity})`,
    );

  const upcomingOrOverdueReapplications = lots
    .filter((lot) => lot.activeRecipe?.reapplicationDate)
    .map((lot) => ({
      lotName: lot.name,
      farmName: lot.farmName,
      crop: lot.activeRecipe!.crop ?? lot.crop,
      pest: lot.activeRecipe!.pest,
      reapplicationDate: lot.activeRecipe!.reapplicationDate!.slice(0, 10),
    }));

  const topHarvestedLots = [...lots]
    .filter((lot) => lot.harvestedKg > 0)
    .sort(
      (a, b) =>
        (b.yieldKgPerHa ?? 0) - (a.yieldKgPerHa ?? 0) ||
        b.harvestedKg - a.harvestedKg,
    )
    .slice(0, 5)
    .map((lot) => ({
      lotName: lot.name,
      farmName: lot.farmName,
      crop: lot.crop,
      harvestedHectares: lot.harvestedHectares,
      harvestedKg: lot.harvestedKg,
      yieldKgPerHa: lot.yieldKgPerHa,
    }));

  const totalHours = roundTo1(
    recentActivities.reduce((acc, act) => acc + act.hours, 0),
  );
  const totalWorkedHa = roundTo1(
    recentActivities.reduce((acc, act) => acc + act.hectares, 0),
  );

  const selectedMetrics = options?.selectedMetrics ?? [];
  const pendingHarvestHectares = roundTo1(
    Math.max(0, summary.sownHectares - summary.harvestedHectares),
  );

  const snapshot: Record<string, unknown> = {
    periodLabel: options?.periodLabel?.trim() || 'Histórico disponible',
    selectedMetrics,
    farmsCount: dashboard.farms.length,
    totalLots: summary.totalLots,
    totalSurfaceHa: summary.totalSurfaceHa,
    sownHectares: summary.sownHectares,
    appliedHectares: summary.appliedHectares,
    harvestedHectares: summary.harvestedHectares,
    pendingHarvestHectares,
    totalHarvestedKg: summary.totalHarvestedKg,
    avgYieldKgPerHa: summary.avgYieldKgPerHa,
    totalHours,
    avgPaceHaPerHour: totalHours > 0 ? roundTo1(totalWorkedHa / totalHours) : null,
    lotStates: dashboard.lotStateCounts,
    cropBreakdown: cropBreakdown.map((c) => ({
      crop: c.crop,
      lotsCount: c.lotsCount,
      totalAreaHa: c.totalAreaHa,
      sownHectares: c.sownHectares,
      harvestedHectares: c.harvestedHectares,
      harvestedKg: c.harvestedKg,
      avgYieldKgPerHa: c.avgYieldKgPerHa,
    })),
    topHarvestedLots,
    laborProgress: laborProgress.map((l) => ({
      label: l.label,
      coveragePct: l.coveragePct,
      coveredHectares: l.coveredHectares,
    })),
    missingStockToReplenish,
    upcomingOrOverdueReapplications,
  };

  if (
    selectedMetrics.includes('receptions-summary') &&
    dashboard.receptions.pendingCount > 0
  ) {
    snapshot.pendingReceptionsCount = dashboard.receptions.pendingCount;
  }

  return [
    'Sos un ingeniero agrónomo de confianza redactando el resumen ejecutivo para el productor dueño del campo.',
    'Hablale directo sobre lo que le importa para sus decisiones productivas y económicas: rendimiento de cultivos y lotes, avance real de siembra, protección y cosecha, y qué insumos o lotes requieren acción suya.',
    'Reglas estrictas:',
    '- Basate EXCLUSIVAMENTE en los números del siguiente JSON. No inventes cifras, precios, lotes ni cultivos.',
    '- Priorizá analizar las métricas incluidas en "selectedMetrics" cuando no esté vacío.',
    '- Evitá jerga administrativa interna (no hables de "balance de remitos", "recepciones validadas" ni "partes diarios aprobados"); enfocáte en resultados de campo, producción, reposición de stock faltante y alertas agronómicas.',
    '- Expresá los rindes en qq/ha (1 qq = 100 kg, por ejemplo 4300 kg/ha = 43 qq/ha) y los volúmenes grandes en toneladas (tn) para que sea fácil de leer para el productor.',
    '- No uses Markdown ni asteriscos (*) dentro de los textos.',
    '- Respondé ÚNICAMENTE un objeto JSON válido con estas claves exactas:',
    '  "summaryParagraph": un párrafo breve (3 a 4 oraciones, entre 55 y 85 palabras) con lo más importante de su campaña o período.',
    '  "keyHighlights": arreglo de 2 o 3 logros o datos de mayor valor productivo (mejor lote o cultivo, volumen cosechado, avance de campaña).',
    '  "attentionItems": arreglo de 1 a 4 puntos concretos y accionables para el productor (insumos a reponer por faltante para recetas, lotes con re-aplicación vencida o próxima, hectáreas sembradas por cosechar o lotes libres).',
    '',
    'Datos del establecimiento:',
    JSON.stringify(snapshot),
  ].join('\n');
}

/**
 * Safely parses Gemini JSON output into `ClientDashboardReportSummaryOutput`.
 * Returns `null` if the response is malformed or incomplete so the use case
 * can cleanly fall back to deterministic rules.
 */
export function parseAiReportSummary(
  rawText: string,
  model: string,
): ClientDashboardReportSummaryOutput | null {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return null;
  }

  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  let parsed: unknown;
  try {
    parsed = JSON.parse(unfenced);
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return null;
  }

  const record = parsed as Record<string, unknown>;
  if (typeof record.summaryParagraph !== 'string') {
    return null;
  }

  const summaryParagraph = stripMarkdownMarkers(record.summaryParagraph);
  if (summaryParagraph.length === 0) {
    return null;
  }

  const keyHighlights = sanitizeStringArray(record.keyHighlights);
  const attentionItems = sanitizeStringArray(record.attentionItems);

  return {
    source: 'ai',
    model,
    summaryParagraph,
    keyHighlights,
    attentionItems,
  };
}

/**
 * Deterministic producer-focused summary used when Gemini is not configured,
 * fails, or times out. Never invents data beyond what is already in `dashboard`.
 */
export function buildFallbackReportSummary(
  dashboard: ClientDashboardOutput,
  options?: { periodLabel?: string; selectedMetrics?: string[]; now?: Date },
): ClientDashboardReportSummaryOutput {
  const { summary, cropBreakdown, laborProgress, stockBalance, lots, lotStateCounts, receptions } =
    dashboard;
  const now = options?.now ?? new Date();
  const periodText = options?.periodLabel?.trim() || 'el período analizado';

  const sentences: string[] = [];

  if (summary.approvedReportsCount === 0) {
    sentences.push(
      `Durante ${periodText} no se registraron labores de campo cerradas sobre tus ${roundTo1(summary.totalSurfaceHa)} ha distribuidas en ${summary.totalLots} ${summary.totalLots === 1 ? 'lote' : 'lotes'}.`,
    );
  } else {
    sentences.push(
      `Durante ${periodText} trabajaste sobre un establecimiento de ${roundTo1(summary.totalSurfaceHa)} ha (${summary.totalLots} lotes), sumando ${roundTo1(summary.sownHectares)} ha sembradas y ${roundTo1(summary.appliedHectares)} ha tratadas en protección o fertilización.`,
    );

    if (summary.totalHarvestedKg > 0) {
      const yieldText =
        summary.avgYieldKgPerHa !== null
          ? ` a un rinde promedio de ${roundTo1(summary.avgYieldKgPerHa / 100)} qq/ha`
          : '';
      sentences.push(
        `La producción cosechada del período alcanzó ${formatKgAsTonsOrKg(summary.totalHarvestedKg)} sobre ${roundTo1(summary.harvestedHectares)} ha${yieldText}.`,
      );
    } else if (summary.sownHectares > 0) {
      sentences.push(
        `Aún no hay cosechas registradas en este recorte, con ${roundTo1(summary.sownHectares)} ha implantadas en evolución de cultivo.`,
      );
    }
  }

  const missingStock = stockBalance.filter((item) => item.status === 'FALTANTE');
  const overdueOrSoonRecipes = lots.filter((lot) => {
    const days = lot.activeRecipe?.reapplicationDate
      ? daysBetweenCalendarDates(lot.activeRecipe.reapplicationDate, now)
      : null;
    return days !== null && days <= 7;
  });

  if (missingStock.length > 0 || overdueOrSoonRecipes.length > 0) {
    sentences.push(
      'Conviene priorizar la reposición de insumos faltantes y revisar las ventanas de re-aplicación en los lotes con receta activa.',
    );
  } else {
    sentences.push(
      'Tu stock actual cubre sin faltantes las aplicaciones planificadas para los próximos días.',
    );
  }

  const keyHighlights: string[] = [];
  if (cropBreakdown.length > 0) {
    const topCrop = cropBreakdown[0];
    keyHighlights.push(
      `Cultivo de mayor superficie: ${topCrop.crop} con ${roundTo1(topCrop.totalAreaHa)} ha (${topCrop.lotsCount} ${topCrop.lotsCount === 1 ? 'lote' : 'lotes'}).`,
    );
  }

  const bestHarvestedCrop = [...cropBreakdown]
    .filter((c) => c.harvestedKg > 0 && c.avgYieldKgPerHa !== null)
    .sort((a, b) => (b.avgYieldKgPerHa ?? 0) - (a.avgYieldKgPerHa ?? 0))[0];
  if (bestHarvestedCrop && bestHarvestedCrop.avgYieldKgPerHa !== null) {
    keyHighlights.push(
      `Mejor desempeño productivo: ${bestHarvestedCrop.crop} con ${roundTo1(bestHarvestedCrop.avgYieldKgPerHa / 100)} qq/ha (${formatKgAsTonsOrKg(bestHarvestedCrop.harvestedKg)}).`,
    );
  }

  const bestLot = [...lots]
    .filter((l) => l.harvestedKg > 0 && l.yieldKgPerHa !== null)
    .sort((a, b) => (b.yieldKgPerHa ?? 0) - (a.yieldKgPerHa ?? 0))[0];
  if (bestLot && bestLot.yieldKgPerHa !== null && keyHighlights.length < 3) {
    keyHighlights.push(
      `Lote destacado: ${bestLot.name} (${bestLot.crop ?? 'Cultivo'}) rindió ${roundTo1(bestLot.yieldKgPerHa / 100)} qq/ha.`,
    );
  } else {
    const harvestProgress = laborProgress.find((l) => l.kind === 'COSECHA');
    const sowingProgress = laborProgress.find((l) => l.kind === 'SIEMBRA');
    if (harvestProgress && harvestProgress.coveragePct > 0) {
      keyHighlights.push(
        `Avance de cosecha: ${harvestProgress.coveragePct}% de la superficie del establecimiento (${roundTo1(harvestProgress.coveredHectares)} ha).`,
      );
    } else if (sowingProgress && sowingProgress.coveragePct > 0) {
      keyHighlights.push(
        `Avance de siembra: ${sowingProgress.coveragePct}% de la superficie cubierta (${roundTo1(sowingProgress.coveredHectares)} ha).`,
      );
    }
  }

  const attentionItems: string[] = [];
  if (missingStock.length > 0) {
    const detail = missingStock
      .slice(0, 2)
      .map(
        (m) =>
          `${m.inputName} (reponer al menos ${roundTo1(Math.abs(m.netVsPlanned))} ${m.unit})`,
      )
      .join(', ');
    attentionItems.push(
      `Stock a reponer para cubrir recetas activas en ${missingStock.length} ${missingStock.length === 1 ? 'producto' : 'productos'}: ${detail}.`,
    );
  }

  if (overdueOrSoonRecipes.length > 0) {
    const lotNames = overdueOrSoonRecipes
      .slice(0, 2)
      .map((l) => (l.crop ? `${l.name} (${l.crop})` : l.name))
      .join(', ');
    attentionItems.push(
      `Ventana de re-aplicación vencida o próxima en ${lotNames}: coordinar control sanitario.`,
    );
  }

  const pendingHarvestHa = roundTo1(
    Math.max(0, summary.sownHectares - summary.harvestedHectares),
  );
  if (pendingHarvestHa > 0) {
    attentionItems.push(
      `Quedan ${pendingHarvestHa} ha sembradas por cosechar dentro del período consultado.`,
    );
  }

  if ((lotStateCounts.libre ?? 0) > 0) {
    attentionItems.push(
      `Tenés ${lotStateCounts.libre} ${lotStateCounts.libre === 1 ? 'lote libre' : 'lotes libres'} sin labores registradas para planificar la próxima siembra.`,
    );
  }

  if (
    options?.selectedMetrics?.includes('receptions-summary') &&
    receptions.pendingCount > 0 &&
    attentionItems.length < MAX_LIST_ITEMS
  ) {
    attentionItems.push(
      `Ingresos de mercadería pendientes de confirmar: ${receptions.pendingCount}.`,
    );
  }

  if (attentionItems.length === 0) {
    attentionItems.push(
      'Sin faltantes de insumos ni alertas fitosanitarias urgentes sobre tus lotes actuales.',
    );
  }

  return {
    source: 'fallback',
    model: null,
    summaryParagraph: sentences.join(' '),
    keyHighlights: keyHighlights.slice(0, MAX_LIST_ITEMS),
    attentionItems: attentionItems.slice(0, MAX_LIST_ITEMS),
  };
}
