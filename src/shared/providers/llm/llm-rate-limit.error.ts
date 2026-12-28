import { HttpException, HttpStatus } from '@nestjs/common';

// Lançado quando o provedor de LLM responde 429 (limite por minuto ou cota diária).
// O pipeline de scrap usa este tipo para parar a rodada sem marcar o artigo com erro,
// deixando-o pendente para a próxima execução.
export class LlmRateLimitError extends HttpException {
  constructor(detail: string) {
    super(`LLM rate limit: ${detail}`, HttpStatus.TOO_MANY_REQUESTS);
  }
}
