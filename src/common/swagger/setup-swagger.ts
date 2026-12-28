import { INestApplication, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { basicAuthMiddleware } from './basic-auth.middleware';

export const SWAGGER_BEARER = 'bearer';
export const SWAGGER_API_KEY = 'x-api-key';

// Monta o Swagger UI em /<SWAGGER_PATH> (padrão /api/docs) e o JSON em /<path>-json.
// Retorna false quando não montou (desligado, ou produção sem usuário/senha).
export function setupSwagger(app: INestApplication): boolean {
  const config = app.get(ConfigService);
  const logger = new Logger('Swagger');
  const enabled = config.get<boolean>('swagger.enabled', true);
  const path = config.get<string>('swagger.path', 'api/docs');
  const user = config.get<string>('swagger.user');
  const password = config.get<string>('swagger.password');
  const isProduction = config.get<string>('app.env') === 'production';

  if (!enabled) {
    return false;
  }
  if (isProduction && (!user || !password)) {
    logger.warn(
      'Swagger desativado: defina SWAGGER_USER e SWAGGER_PASSWORD para usá-lo em produção',
    );
    return false;
  }

  if (user && password) {
    const guard = basicAuthMiddleware(user, password);
    app.use(`/${path}`, guard);
    app.use(`/${path}-json`, guard);
  }

  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle('Bússola Nerd API')
      .setDescription(
        'Notícias, artigos, podcasts, reviews, lançamentos e agenda do portal. ' +
          'Rotas protegidas exigem o JWT de `POST /auth/login` (botão Authorize > bearer).',
      )
      .setVersion('1.0')
      .addBearerAuth(
        { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
        SWAGGER_BEARER,
      )
      .addApiKey(
        { type: 'apiKey', in: 'header', name: 'x-api-key' },
        SWAGGER_API_KEY,
      )
      .addSecurityRequirements(SWAGGER_BEARER)
      .build(),
  );

  SwaggerModule.setup(path, app, document, {
    customSiteTitle: 'Bússola Nerd API',
    swaggerOptions: {
      persistAuthorization: true,
      tagsSorter: 'alpha',
      operationsSorter: 'alpha',
    },
  });

  logger.log(
    `Swagger em /${path}${user && password ? ' (protegido por senha)' : ''}`,
  );
  return true;
}
