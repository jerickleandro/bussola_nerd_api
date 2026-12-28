import { ConfigService } from '@nestjs/config';
import { OpenRouterProvider } from './openrouter.provider';
import { LlmRateLimitError } from './llm-rate-limit.error';

describe('OpenRouterProvider', () => {
  const input = {
    originalText: 'Some text',
    title: 'Some title',
    sourceLanguage: 'en',
    targetLanguage: 'pt-BR',
  };
  const fetchMock = jest.fn();
  const originalFetch = global.fetch;

  const createProvider = (reasoningEffort?: string) =>
    new OpenRouterProvider({
      get: () => ({
        apiKey: 'key',
        baseUrl: 'https://llm.example.com/v1',
        model: 'model-x',
        maxTokens: 512,
        reasoningEffort,
      }),
    } as unknown as ConfigService);

  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  it('lança LlmRateLimitError quando o provedor responde 429', async () => {
    fetchMock.mockResolvedValue(
      new Response('quota exceeded', { status: 429 }),
    );

    await expect(
      createProvider().translateAndSummarize(input),
    ).rejects.toBeInstanceOf(LlmRateLimitError);
  });

  it('envia reasoning_effort só quando configurado', async () => {
    const reply = {
      choices: [
        {
          message: {
            content:
              '{"translatedTitle":"T","translatedText":"X","summary":"S"}',
          },
        },
      ],
    };
    fetchMock.mockImplementation(() =>
      Promise.resolve(new Response(JSON.stringify(reply), { status: 200 })),
    );

    await createProvider().translateAndSummarize(input);
    await createProvider('none').translateAndSummarize(input);

    const bodies = fetchMock.mock.calls.map(
      ([, init]: [string, RequestInit]) =>
        JSON.parse(init.body as string) as Record<string, unknown>,
    );
    expect(bodies[0]).not.toHaveProperty('reasoning_effort');
    expect(bodies[1]).toHaveProperty('reasoning_effort', 'none');
    expect(bodies[1]).toHaveProperty('model', 'model-x');
  });
});
