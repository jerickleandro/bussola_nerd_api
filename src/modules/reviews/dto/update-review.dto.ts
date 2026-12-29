import { ApiHideProperty } from '@nestjs/swagger';
import { PartialType } from '@nestjs/mapped-types';
import { Allow } from 'class-validator';
import { CreateReviewDto } from './create-review.dto';

/**
 * Os campos gerados pelo banco são aceitos para permitir reenviar o documento
 * completo devolvido pelo GET, mas o service os descarta antes de salvar.
 */
export class UpdateReviewDto extends PartialType(CreateReviewDto) {
  @ApiHideProperty()
  @Allow()
  _id?: unknown;

  @ApiHideProperty()
  @Allow()
  createdAt?: unknown;

  @ApiHideProperty()
  @Allow()
  updatedAt?: unknown;

  @ApiHideProperty()
  @Allow()
  __v?: unknown;
}
