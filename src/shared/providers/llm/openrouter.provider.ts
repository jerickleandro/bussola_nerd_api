import { Injectable, HttpException, HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LlmProvider } from './llm.provider.interface';
import { LlmRateLimitError } from './llm-rate-limit.error';
import {
  buildTranslationPrompt,
  normalizeTranslationReply,
} from './translation-prompt';
import type { TranslationReply } from './translation-prompt';

interface OpenRouterResponse {
  choices?: Array<{ message?: { content?: string } }>;
}

@Injectable()
export class OpenRouterProvider implements LlmProvider {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly model: string;
  private readonly maxTokens: number;
  private readonly reasoningEffort?: string;

  constructor(private readonly configService: ConfigService) {
    const llmConfig = this.configService.get<{
      apiKey: string;
      baseUrl?: string;
      model?: string;
      maxTokens?: number;
      reasoningEffort?: string;
    }>('llm', { apiKey: '' });
    this.apiKey = llmConfig.apiKey;
    this.baseUrl = llmConfig.baseUrl ?? 'https://openrouter.ai/api/v1';
    this.model = llmConfig.model ?? 'openai/gpt-4o-mini';
    this.maxTokens = llmConfig.maxTokens ?? 1024;
    this.reasoningEffort = llmConfig.reasoningEffort;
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

    try {
      const response = await fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
          'X-Title': 'BussolaNerdApi',
        },
        body: JSON.stringify({
          model: this.model,
          temperature: 0.3,
          max_tokens: this.maxTokens,
          // Modelos com raciocínio (ex.: Gemini Flash) gastam max_tokens pensando;
          // LLM_REASONING_EFFORT permite reduzir ou desligar isso.
          ...(this.reasoningEffort
            ? { reasoning_effort: this.reasoningEffort }
            : {}),
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userMessage },
          ],
        }),
      });

      if (response.status === 429) {
        throw new LlmRateLimitError(await response.text());
      }

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${await response.text()}`);
      }

      const data = (await response.json()) as OpenRouterResponse;
      const content = data.choices?.[0]?.message?.content;

      if (!content) {
        throw new Error('LLM response does not contain valid content');
      }

      const jsonMatch = content.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        throw new HttpException(
          'LLM response does not contain valid JSON',
          HttpStatus.BAD_GATEWAY,
        );
      }

      const result = JSON.parse(jsonMatch[0]) as TranslationReply;
      return normalizeTranslationReply(result, input);
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      throw new HttpException(
        `LLM provider error: ${error instanceof Error ? error.message : 'Unknown error'}`,
        HttpStatus.BAD_GATEWAY,
      );
    }
  }
}
