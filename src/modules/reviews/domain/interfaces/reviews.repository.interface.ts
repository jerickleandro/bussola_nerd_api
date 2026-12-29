import type { Review } from '../../infra/schemas/reviews.schema';

export const REVIEWS_REPOSITORY = 'REVIEWS_REPOSITORY';

export interface ReviewsRepository {
  findAll(): Promise<Review[]>;
  findByReviewer(id: string[]): Promise<Review[]>;
  create(data: any): Promise<any>;
  update(id: string, data: any): Promise<any>;
  delete(id: string): Promise<void>;
}
