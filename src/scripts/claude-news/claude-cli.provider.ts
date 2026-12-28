import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import type { LlmProvider } from '../../shared/providers/llm/llm.provider.interface';
import { LlmRateLimitError } from '../../shared/providers/llm/llm-rate-limit.error';
import {
  buildTranslationPrompt,
  normalizeTranslationReply,
} from '../../shared/providers/llm/translation-prompt';
import type { TranslationReply } from '../../shared/providers/llm/translation-prompt';

// Mesmo formato que o prompt pede; o Claude Code valida a resposta contra ele
export const TRANSLATION_JSON_SCHEMA = {
  type: 'object',
  properties: {
    translatedTitle: { type: 'string' },
    translatedText: { type: 'string' },
    summary: { type: 'string' },
    categorySlug: { type: 'string' },
    tags: { type: 'array', items: { type: 'string' } },
  },
  required: ['translatedTitle', 'translatedText', 'summary', 'tags'],
};

export interface CliResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

export type CliRunner = (
  command: string,
  args: string[],
  input: string,
  timeoutMs: number,
) => Promise<CliResult>;

interface ClaudeJsonOutput {
  is_error?: boolean;
  subtype?: string;
  result?: string;
  structured_output?: TranslationReply;
}

export interface ClaudeCliProviderOptions {
  command?: string;
  model?: string;
  timeoutMs?: number;
  runner?: CliRunner;
}

// Erro do próprio Claude Code (não logado, limite de uso do plano, timeout...).
// Herda de LlmRateLimitError para o ScrapService parar a rodada sem gastar
// as tentativas dos artigos: eles continuam pendentes.
export class ClaudeCliUnavailableError extends LlmRateLimitError {}

const defaultRunner: CliRunner = (command, args, input, timeoutMs) =>
  new Promise((resolve, reject) => {
    // Roda fora do repositório para não carregar o CLAUDE.md/AGENTS.md do projeto
    const child = spawn(command, args, {
      cwd: tmpdir(),
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => child.kill('SIGTERM'), timeoutMs);
    child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString()));
    child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
    child.stdin.end(input);
  });

// LlmProvider que usa o Claude Code em modo não interativo (`claude -p`),
// com a conta já logada nesta máquina. Sem ferramentas: só gera o JSON.
export class ClaudeCliProvider implements LlmProvider {
  private readonly command: string;
  private readonly model?: string;
  private readonly timeoutMs: number;
  private readonly runner: CliRunner;

  constructor(options: ClaudeCliProviderOptions = {}) {
    this.command = options.command ?? 'claude';
    this.model = options.model;
    this.timeoutMs = options.timeoutMs ?? 180_000;
    this.runner = options.runner ?? defaultRunner;
  }

  buildArgs(systemPrompt: string): string[] {
    return [
      '-p',
      '--output-format',
      'json',
      '--json-schema',
      JSON.stringify(TRANSLATION_JSON_SCHEMA),
      '--system-prompt',
      systemPrompt,
      '--no-session-persistence',
      '--strict-mcp-config',
      ...(this.model ? ['--model', this.model] : []),
      // por último: a opção aceita uma lista de valores
      '--tools',
      '',
    ];
  }

  async translateAndSummarize(input: {
    originalText: string;
    title?: string;
    sourceLanguage: string;
    targetLanguage: string;
    maxSummaryChars?: number;
    categories?: { id: string; name: string; slug: string }[];
    tagTopics?: string[];
  }): Promise<{
    translatedTitle: string;
    translatedText: string;
    summary: string;
    categorySlug?: string;
    tags?: string[];
  }> {
    const { systemPrompt, userMessage } = buildTranslationPrompt(input);

    let run: CliResult;
    try {
      run = await this.runner(
        this.command,
        this.buildArgs(systemPrompt),
        userMessage,
        this.timeoutMs,
      );
    } catch (error) {
      throw new ClaudeCliUnavailableError(
        `Não foi possível executar "${this.command}": ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    let output: ClaudeJsonOutput | undefined;
    try {
      output = JSON.parse(run.stdout) as ClaudeJsonOutput;
    } catch {
      output = undefined;
    }

    if (run.code !== 0 || !output || output.is_error) {
      const detail =
        output?.result ??
        (run.stderr.trim() || run.stdout.trim()).slice(0, 500);
      throw new ClaudeCliUnavailableError(
        `Claude Code falhou (código ${run.code ?? 'timeout'}): ${detail}`,
      );
    }

    const reply = output.structured_output ?? this.parseText(output.result);
    return normalizeTranslationReply(reply, input);
  }

  // Caso a versão do Claude Code não devolva structured_output
  private parseText(text: string | undefined): TranslationReply {
    const match = text?.match(/\{[\s\S]*\}/);
    if (!match) {
      throw new Error('A resposta do Claude não contém JSON válido');
    }
    return JSON.parse(match[0]) as TranslationReply;
  }
}
