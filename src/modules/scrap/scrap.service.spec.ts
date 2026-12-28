import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { ScrapService } from './scrap.service';
import { SCRAPED_ARTICLE_REPOSITORY } from './domain/interfaces/scraped-article.repository.interface';
import { CONTENTS_REPOSITORY } from '../contents/domain/interfaces/contents.repository.interface';
import { LLM_PROVIDER } from '../../shared/providers/llm/llm.provider.interface';
import { LlmRateLimitError } from '../../shared/providers/llm/llm-rate-limit.error';
import { CategoriesService } from '../categories/domain/categories.service';

const pendingDoc = (n: number) => ({
  _id: { toString: () => `scraped-${n}` },
  portal: 'ign',
  url: `https://example.com/${n}`,
  title: `Title ${n}`,
  body: `Body ${n}`,
});

const llmResult = (n: number) => ({
  translatedTitle: `Título ${n}`,
  translatedText: `Texto ${n}`,
  summary: `Resumo ${n}`,
  categorySlug: 'games',
  tags: ['Games'],
});

describe('ScrapService', () => {
  const scrapedRepo = {
    findByGuid: jest.fn(),
    findByUrl: jest.fn(),
    create: jest.fn(),
    findPending: jest.fn(),
    markProcessed: jest.fn(),
    markError: jest.fn(),
  };
  const contentsRepo = {
    create: jest.fn(),
    findBySlug: jest.fn(),
  };
  const llm = { translateAndSummarize: jest.fn() };
  const categoriesService = {
    findAll: jest.fn(),
  };

  let service: ScrapService;
  let wait: jest.SpyInstance;

  beforeEach(async () => {
    jest.clearAllMocks();
    categoriesService.findAll.mockResolvedValue([
      { _id: 'cat-1', name: 'Games', slug: 'games', isActive: true },
    ]);
    contentsRepo.findBySlug.mockResolvedValue(null);
    contentsRepo.create.mockImplementation((data: { slug: string }) =>
      Promise.resolve({ _id: `content-${data.slug}` }),
    );

    const moduleRef = await Test.createTestingModule({
      providers: [
        ScrapService,
        { provide: SCRAPED_ARTICLE_REPOSITORY, useValue: scrapedRepo },
        { provide: CONTENTS_REPOSITORY, useValue: contentsRepo },
        { provide: LLM_PROVIDER, useValue: llm },
        { provide: CategoriesService, useValue: categoriesService },
        {
          provide: ConfigService,
          useValue: {
            get: () => ({
              portals: [],
              tagTopics: ['Games'],
              maxArticlesPerRun: 3,
              llmDelayMs: 13000,
            }),
          },
        },
      ],
    }).compile();

    service = moduleRef.get(ScrapService);
    wait = jest
      .spyOn(
        service as unknown as { wait: (ms: number) => Promise<void> },
        'wait',
      )
      .mockResolvedValue(undefined);
  });

  it('busca pendentes recentes, mais novos primeiro, até o limite por rodada', async () => {
    scrapedRepo.findPending.mockResolvedValue([]);
    const before = Date.now();

    await service.run();

    const [[options]] = scrapedRepo.findPending.mock.calls as [
      [{ createdAfter: Date; maxAttempts: number; limit: number }],
    ];
    expect(options.limit).toBe(3);
    expect(options.maxAttempts).toBe(3);
    const ageMs = before - options.createdAfter.getTime();
    expect(ageMs).toBeGreaterThanOrEqual(48 * 60 * 60 * 1000 - 1000);
    expect(ageMs).toBeLessThanOrEqual(48 * 60 * 60 * 1000 + 1000);
  });

  it('publica cada pendente com pausa entre as chamadas ao LLM', async () => {
    scrapedRepo.findPending.mockResolvedValue([pendingDoc(1), pendingDoc(2)]);
    llm.translateAndSummarize
      .mockResolvedValueOnce(llmResult(1))
      .mockResolvedValueOnce(llmResult(2));

    const results = await service.run();

    expect(results).toHaveLength(2);
    expect(wait).toHaveBeenCalledTimes(1);
    expect(wait).toHaveBeenCalledWith(13000);
    expect(contentsRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Título 1',
        status: 'PUBLISHED',
        categoryId: 'cat-1',
        originalSourceName: 'ign',
      }),
    );
    expect(scrapedRepo.markProcessed).toHaveBeenCalledWith(
      'scraped-1',
      'Resumo 1',
      'content-titulo-1',
    );
    expect(scrapedRepo.markError).not.toHaveBeenCalled();
  });

  it('salva o corpo até o limite do prompt, terminando em frase completa', async () => {
    const fits = `${'a'.repeat(1099)}.`;
    scrapedRepo.findPending.mockResolvedValue([pendingDoc(1), pendingDoc(2)]);
    llm.translateAndSummarize
      .mockResolvedValueOnce({ ...llmResult(1), translatedText: fits })
      .mockResolvedValueOnce({
        ...llmResult(2),
        translatedText: `${fits} ${'b'.repeat(200)}.`,
      });

    await service.run();

    expect(contentsRepo.create).toHaveBeenCalledTimes(2);
    expect(contentsRepo.create).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ body: fits }),
    );
    expect(contentsRepo.create).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ body: fits }),
    );
  });

  it('para a rodada no limite de requisições sem marcar erro', async () => {
    scrapedRepo.findPending.mockResolvedValue([
      pendingDoc(1),
      pendingDoc(2),
      pendingDoc(3),
    ]);
    llm.translateAndSummarize
      .mockResolvedValueOnce(llmResult(1))
      .mockRejectedValueOnce(new LlmRateLimitError('quota exceeded'));

    const results = await service.run();

    expect(results).toHaveLength(1);
    expect(llm.translateAndSummarize).toHaveBeenCalledTimes(2);
    expect(scrapedRepo.markError).not.toHaveBeenCalled();
    expect(scrapedRepo.markProcessed).toHaveBeenCalledTimes(1);
  });

  it('registra erro e segue para o próximo em falhas comuns', async () => {
    scrapedRepo.findPending.mockResolvedValue([pendingDoc(1), pendingDoc(2)]);
    llm.translateAndSummarize
      .mockRejectedValueOnce(new Error('invalid JSON'))
      .mockResolvedValueOnce(llmResult(2));

    const results = await service.run();

    expect(results).toHaveLength(1);
    expect(scrapedRepo.markError).toHaveBeenCalledWith(
      'scraped-1',
      'invalid JSON',
    );
    expect(scrapedRepo.markProcessed).toHaveBeenCalledWith(
      'scraped-2',
      'Resumo 2',
      'content-titulo-2',
    );
  });

  it('processPending aceita outro limite e pausa (script manual)', async () => {
    scrapedRepo.findPending.mockResolvedValue([pendingDoc(1), pendingDoc(2)]);
    llm.translateAndSummarize
      .mockResolvedValueOnce(llmResult(1))
      .mockResolvedValueOnce(llmResult(2));

    const results = await service.processPending({ limit: 20, delayMs: 0 });

    expect(results).toHaveLength(2);
    expect(scrapedRepo.findPending).toHaveBeenCalledWith(
      expect.objectContaining({ limit: 20, maxAttempts: 3 }),
    );
    expect(wait).not.toHaveBeenCalled();
  });
});
