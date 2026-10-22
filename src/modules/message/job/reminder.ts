import { Job, IJob } from '@midwayjs/cron';
import { ILogger, Inject } from '@midwayjs/core';
import { ReminderService } from '../service/reminder';

/**
 * 每 15 分钟：按用户设定时间生成当天提醒（错过的时间点会补发），并处理用药按顿提醒
 */
@Job({ cronTime: '0 */15 * * * *', start: true })
export class MessageReminderJob implements IJob {
  @Inject()
  reminderService: ReminderService;

  @Inject()
  logger: ILogger;

  private running = false;

  async onTick() {
    if (this.running) return;
    this.running = true;
    try {
      await this.reminderService.runDaily();
    } catch (e) {
      this.logger.warn(`每日提醒任务失败：${e.message}`);
    }
    try {
      await this.reminderService.runMedication();
    } catch (e) {
      this.logger.warn(`用药提醒任务失败：${e.message}`);
    } finally {
      this.running = false;
    }
  }
}
