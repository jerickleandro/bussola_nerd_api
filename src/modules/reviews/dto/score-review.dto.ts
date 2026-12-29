import { ApiHideProperty } from '@nestjs/swagger';
import { Allow, IsNumber, IsString } from 'class-validator';

export class ScoreDto {
  @IsNumber()
  score: number;

  @IsString()
  userId: string;

  /** Devolvido pelo GET; aceito no reenvio do documento, mas nunca é salvo */
  @ApiHideProperty()
  @Allow()
  userName?: unknown;
}
