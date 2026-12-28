// Processamento manual das notícias pendentes com o Claude Code, no lugar do Gemini.
// Lê os ScrapedArticle pendentes (os mesmos que a cron escolheria), gera tradução,
// resumo, categoria e tags com o mesmo prompt e publica em `contents` no mesmo
// formato da cron; depois marca o artigo como processado.
//
// Usa o banco de MONGODB_URI / MONGODB_DB (variáveis do terminal têm prioridade
// sobre o .env) e o `claude` logado nesta máquina (sem chave de API).
//
//   npm run news:claude -- --dry-run          # só lista os pendentes
//   npm run news:claude -- --limit 5          # processa até 5 (pede confirmação)
//   npm run news:claude -- --limit 5 --model sonnet --yes
import { DynamicModule, Logger, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { MongooseModule } from '@nestjs/mongoose';
import { spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { appConfig } from '../../config/app.config';
import { databaseConfig } from '../../config/database.config';
import { scrapConfig } from '../../config/scrap.config';
import { DatabaseModule } from '../../database/database.module';
import { CategoriesModule } from '../../modules/categories/categories.module';
import { ContentsModule } from '../../modules/contents/contents.module';
import { SCRAPED_ARTICLE_REPOSITORY } from '../../modules/scrap/domain/interfaces/scraped-article.repository.interface';
import {
  ScrapedArticle,
  ScrapedArticleSchema,
} from '../../modules/scrap/infra/schemas/scraped-article.schema';
import { ScrapedArticleMongooseRepository } from '../../modules/scrap/infra/scraped-article.repository';
import { ScrapService } from '../../modules/scrap/scrap.service';
import { LLM_PROVIDER } from '../../shared/providers/llm/llm.provider.interface';
import { ClaudeCliProvider } from './claude-cli.provider';
import { describeTarget, parseArgs } from './claude-news.args';
import type { ClaudeNewsArgs } from './claude-news.args';

// Igual ao ScrapModule, mas com o Claude Code como LLM e sem a cron/controller.
// Roda num processo separado, por isso registrar o schema aqui não duplica nada.
@Module({})
class ClaudeNewsModule {
  static forProvider(provider: ClaudeCliProvider): DynamicModule {
    return {
      module: ClaudeNewsModule,
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          load: [appConfig, databaseConfig, scrapConfig],
        }),
        DatabaseModule,
        MongooseModule.forFeature([
          { name: ScrapedArticle.name, schema: ScrapedArticleSchema },
        ]),
        ContentsModule,
        CategoriesModule,
      ],
      providers: [
        ScrapService,
        {
          provide: SCRAPED_ARTICLE_REPOSITORY,
          useClass: ScrapedArticleMongooseRepository,
        },
        { provide: LLM_PROVIDER, useValue: provider },
      ],
    };
  }
}

const logger = new Logger('ClaudeNews');

async function confirm(question: string): Promise<boolean> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = (await rl.question(question)).trim().toLowerCase();
    return answer === 's' || answer === 'sim' || answer === 'y';
  } finally {
    rl.close();
  }
}

async function main(args: ClaudeNewsArgs): Promise<void> {
  if (!args.dryRun) {
    const check = spawnSync(args.command, ['--version'], { encoding: 'utf8' });
    if (check.error || check.status !== 0) {
      throw new Error(
        `Claude Code não encontrado ("${args.command} --version" falhou). Instale e rode "claude" uma vez para logar.`,
      );
    }
    logger.log(`Usando ${check.stdout.trim()}`);
  }

  const provider = new ClaudeCliProvider({
    command: args.command,
    model: args.model,
  });
  const app = await NestFactory.createApplicationContext(
    ClaudeNewsModule.forProvider(provider),
    { logger: ['error', 'warn', 'log'] },
  );

  try {
    const config = app.get(ConfigService);
    const target = describeTarget(
      config.get<string>('database.uri'),
      config.get<string>('database.dbName'),
    );
    const scrap = app.get(ScrapService);
    const pending = await scrap.findPendingArticles(args.limit);

    logger.log(`Banco: ${target}`);
    logger.log(
      `${pending.length} pendente(s) selecionado(s) (limite ${args.limit}):`,
    );
    pending.forEach((doc, i) =>
      logger.log(`  ${i + 1}. [${doc.portal}] ${doc.title}`),
    );

    if (args.dryRun || pending.length === 0) {
      return;
    }

    if (!args.yes) {
      if (!process.stdin.isTTY) {
        throw new Error('Terminal não interativo: use --yes para confirmar.');
      }
      const ok = await confirm(
        `Publicar até ${pending.length} notícia(s) em ${target}? [s/N] `,
      );
      if (!ok) {
        logger.log('Cancelado; nada foi alterado.');
        return;
      }
    }

    const saved = await scrap.processPending({
      limit: args.limit,
      delayMs: args.delayMs,
    });
    logger.log(`${saved.length} notícia(s) publicada(s):`);
    saved.forEach((item) =>
      logger.log(
        `  - ${item.translatedTitle} [${item.categorySlug ?? 'sem categoria'}] (${item.tags?.join(', ') ?? ''})`,
      ),
    );
  } finally {
    await app.close();
  }
}

let args: ClaudeNewsArgs;
try {
  args = parseArgs(process.argv.slice(2));
} catch (error) {
  logger.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}

main(args).catch((error: unknown) => {
  logger.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
