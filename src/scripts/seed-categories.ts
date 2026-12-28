// Categorias editoriais do portal. O scrap pede ao LLM UMA destas por notícia,
// então elas precisam ser amplas e sem sobreposição; detalhes ficam nas tags
// (tagTopics em scrap.config.ts). Slugs com prefixo "podcast-" ficam de fora
// do scrap, por isso nenhuma categoria de notícia usa esse prefixo.
export const DEFAULT_CATEGORIES: { name: string; slug: string }[] = [
  { name: 'Games', slug: 'games' },
  { name: 'Cinema', slug: 'cinema' },
  { name: 'Séries', slug: 'series' },
  { name: 'Animes & Mangás', slug: 'animes-e-mangas' },
  { name: 'Quadrinhos', slug: 'quadrinhos' },
  { name: 'Livros', slug: 'livros' },
  { name: 'RPG & Board Games', slug: 'rpg-e-board-games' },
  { name: 'Tecnologia', slug: 'tecnologia' },
  { name: 'Cultura Pop', slug: 'cultura-pop' },
];

interface CategoryStore {
  findAll(): Promise<{ name: string; slug: string }[]>;
  create(payload: { name: string; slug: string }): Promise<unknown>;
}

export interface SeedCategoriesResult {
  created: string[];
  skipped: string[];
}

// Cria só as categorias que ainda não existem (por slug ou por nome, ambos únicos).
// Nunca altera nem reativa categorias existentes.
export async function seedCategories(
  store: CategoryStore,
  categories = DEFAULT_CATEGORIES,
): Promise<SeedCategoriesResult> {
  const existing = await store.findAll();
  const slugs = new Set(existing.map((c) => c.slug));
  const names = new Set(existing.map((c) => c.name.toLowerCase()));
  const result: SeedCategoriesResult = { created: [], skipped: [] };

  for (const category of categories) {
    if (slugs.has(category.slug) || names.has(category.name.toLowerCase())) {
      result.skipped.push(category.slug);
      continue;
    }
    await store.create(category);
    result.created.push(category.slug);
  }
  return result;
}
