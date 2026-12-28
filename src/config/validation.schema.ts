import * as Joi from 'joi';

export const validationSchema = Joi.object({
  NODE_ENV: Joi.string()
    .valid('development', 'production', 'test')
    .default('development'),
  PORT: Joi.number().default(3000),

  // Mongo
  MONGODB_URI: Joi.string().uri().required(),
  MONGODB_DB: Joi.string().required(),

  // JWT
  JWT_SECRET: Joi.string().min(32).required(),
  JWT_EXPIRES_IN: Joi.string().default('1h'),

  // Spotify: opcionais enquanto o HttpSpotifyProvider não estiver em uso
  // (os episódios vêm do feed RSS em PODCAST_FEED_URL)
  SPOTIFY_CLIENT_ID: Joi.string().optional(),
  SPOTIFY_CLIENT_SECRET: Joi.string().optional(),
  SPOTIFY_SHOW_ID: Joi.string().optional(),

  // Feed RSS do podcast (Anchor/Spotify for Podcasters)
  PODCAST_FEED_URL: Joi.string().uri().optional(),

  // API externa de lançamentos
  RELEASES_API_BASE_URL: Joi.string().uri().required(),
  RELEASES_API_KEY: Joi.string().required(),

  // Serviço de scrap
  SCRAP_API_KEY: Joi.string().required(),
  SCRAP_CRON: Joi.string().default('0 */12 * * *'),
  SCRAP_CRON_ENABLED: Joi.boolean().default(false),
  // Proteções para cotas de LLM (padrões pensados para o Gemini gratuito: 5 RPM, 20 RPD)
  SCRAP_MAX_ARTICLES_PER_RUN: Joi.number().integer().min(1).default(9),
  SCRAP_LLM_DELAY_MS: Joi.number().integer().min(0).default(13000),

  // LLM (AI Gateway -> OpenRouter por padrão)
  LLM_PROVIDER: Joi.string().default('openrouter'),
  LLM_API_KEY: Joi.string().required(),
  LLM_API_BASE_URL: Joi.string().uri().default('https://openrouter.ai/api/v1'),
  LLM_MODEL: Joi.string().default('openai/gpt-4o-mini'),
  LLM_MAX_TOKENS: Joi.number().default(1024),

  // Swagger (em produção só é montado com usuário e senha)
  SWAGGER_ENABLED: Joi.boolean().default(true),
  SWAGGER_PATH: Joi.string().default('api/docs'),
  SWAGGER_USER: Joi.string().optional(),
  SWAGGER_PASSWORD: Joi.string().min(12).optional(),
  // Repassado como reasoning_effort (ex.: none, low, medium, high) quando definido
  LLM_REASONING_EFFORT: Joi.string().optional(),
});
