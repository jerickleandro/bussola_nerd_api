import { registerAs } from '@nestjs/config';

export interface ScrapPortal {
  name: string;
  url: string;
  type: 'rss';
}

export const scrapConfig = registerAs('scrap', () => ({
  apiKey: process.env.SCRAP_API_KEY,
  cronExpression: process.env.SCRAP_CRON ?? '0 */12 * * *',
  cronEnabled: process.env.SCRAP_CRON_ENABLED?.toLowerCase() === 'true',
  maxArticlesPerRun: parseInt(
    process.env.SCRAP_MAX_ARTICLES_PER_RUN ?? '9',
    10,
  ),
  llmDelayMs: parseInt(process.env.SCRAP_LLM_DELAY_MS ?? '13000', 10),
  portals: [
    { name: 'denofgeek', url: 'https://www.denofgeek.com/feed/', type: 'rss' },
    { name: 'ign', url: 'https://br.ign.com/feed.xml', type: 'rss' },
    {
      name: 'slashdot',
      url: 'https://rss.slashdot.org/Slashdot/slashdotMain',
      type: 'rss',
    },
    { name: 'techcrunch', url: 'https://techcrunch.com/feed/', type: 'rss' },
    // Mesmo nome nos dois feeds: é uma fonte só na listagem que intercala fontes
    {
      name: 'comicbook',
      url: 'https://comicbook.com/category/marvel/feed/',
      type: 'rss',
    },
    {
      name: 'comicbook',
      url: 'https://comicbook.com/category/dc/feed/',
      type: 'rss',
    },
    {
      name: 'superherohype',
      url: 'https://www.superherohype.com/feed',
      type: 'rss',
    },
  ] as ScrapPortal[],
  tagTopics: [
    'Games',
    'Cinema',
    'Séries & TV',
    'Animes & Mangás',
    'Quadrinhos',
    'Literatura',
    'RPG & Board Games',
    'Cosplay',
    'Colecionáveis',
    'Eventos',
    'Fandoms',
    'Tecnologia',
    'IA',
    'Internet',
    'Ciência & Futuro',
    'Franquias & Universos',
    'Celebridades',
    'Música',
    'Nostalgia',
    'Curiosidades',
  ],
}));
