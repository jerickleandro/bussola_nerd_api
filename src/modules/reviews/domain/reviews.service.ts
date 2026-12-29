import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { REVIEWS_REPOSITORY } from './interfaces/reviews.repository.interface';
import type { ReviewsRepository } from './interfaces/reviews.repository.interface';
import { USERS_REPOSITORY } from '../../users/domain/interfaces/users.repository.interface';
import type { UsersRepository } from '../../users/domain/interfaces/users.repository.interface';
import { CreateReviewDto } from '../dto/create-review.dto';
import { ScoreDto } from '../dto/score-review.dto';
import type { Review } from '../infra/schemas/reviews.schema';
import { UpdateReviewDto } from '../dto/update-review.dto';
import { UsersService } from '../../users/domain/users.service';

@Injectable()
export class ReviewsService {
  constructor(
    @Inject(REVIEWS_REPOSITORY)
    private readonly reviewsRepository: ReviewsRepository,
    private readonly usersService: UsersService,
  ) {}
  async findAll() {
    return this.withScoreUserNames(await this.reviewsRepository.findAll());
  }

  async findByReviewer(id: string[]) {
    return this.withScoreUserNames(
      await this.reviewsRepository.findByReviewer(id),
    );
  }

  async create(payload: CreateReviewDto) {
    for (const score of payload.scores) {
      const userId = score.userId.toString();
      const user = await this.usersService.findById(userId);
      if (!user) {
        throw new NotFoundException(`User with id ${userId} not found`);
      }
    }
    for (const userId of payload.reviewer) {
      const user = await this.usersService.findById(userId);
      if (!user) {
        throw new NotFoundException(`User with id ${userId} not found`);
      }
    }
    return this.reviewsRepository.create({
      ...payload,
      scores: this.toStoredScores(payload.scores),
    });
  }

  async update(id: string, dto: UpdateReviewDto) {
    // Campos controlados pelo banco nunca são atualizados pelo cliente
    const payload = { ...dto };
    delete payload._id;
    delete payload.createdAt;
    delete payload.updatedAt;
    delete payload.__v;

    if (payload.reviewer) {
      for (const userId of payload.reviewer) {
        const user = await this.usersService.findById(userId);
        if (!user) {
          throw new NotFoundException(`User with id ${userId} not found`);
        }
      }
    }
    if (payload.scores) {
      payload.scores = this.toStoredScores(payload.scores);
      for (const score of payload.scores) {
        const userId = score.userId.toString();
        const user = await this.usersService.findById(userId);
        if (!user) {
          throw new NotFoundException(`User with id ${userId} not found`);
        }
      }
    }
    return this.reviewsRepository.update(id, payload);
  }

  async delete(id: string) {
    return this.reviewsRepository.delete(id);
  }

  /** Descarta o userName, que é resolvido na leitura e não fica no banco */
  private toStoredScores(scores: ScoreDto[]): ScoreDto[] {
    return scores.map(({ score, userId }) => ({ score, userId }));
  }

  /** Inclui em cada nota o nome atual do usuário (null se ele não existir) */
  private async withScoreUserNames(reviews: Review[]) {
    const ids = new Set(
      reviews.flatMap((review) =>
        (review.scores ?? []).map((score) => score.userId),
      ),
    );
    if (ids.size === 0) return reviews;

    const users = await this.usersService.findNamesByIds([...ids]);
    const names = new Map(users.map((user) => [user.id, user.name]));

    return reviews.map((review) => ({
      ...review,
      scores: (review.scores ?? []).map((score) => ({
        ...score,
        userName: names.get(score.userId) ?? null,
      })),
    }));
  }
}
