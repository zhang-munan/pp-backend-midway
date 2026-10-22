import {
  CoolController,
  BaseController,
  CoolUrlTag,
  TagTypes,
  CoolTag,
} from '@cool-midway/core';
import { Inject, Post } from '@midwayjs/core';
import { OrderInfoService } from '../../service/info';

/**
 * 支付回调（微信服务器调用，无需鉴权）
 */
@CoolUrlTag()
@CoolController({
  api: [],
  prefix: '/app/order/notify',
})
export class AppOrderNotifyController extends BaseController {
  @Inject()
  ctx;

  @Inject()
  orderInfoService: OrderInfoService;

  /** 微信要求直接返回 { code, message }，不能包装成通用响应格式 */
  @CoolTag(TagTypes.IGNORE_TOKEN)
  @Post('/wxpay', { summary: '微信支付回调' })
  async wxpay() {
    return await this.orderInfoService.wxpayNotify(this.ctx);
  }

  @CoolTag(TagTypes.IGNORE_TOKEN)
  @Post('/wxpay/refund', { summary: '微信退款回调' })
  async wxpayRefund() {
    return await this.orderInfoService.wxpayRefundNotify(this.ctx);
  }
}
