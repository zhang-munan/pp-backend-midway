import { Job, IJob } from '@midwayjs/cron';
import { ILogger, Inject } from '@midwayjs/core';
import { OrderInfoService } from '../service/info';

/** 每分钟关闭超时未支付的订单，关单前会先向微信查单 */
@Job({ cronTime: '30 * * * * *', start: true })
export class OrderCloseTimeoutJob implements IJob {
  @Inject()
  orderInfoService: OrderInfoService;

  @Inject()
  logger: ILogger;

  async onTick() {
    try {
      await this.orderInfoService.closeTimeoutOrders();
    } catch (e) {
      this.logger.warn(`超时关单任务失败：${e.message}`);
    }
  }
}
