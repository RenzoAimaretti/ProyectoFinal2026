import type { ClientUserScope } from '../../../client/application/client.ports';
import type {
  ClientDashboardReportSummaryInput,
  ClientDashboardReportSummaryOutput,
} from '../../domain/client-dashboard.types';
import {
  buildFallbackReportSummary,
  buildReportSummaryPrompt,
  parseAiReportSummary,
} from '../../domain/report-summary.rules';
import type {
  ClientDashboardClockPort,
  ClientReportSummaryGeneratorPort,
} from '../client-dashboard.ports';
import type { GetClientDashboardUseCase } from './get-client-dashboard.use-case';

/**
 * Generates an executive campaign summary for the client's PDF report using an
 * outbound LLM port when available, gracefully degrading to deterministic rules
 * so PDF generation never fails when AI is unconfigured or unavailable.
 */
export class GenerateClientReportSummaryUseCase {
  constructor(
    private readonly getClientDashboard: GetClientDashboardUseCase,
    private readonly summaryGenerator: ClientReportSummaryGeneratorPort,
    private readonly clock: ClientDashboardClockPort,
  ) {}

  async execute(
    scope: ClientUserScope,
    input?: ClientDashboardReportSummaryInput,
  ): Promise<ClientDashboardReportSummaryOutput> {
    const dashboard = await this.getClientDashboard.execute(scope, {
      farmId: input?.farmId,
      campaign: input?.campaign,
      from: input?.from,
      to: input?.to,
    });

    const promptOptions = {
      periodLabel: input?.periodLabel,
      selectedMetrics: input?.selectedMetrics,
    };
    const prompt = buildReportSummaryPrompt(dashboard, promptOptions);

    try {
      const generated = await this.summaryGenerator.generate(prompt);
      if (generated) {
        const parsed = parseAiReportSummary(
          generated.rawText,
          generated.model,
        );
        if (parsed) {
          return parsed;
        }
      }
    } catch {
      // Errors are logged by the outbound adapter; degrade cleanly below.
    }

    return buildFallbackReportSummary(dashboard, {
      ...promptOptions,
      now: this.clock.now(),
    });
  }
}
