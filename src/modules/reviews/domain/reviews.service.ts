import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { REVIEWS_REPOSITORY } from './interfaces/reviews.repository.interface';
import type { ReviewsRepository } from './interfaces/reviews.repository.interface';
import { USERS_REPOSITORY } from '../../users/domain/interfaces/users.repository.interface';
import type { UsersRepository } from '../../users/domain/interfaces/users.repository.interface';
import { CreateReviewDto } from '../dto/create-review.dto';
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
    return this.reviewsRepository.findAll();
  }

  async findByReviewer(id: string[]) {
    return this.reviewsRepository.findByReviewer(id);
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
    return this.reviewsRepository.create(payload);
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
}
