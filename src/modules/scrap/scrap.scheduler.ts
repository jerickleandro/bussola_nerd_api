import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import { ScrapService } from './scrap.service';

@Injectable()
export class ScrapScheduler {
  private readonly logger = new Logger(ScrapScheduler.name);

  constructor(
    private readonly scrapService: ScrapService,
    private readonly configService: ConfigService,
  ) {}

  // Só roda com SCRAP_CRON_ENABLED=true, para que o ambiente local não
  // gaste créditos de LLM nem publique conteúdo sem querer.
  @Cron('0 */12 * * *', { waitForCompletion: true })
  async handleCron(): Promise<void> {
    if (!this.configService.get<boolean>('scrap.cronEnabled', false)) {
      this.logger.debug('Cron skipped: SCRAP_CRON_ENABLED=false');
      return;
    }
    this.logger.log('Cron triggered: starting scrap pipeline...');
    const articles = await this.scrapService.run();
    this.logger.log(`Cron completed: ${articles.length} articles fetched`);
  }
}
