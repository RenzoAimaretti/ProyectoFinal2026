import { Injectable, Logger } from '@nestjs/common';
import type { ClientReportSummaryGeneratorPort } from '../../application/client-dashboard.ports';

const DEFAULT_TIMEOUT_MS = 12_000;
const DEFAULT_GEMINI_MODELS = [
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-flash-lite-latest',
  'gemini-flash-latest',
] as const;

type GeminiCandidatePart = {
  text?: string;
  thought?: boolean;
};

type GeminiGenerateContentResponse = {
  candidates?: Array<{
    content?: {
      parts?: GeminiCandidatePart[];
    };
  }>;
};

function readGeminiTimeoutMs(): number {
  const raw = process.env.GEMINI_TIMEOUT_MS;
  if (!raw || raw.trim().length === 0) {
    return DEFAULT_TIMEOUT_MS;
  }

  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_TIMEOUT_MS;
}

/**
 * Outbound adapter for Google Gemini (`generativelanguage.googleapis.com`).
 *
 * Reads `GEMINI_API_KEY` from the environment and degrades gracefully to `null`
 * if unset, rate-limited, or unavailable — never logging the API key.
 */
@Injectable()
export class GeminiReportSummaryAdapter
  implements ClientReportSummaryGeneratorPort
{
  private readonly logger = new Logger(GeminiReportSummaryAdapter.name);

  async generate(
    prompt: string,
  ): Promise<{ rawText: string; model: string } | null> {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return null;
    }

    const customModel = process.env.GEMINI_MODEL?.trim();
    const models = customModel ? [customModel] : [...DEFAULT_GEMINI_MODELS];
    const timeoutMs = readGeminiTimeoutMs();

    for (const model of models) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          model,
        )}:generateContent`;

        const response = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: 0.3,
              maxOutputTokens: 1500,
              responseMimeType: 'application/json',
            },
          }),
          signal: controller.signal,
        });

        if (
          response.status === 404 ||
          response.status === 503 ||
          response.status === 429
        ) {
          this.logger.warn(
            `Gemini model ${model} returned ${response.status}; trying fallback model if available`,
          );
          continue;
        }

        if (!response.ok) {
          this.logger.warn(
            `Gemini model ${model} failed with status ${response.status}`,
          );
          return null;
        }

        const payload =
          (await response.json()) as GeminiGenerateContentResponse;
        const parts = payload.candidates?.[0]?.content?.parts ?? [];
        const rawText = parts
          .filter((part) => !part.thought)
          .map((part) => (typeof part.text === 'string' ? part.text : ''))
          .join('')
          .trim();

        if (!rawText) {
          this.logger.warn(`Gemini model ${model} returned an empty response`);
          return null;
        }

        return { rawText, model };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.warn(
          `Gemini request error (${model}): ${message}; trying fallback model if available`,
        );
        continue;
      } finally {
        clearTimeout(timer);
      }
    }

    return null;
  }
}
