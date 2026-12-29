import { Test, TestingModule } from '@nestjs/testing';
import {
  INestApplication,
  ValidationPipe,
  CanActivate,
  ExecutionContext,
  Injectable,
} from '@nestjs/common';
import request from 'supertest';
import { APP_GUARD, Reflector } from '@nestjs/core';

import { ReviewsController } from './reviews.controller';
import { ReviewsService } from './domain/reviews.service';
import { REVIEWS_REPOSITORY } from './domain/interfaces/reviews.repository.interface';
import { UsersService } from '../users/domain/users.service';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';

@Injectable()
class MockAuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!isPublic) {
      context.switchToHttp().getRequest<{ user?: unknown }>().user = {
        userId: 'mock-user-id',
        email: 'editor@test.com',
        role: 'EDITOR',
      };
    }
    return true;
  }
}

describe('Reviews — Integration', () => {
  let app: INestApplication;
  const mockRepository = {
    findAll: jest.fn(),
    findByReviewer: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  };
  const mockUsersService = { findById: jest.fn(), findNamesByIds: jest.fn() };

  const coverImageUrl = 'https://example.com/capa.jpg';
  const validPayload = {
    title: 'Review de teste',
    scores: [{ score: 8.5, userId: 'user-1' }],
    type: 'GAME',
    year: 2026,
    genres: ['RPG'],
    platforms: ['PC'],
    synopsis: 'Sinopse',
    reviewer: ['user-1'],
    review: 'Texto da review',
  };

  beforeAll(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ReviewsController],
      providers: [
        ReviewsService,
        { provide: REVIEWS_REPOSITORY, useValue: mockRepository },
        { provide: UsersService, useValue: mockUsersService },
        { provide: APP_GUARD, useClass: MockAuthGuard },
        Reflector,
      ],
    }).compile();

    app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockUsersService.findById.mockResolvedValue({ _id: 'user-1' });
    mockRepository.create.mockImplementation((data: object) =>
      Promise.resolve({ _id: '1', ...data }),
    );
  });

  afterAll(async () => {
    await app.close();
  });

  const post = (body: object) =>
    request(app.getHttpServer()).post('/api/v1/reviews').send(body);

  it('should create a review with coverImageUrl', async () => {
    const res = await post({ ...validPayload, coverImageUrl });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ coverImageUrl });
    expect(mockRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({ coverImageUrl }),
    );
  });

  it('should create a review without coverImageUrl', async () => {
    const res = await post(validPayload);

    expect(res.status).toBe(201);
  });

  it('should reject an invalid coverImageUrl', async () => {
    const res = await post({ ...validPayload, coverImageUrl: 'capa' });

    expect(res.status).toBe(400);
    expect(mockRepository.create).not.toHaveBeenCalled();
  });

  it.each(['/api/v1/reviews', '/api/v1/reviews/reviewer?reviewer=user-1'])(
    'should include the name of who gave each score in GET %s',
    async (url) => {
      const reviews = [
        {
          _id: '1',
          title: 'Review 1',
          scores: [
            { score: 9, userId: 'user-1' },
            { score: 9.5, userId: 'user-2' },
          ],
        },
        { _id: '2', scores: [{ score: 7, userId: 'user-1' }] },
      ];
      mockRepository.findAll.mockResolvedValue(reviews);
      mockRepository.findByReviewer.mockResolvedValue(reviews);
      mockUsersService.findNamesByIds.mockResolvedValue([
        { id: 'user-1', name: 'Ana' },
      ]);

      const res = await request(app.getHttpServer()).get(url);

      expect(res.status).toBe(200);
      expect(res.body).toEqual([
        {
          _id: '1',
          title: 'Review 1',
          scores: [
            { score: 9, userId: 'user-1', userName: 'Ana' },
            { score: 9.5, userId: 'user-2', userName: null },
          ],
        },
        { _id: '2', scores: [{ score: 7, userId: 'user-1', userName: 'Ana' }] },
      ]);
      expect(mockUsersService.findNamesByIds).toHaveBeenCalledTimes(1);
      expect(mockUsersService.findNamesByIds).toHaveBeenCalledWith([
        'user-1',
        'user-2',
      ]);
    },
  );

  it('should accept userName in scores but never save it', async () => {
    const scores = [{ score: 9, userId: 'user-1', userName: 'Ana' }];
    mockRepository.update.mockResolvedValue({ _id: '1' });

    const patched = await request(app.getHttpServer())
      .patch('/api/v1/reviews/1')
      .send({ scores });
    const created = await post({ ...validPayload, scores });

    expect(patched.status).toBe(200);
    expect(created.status).toBe(201);
    const [, updateData] = mockRepository.update.mock.calls[0] as [
      string,
      object,
    ];
    const [createData] = mockRepository.create.mock.calls[0] as [
      { scores: object[] },
    ];
    expect(updateData).toStrictEqual({
      scores: [{ score: 9, userId: 'user-1' }],
    });
    expect(createData.scores).toStrictEqual([{ score: 9, userId: 'user-1' }]);
  });

  it('should update coverImageUrl', async () => {
    mockRepository.update.mockResolvedValue({ _id: '1', coverImageUrl });

    const res = await request(app.getHttpServer())
      .patch('/api/v1/reviews/1')
      .send({ coverImageUrl });

    expect(res.status).toBe(200);
    const [id, data] = mockRepository.update.mock.calls[0] as [string, object];
    expect(id).toBe('1');
    // toStrictEqual: garante que nenhum outro campo chega como undefined
    expect(data).toStrictEqual({ coverImageUrl });
  });

  it('should accept a full document from GET and drop database fields', async () => {
    const editable = {
      ...validPayload,
      title: 'StrangerThings 3ª Temporada',
      scores: [
        { score: 9, userId: '6b3325f478fce9705889fb81' },
        { score: 9.5, userId: '6b32ab445d470825586ffcb5' },
      ],
      type: 'FILME',
      year: 2019,
      reviewer: ['6b3325f478fce9705889fb81', '6b32ab445d470825586ffcb5'],
      cast: ['Winona Ryder', 'Gaten Matarazzo'],
      urlPodcastEpisode:
        'https://podcasters.spotify.com/pod/show/bussolanerd/episodes/CriticaMais--Ep--01---StrangerThings-3-Temporada-e52h9k',
      urlIdPodcastEpisode: 'c043acf5-d75f-d105-6350-c80ead876f72',
      coverImageUrl,
    };
    mockRepository.update.mockResolvedValue(editable);

    const res = await request(app.getHttpServer())
      .patch('/api/v1/reviews/6b332b6e78fce9705889fba5')
      .send({
        _id: '6b332b6e78fce9705889fba5',
        ...editable,
        createdAt: '2026-12-29T03:39:26.879Z',
        updatedAt: '2026-12-29T03:39:26.879Z',
        __v: 0,
      });

    expect(res.status).toBe(200);
    const [, data] = mockRepository.update.mock.calls[0] as [string, object];
    expect(Object.keys(data).sort()).toEqual(Object.keys(editable).sort());
    expect(data).toEqual(editable);
  });

  it.each([
    { coverImageUrl: 'capa' },
    { type: 'NOVELA' },
    { scores: [{ score: 'nove', userId: 'user-1' }] },
    { unknownField: 'x' },
  ])('should reject invalid update %j', async (body) => {
    const res = await request(app.getHttpServer())
      .patch('/api/v1/reviews/1')
      .send(body);

    expect(res.status).toBe(400);
    expect(mockRepository.update).not.toHaveBeenCalled();
  });
});
