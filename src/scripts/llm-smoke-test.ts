// Teste manual do LLM configurado no .env: faz UMA chamada com um artigo de exemplo
// e mostra o resultado. Não conecta no MongoDB e não publica nada.
//   npm run llm:test
import { Logger, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { llmConfig } from '../config/llm.config';
import { scrapConfig } from '../config/scrap.config';
import { LlmModule } from '../shared/providers/llm/llm.module';
import { LLM_PROVIDER } from '../shared/providers/llm/llm.provider.interface';
import type { LlmProvider } from '../shared/providers/llm/llm.provider.interface';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, load: [llmConfig, scrapConfig] }),
    LlmModule,
  ],
})
class LlmSmokeTestModule {}

const SAMPLE_ARTICLE = {
  title: 'Nintendo announces new open-world Zelda game for next year',
  originalText:
    'Nintendo revealed during its latest Direct presentation that a brand new ' +
    'open-world entry in The Legend of Zelda series is in development and ' +
    'scheduled for release next year. The company showed a short teaser with ' +
    'Link exploring a floating island chain and confirmed that the game will ' +
    'support cooperative play for the first time in a mainline title. ' +
    'Producer Eiji Aonuma said the team wanted to "rethink exploration from ' +
    'the ground up" and promised more details in the coming months.',
};

const SAMPLE_CATEGORIES = [
  { id: '1', name: 'Games', slug: 'games' },
  { id: '2', name: 'Cinema', slug: 'cinema' },
  { id: '3', name: 'Séries', slug: 'series' },
  { id: '4', name: 'Tecnologia', slug: 'tecnologia' },
];

async function main(): Promise<void> {
  const logger = new Logger('LlmSmokeTest');
  const app = await NestFactory.createApplicationContext(LlmSmokeTestModule, {
    logger: ['error', 'warn', 'log'],
  });

  try {
    const config = app.get(ConfigService);
    const llm = app.get<LlmProvider>(LLM_PROVIDER);
    const tagTopics = config.get<string[]>('scrap.tagTopics', []);

    if (!config.get<string>('llm.apiKey')) {
      throw new Error('LLM_API_KEY não definido no .env');
    }
    logger.log(
      `Modelo: ${config.get<string>('llm.model')} @ ${config.get<string>('llm.baseUrl')}`,
    );

    const started = Date.now();
    const result = await llm.translateAndSummarize({
      ...SAMPLE_ARTICLE,
      sourceLanguage: 'en',
      targetLanguage: 'pt-BR',
      maxSummaryChars: 600,
      categories: SAMPLE_CATEGORIES,
      tagTopics,
    });
    const elapsed = Date.now() - started;

    logger.log(
      `Resposta em ${elapsed} ms:\n${JSON.stringify(result, null, 2)}`,
    );

    const problems: string[] = [];
    if (!result.translatedTitle) problems.push('translatedTitle vazio');
    if (!result.translatedText) problems.push('translatedText vazio');
    if (!result.summary) problems.push('summary vazio');
    if (result.summary.length > 600) problems.push('summary > 600 caracteres');
    if (!SAMPLE_CATEGORIES.some((c) => c.slug === result.categorySlug)) {
      problems.push(`categorySlug fora da lista: ${result.categorySlug}`);
    }
    const validTags = (result.tags ?? []).filter((t) => tagTopics.includes(t));
    if (validTags.length < 3) {
      problems.push(`menos de 3 tags válidas: ${JSON.stringify(result.tags)}`);
    }

    if (problems.length) {
      logger.warn(`Resposta com problemas: ${problems.join('; ')}`);
      process.exitCode = 1;
    } else {
      logger.log('OK: resposta no formato esperado');
    }
  } finally {
    await app.close();
  }
}

main().catch((error: unknown) => {
  new Logger('LlmSmokeTest').error(
    error instanceof Error ? error.message : String(error),
  );
  process.exitCode = 1;
});
