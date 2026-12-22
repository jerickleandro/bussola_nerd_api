import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { ScrapScheduler } from './scrap.scheduler';
import { ScrapService } from './scrap.service';

describe('ScrapScheduler', () => {
  const scrapService = { run: jest.fn() };

  async function createScheduler(cronEnabled: boolean) {
    const moduleRef = await Test.createTestingModule({
      providers: [
        ScrapScheduler,
        { provide: ScrapService, useValue: scrapService },
        {
          provide: ConfigService,
          useValue: {
            get: (key: string, fallback?: unknown) =>
              key === 'scrap.cronEnabled' ? cronEnabled : fallback,
          },
        },
      ],
    }).compile();
    return moduleRef.get(ScrapScheduler);
  }

  beforeEach(() => jest.clearAllMocks());

  it('não roda o pipeline quando SCRAP_CRON_ENABLED=false', async () => {
    const scheduler = await createScheduler(false);
    await scheduler.handleCron();
    expect(scrapService.run).not.toHaveBeenCalled();
  });

  it('roda o pipeline quando SCRAP_CRON_ENABLED=true', async () => {
    scrapService.run.mockResolvedValue([{}, {}]);
    const scheduler = await createScheduler(true);
    await scheduler.handleCron();
    expect(scrapService.run).toHaveBeenCalledTimes(1);
  });
});
