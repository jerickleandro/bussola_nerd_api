import { createHash, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

// Compara por hash para ter tamanho fixo e não vazar o tamanho da senha pelo tempo
function safeEqual(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a).digest();
  const hb = createHash('sha256').update(b).digest();
  return timingSafeEqual(ha, hb);
}

// Protege a página do Swagger com HTTP Basic. Não tem relação com o JWT da API:
// os endpoints protegidos continuam exigindo o token (botão Authorize).
export function basicAuthMiddleware(user: string, password: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const header = req.headers.authorization ?? '';
    const [scheme, encoded] = header.split(' ');

    if (scheme === 'Basic' && encoded) {
      const decoded = Buffer.from(encoded, 'base64').toString('utf8');
      const separator = decoded.indexOf(':');
      if (separator > -1) {
        const givenUser = decoded.slice(0, separator);
        const givenPassword = decoded.slice(separator + 1);
        // avalia os dois sempre, para não revelar qual deles errou
        const userOk = safeEqual(givenUser, user);
        const passwordOk = safeEqual(givenPassword, password);
        if (userOk && passwordOk) {
          next();
          return;
        }
      }
    }

    res.setHeader('WWW-Authenticate', 'Basic realm="Bussola Nerd API Docs"');
    res.status(401).send('Autenticação necessária');
  };
}
