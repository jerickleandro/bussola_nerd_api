import { validationSchema } from './validation.schema';

describe('validationSchema', () => {
  const required = {
    MONGODB_URI: 'mongodb+srv://user:pass@cluster0.abcde.mongodb.net/',
    MONGODB_DB: 'bussola_nerd',
    JWT_SECRET: 'x'.repeat(40),
    RELEASES_API_BASE_URL: 'https://api.themoviedb.org/3',
    RELEASES_API_KEY: 'tmdb-key',
    SCRAP_API_KEY: 'scrap-key',
    LLM_API_KEY: 'llm-key',
  };

  it('aceita a configuração sem as variáveis do Spotify', () => {
    const { error } = validationSchema.validate(required);
    expect(error).toBeUndefined();
  });

  it('exige as variáveis obrigatórias', () => {
    const { error } = validationSchema.validate(
      { ...required, MONGODB_URI: undefined, LLM_API_KEY: undefined },
      { abortEarly: false },
    );
    expect(error?.details.map((d) => d.context?.key)).toEqual([
      'MONGODB_URI',
      'LLM_API_KEY',
    ]);
  });

  it('usa SCRAP_CRON_ENABLED=false por padrão', () => {
    const result = validationSchema.validate(required);
    const value = result.value as { SCRAP_CRON_ENABLED: boolean };
    expect(value.SCRAP_CRON_ENABLED).toBe(false);
  });
});
