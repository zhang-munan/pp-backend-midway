import { Job, IJob } from '@midwayjs/cron';
import { ILogger, Inject } from '@midwayjs/core';
import { WxNotifyService } from '../service/notify';

/** 每天凌晨同步服务号关注者，按 unionid 关联小程序用户；未配置服务号时直接跳过 */
@Job({ cronTime: '0 30 3 * * *', start: true })
export class MessageFollowerSyncJob implements IJob {
  @Inject()
  wxNotifyService: WxNotifyService;

  @Inject()
  logger: ILogger;

  async onTick() {
    try {
      const synced = await this.wxNotifyService.syncOfficialFollowers();
      if (synced) this.logger.info(`服务号关注者同步 ${synced} 条`);
    } catch (e) {
      this.logger.warn(`服务号关注者同步失败：${e.message}`);
    }
  }
}
