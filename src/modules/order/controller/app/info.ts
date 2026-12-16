import { CoolController, BaseController } from '@cool-midway/core';
import { Body, Get, Inject, Post, Query } from '@midwayjs/core';
import { OrderInfoService } from '../../service/info';
import { Utils } from '../../../../comm/utils';

/**
 * 订单-App端
 */
@CoolController({
  api: [],
  prefix: '/app/order/info',
})
export class AppOrderInfoController extends BaseController {
  @Inject()
  ctx;

  @Inject()
  orderInfoService: OrderInfoService;

  @Inject()
  utils: Utils;

  @Post('/create', { summary: '创建会员订单' })
  async create(
    @Body('productId') productId: number,
    @Body('platform') platform: string,
    @Body('version') version?: string
  ) {
    const ip = String((await this.utils.getReqIP(this.ctx)) || '');
    return this.ok(
      await this.orderInfoService.createOrder(this.ctx.user.id, {
        productId,
        version,
        platform,
        clientIp: ip.split(',')[0].trim().slice(0, 45) || null,
      })
    );
  }

  /**
   * @param payMethod 1 微信支付 2 模拟支付（仅开发环境）
   * @param code 本次 uni.login 的 code，用于确定支付者 openid
   */
  @Post('/pay', { summary: '发起支付' })
  async pay(
    @Body('orderId') orderId: number,
    @Body('payMethod') payMethod: number,
    @Body('code') code?: string
  ) {
    return this.ok(
      await this.orderInfoService.pay(
        this.ctx.user.id,
        orderId,
        Number(payMethod),
        this.ctx,
        { code }
      )
    );
  }

  @Get('/status', { summary: '查询支付状态' })
  async status(@Query('orderId') orderId: number) {
    return this.ok(await this.orderInfoService.queryStatus(this.ctx.user.id, orderId));
  }

  @Get('/detail', { summary: '订单详情' })
  async detail(@Query('id') id: number) {
    return this.ok(await this.orderInfoService.orderDetail(this.ctx.user.id, id));
  }

  @Post('/applyRefund', { summary: '申请退款' })
  async applyRefund(@Body('orderId') orderId: number, @Body('reason') reason: string) {
    return this.ok(
      await this.orderInfoService.applyRefund(this.ctx.user.id, orderId, reason)
    );
  }

  @Get('/orderList', { summary: '我的订单' })
  async orderList(@Query('page') page: number, @Query('size') size: number) {
    return this.ok(
      await this.orderInfoService.orderList(this.ctx.user.id, { page, size })
    );
  }
}
