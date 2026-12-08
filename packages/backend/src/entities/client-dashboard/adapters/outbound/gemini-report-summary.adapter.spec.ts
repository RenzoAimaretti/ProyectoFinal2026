import { GeminiReportSummaryAdapter } from './gemini-report-summary.adapter';

describe('GeminiReportSummaryAdapter', () => {
  const originalEnv = process.env;
  const originalFetch = global.fetch;

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_MODEL;
  });

  afterEach(() => {
    process.env = originalEnv;
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('returns null without calling fetch when GEMINI_API_KEY is unset', async () => {
    const fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;

    const adapter = new GeminiReportSummaryAdapter();
    await expect(adapter.generate('hola')).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('fails over across 404 and 503 responses and ignores thinking parts', async () => {
    process.env.GEMINI_API_KEY = 'test-key';

    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(
        new Response('not found', { status: 404 }),
      )
      .mockResolvedValueOnce(
        new Response('unavailable', { status: 503 }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    { text: 'internal reasoning', thought: true },
                    { text: '{"summaryParagraph":"Listo"}' },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );
    global.fetch = fetchMock as unknown as typeof fetch;

    const adapter = new GeminiReportSummaryAdapter();
    const result = await adapter.generate('analizar campaña');

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(result).toEqual({
      rawText: '{"summaryParagraph":"Listo"}',
      model: 'gemini-3.8-flash',
    });
  });

  it('continues to the next model when a request aborts or times out', async () => {
    process.env.GEMINI_API_KEY = 'test-key';

    const abortError = new Error('This operation was aborted');
    abortError.name = 'AbortError';

    const fetchMock = jest
      .fn()
      .mockRejectedValueOnce(abortError)
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [{ text: '{"summaryParagraph":"Respaldo OK"}' }],
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );
    global.fetch = fetchMock as unknown as typeof fetch;

    const adapter = new GeminiReportSummaryAdapter();
    const result = await adapter.generate('analizar campaña');

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result).toEqual({
      rawText: '{"summaryParagraph":"Respaldo OK"}',
      model: 'gemini-3.5-flash-lite',
    });
  });

  it('uses GEMINI_MODEL override when configured', async () => {
    process.env.GEMINI_API_KEY = 'test-key';
    process.env.GEMINI_MODEL = 'gemini-3.5-flash-lite';

    const fetchMock = jest.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: '{"summaryParagraph":"OK"}' }],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    global.fetch = fetchMock as unknown as typeof fetch;

    const adapter = new GeminiReportSummaryAdapter();
    const result = await adapter.generate('prompt');

    expect(fetchMock).toHaveBeenCalledWith(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',
      expect.objectContaining({
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': 'test-key',
        },
      }),
    );
    expect(result).toEqual({
      rawText: '{"summaryParagraph":"OK"}',
      model: 'gemini-3.5-flash-lite',
    });
  });
});
