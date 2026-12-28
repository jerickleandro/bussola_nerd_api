import type { NextFunction, Request, Response } from 'express';
import { basicAuthMiddleware } from './basic-auth.middleware';

describe('basicAuthMiddleware', () => {
  const middleware = basicAuthMiddleware('docs', 'senha-muito-segura');

  const run = (authorization?: string) => {
    const req = { headers: { authorization } } as unknown as Request;
    const res = {
      setHeader: jest.fn(),
      status: jest.fn().mockReturnThis(),
      send: jest.fn(),
    };
    const next = jest.fn() as NextFunction;
    middleware(req, res as unknown as Response, next);
    return { res, next };
  };

  const basic = (value: string) =>
    `Basic ${Buffer.from(value).toString('base64')}`;

  it('libera com usuário e senha corretos', () => {
    const { next, res } = run(basic('docs:senha-muito-segura'));
    expect(next).toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
  });

  it('aceita senha contendo ":"', () => {
    const mw = basicAuthMiddleware('docs', 'a:b:c-segura');
    const next = jest.fn();
    mw(
      {
        headers: { authorization: basic('docs:a:b:c-segura') },
      } as unknown as Request,
      {} as Response,
      next,
    );
    expect(next).toHaveBeenCalled();
  });

  it.each([
    ['sem cabeçalho', undefined],
    ['senha errada', basic('docs:errada')],
    ['usuário errado', basic('outro:senha-muito-segura')],
    ['esquema Bearer', 'Bearer abc'],
    ['sem separador', basic('docs')],
  ])('responde 401 %s', (_case, header) => {
    const { next, res } = run(header);
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.setHeader).toHaveBeenCalledWith(
      'WWW-Authenticate',
      expect.stringContaining('Basic'),
    );
  });
});
