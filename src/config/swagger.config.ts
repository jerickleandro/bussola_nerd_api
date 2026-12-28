import { registerAs } from '@nestjs/config';

export const swaggerConfig = registerAs('swagger', () => ({
  enabled: (process.env.SWAGGER_ENABLED ?? 'true').toLowerCase() === 'true',
  path: process.env.SWAGGER_PATH ?? 'api/docs',
  // Usuário e senha (HTTP Basic) para abrir a página. Obrigatórios em produção:
  // sem eles o Swagger não é montado quando NODE_ENV=production.
  user: process.env.SWAGGER_USER || undefined,
  password: process.env.SWAGGER_PASSWORD || undefined,
}));
