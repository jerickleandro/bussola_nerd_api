import { LlmRateLimitError } from '../../shared/providers/llm/llm-rate-limit.error';
import {
  ClaudeCliProvider,
  ClaudeCliUnavailableError,
} from './claude-cli.provider';
import type { CliResult, CliRunner } from './claude-cli.provider';

describe('ClaudeCliProvider', () => {
  const input = {
    originalText: 'Some text',
    title: 'Some title',
    sourceLanguage: 'en',
    targetLanguage: 'pt-BR',
    categories: [{ id: '1', name: 'Games', slug: 'games' }],
    tagTopics: ['Games'],
  };
  const reply = {
    translatedTitle: 'Título',
    translatedText: 'Texto',
    summary: 'Resumo',
    categorySlug: 'games',
    tags: ['Games'],
  };

  const providerWith = (result: CliResult | Error, model?: string) => {
    const runner = jest.fn<ReturnType<CliRunner>, Parameters<CliRunner>>(() =>
      result instanceof Error
        ? Promise.reject(result)
        : Promise.resolve(result),
    );
    return { provider: new ClaudeCliProvider({ runner, model }), runner };
  };
  const ok = (stdout: object): CliResult => ({
    code: 0,
    stdout: JSON.stringify(stdout),
    stderr: '',
  });

  it('usa structured_output e manda o prompt compartilhado', async () => {
    const { provider, runner } = providerWith(
      ok({ is_error: false, result: '', structured_output: reply }),
      'sonnet',
    );

    await expect(provider.translateAndSummarize(input)).resolves.toEqual(reply);

    const [command, args, stdin] = runner.mock.calls[0];
    expect(command).toBe('claude');
    expect(args.slice(0, 3)).toEqual(['-p', '--output-format', 'json']);
    expect(args.slice(-2)).toEqual(['--tools', '']);
    expect(args).toEqual(expect.arrayContaining(['--model', 'sonnet']));
    const systemPrompt = args[args.indexOf('--system-prompt') + 1];
    expect(systemPrompt).toContain('slug: "games"');
    expect(stdin).toBe('Title:\nSome title\n\nText:\nSome text');
  });

  it('lê o JSON do texto quando não há structured_output', async () => {
    const { provider } = providerWith(
      ok({ is_error: false, result: `Aqui está:\n${JSON.stringify(reply)}` }),
    );

    await expect(provider.translateAndSummarize(input)).resolves.toEqual(reply);
  });

  it('para a rodada quando o Claude Code falha (ex.: limite do plano)', async () => {
    const { provider } = providerWith({
      code: 1,
      stdout: JSON.stringify({ is_error: true, result: 'usage limit reached' }),
      stderr: '',
    });

    const error = await provider
      .translateAndSummarize(input)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ClaudeCliUnavailableError);
    expect(error).toBeInstanceOf(LlmRateLimitError);
  });

  it('para a rodada quando o executável não existe', async () => {
    const { provider } = providerWith(new Error('spawn claude ENOENT'));

    await expect(provider.translateAndSummarize(input)).rejects.toBeInstanceOf(
      ClaudeCliUnavailableError,
    );
  });

  it('trata resposta sem JSON como erro do artigo (não para a rodada)', async () => {
    const { provider } = providerWith(
      ok({ is_error: false, result: 'não sei' }),
    );

    const error = await provider
      .translateAndSummarize(input)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(LlmRateLimitError);
  });
});
