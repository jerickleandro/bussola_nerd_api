import { DEFAULT_CATEGORIES, seedCategories } from './seed-categories';

describe('seedCategories', () => {
  it('cria todas as categorias num banco vazio', async () => {
    const store = {
      findAll: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockResolvedValue({}),
    };

    const result = await seedCategories(store);

    expect(result.created).toEqual(DEFAULT_CATEGORIES.map((c) => c.slug));
    expect(store.create).toHaveBeenCalledTimes(DEFAULT_CATEGORIES.length);
  });

  it('não recria categorias existentes por slug ou por nome', async () => {
    const store = {
      findAll: jest.fn().mockResolvedValue([
        { name: 'Games', slug: 'games' },
        { name: 'cinema', slug: 'filmes' },
      ]),
      create: jest.fn().mockResolvedValue({}),
    };

    const result = await seedCategories(store, [
      { name: 'Games', slug: 'games' },
      { name: 'Cinema', slug: 'cinema' },
      { name: 'Séries', slug: 'series' },
    ]);

    expect(result).toEqual({
      created: ['series'],
      skipped: ['games', 'cinema'],
    });
    expect(store.create).toHaveBeenCalledWith({
      name: 'Séries',
      slug: 'series',
    });
  });

  it('não usa o prefixo podcast- (excluído do scrap)', () => {
    expect(
      DEFAULT_CATEGORIES.every((c) => !c.slug.startsWith('podcast-')),
    ).toBe(true);
  });
});
