import { BaseService, CoolCommException } from '@cool-midway/core';
import { Config, Inject, Provide } from '@midwayjs/core';
import { InjectEntityModel } from '@midwayjs/typeorm';
import { EntityManager, Equal, In, IsNull, LessThan, Not, Repository } from 'typeorm';
import * as crypto from 'crypto';
import * as moment from 'moment';
import { OrderInfoEntity } from '../entity/info';
import { ProductInfoEntity } from '../entity/product';
import { PACK, PACK_ORDER } from '../../member/service/storage';
import { ProductInfoService, capacity, version } from './product';
import { wechatNotification, wechatPayClient } from './wechat';
import { PluginService } from '../../plugin/service/info';
import { UserWxService } from '../../user/service/wx';
import {
  MEMBER_LOG_TYPE,
  MemberChange,
  MemberService,
  PLAN_TYPE,
} from '../../member/service/info';
import { MessageService } from '../../message/service/info';
import { now } from '../../../comm/date';

/** 支付方式 */
export const PAY_METHOD = {
  WECHAT: 1,
  MOCK: 2,
};

/** 订单状态 */
export const ORDER_STATUS = {
  PENDING: 0,
  PAID: 1,
  REFUNDED: 2,
  CLOSED: 3,
};

/** 退款状态 */
export const REFUND_STATUS = {
  NONE: 0,
  PENDING: 1,
  REFUNDED: 2,
  REJECTED: 3,
  PROCESSING: 4,
  FAILED: 5,
};

/**
 * 订单信息
 */
@Provide()
export class OrderInfoService extends BaseService {
  @InjectEntityModel(OrderInfoEntity)
  orderInfoEntity: Repository<OrderInfoEntity>;

  @InjectEntityModel(ProductInfoEntity)
  productInfoEntity: Repository<ProductInfoEntity>;

  @Inject()
  productInfoService: ProductInfoService;

  @Inject()
  memberService: MemberService;

  @Inject()
  pluginService: PluginService;

  @Inject()
  userWxService: UserWxService;

  @Inject()
  messageService: MessageService;

  @Config('module.order.timeoutMinutes')
  timeoutMinutes: number;

  /** 订单相关的站内通知，失败不影响订单流程 */
  private async notify(userId: number, title: string, content: string, dedupeKey?: string) {
    try {
      await this.messageService.system(userId, title, content, {
        category: 'order',
        page: '/package-user/orders',
        dedupeKey,
      });
    } catch (e) {
      // ignore
    }
  }

  /**
   * 创建会员订单。价格一律以服务端套餐为准
   */
  async createOrder(
    userId: number,
    params: { productId: number; version?: string; platform?: string; clientIp?: string }
  ) {
    const platform = String(params.platform || '').toLowerCase().slice(0, 20) || null;
    const product = await this.productInfoEntity.findOneBy({
      id: Equal(params.productId),
      status: Equal(1),
    });
    if (!product) throw new CoolCommException('套餐不存在或已下架');

    const member = await this.memberService.status(userId);
    const isPack = product.planType === PACK;
    if (![PLAN_TYPE.MONTH, PLAN_TYPE.YEAR, PLAN_TYPE.LIFETIME, PACK].includes(product.planType))
      throw new CoolCommException('商品类型无效');
    if (member.isLifetime && !isPack) {
      throw new CoolCommException('你已是终身会员，无需再次购买');
    }
    const quote = this.productInfoService.quote(product, member.firstYearUsed);
    if (quote.payAmount <= 0) throw new CoolCommException('套餐价格未配置');

    const storageMB = capacity(product),
      spec = version(product, quote.payAmount);
    if (
      !Number.isSafeInteger(storageMB) ||
      storageMB < 1 ||
      (product.planType !== 2 && !(product.durationDays >= 1 && product.durationDays <= 36500))
    )
      throw new CoolCommException('商品规格未配置');
    if ((params.version || isPack) && params.version !== spec)
      throw new CoolCommException('价格或容量已变更，请返回重新确认');
    // 复用未超时的同款待支付订单，避免反复下单
    const pending = await this.orderInfoEntity.findOne({
      where: {
        userId: Equal(userId),
        productId: Equal(product.id),
        status: Equal(ORDER_STATUS.PENDING),
        payAmount: Equal(quote.payAmount),
      },
      order: { id: 'DESC' },
    });
    if (pending && !this.isExpired(pending) && this.normalizePayParams(pending.payParams).version === spec)
      return pending;

    const originalPrice = Math.max(
      Number(product.originalPrice) || 0,
      Number(product.sellPrice)
    );
    return this.orderInfoEntity.save(
      this.orderInfoEntity.create({
        userId,
        orderNo: await this.generateOrderNo(),
        orderType: isPack ? PACK_ORDER : 0,
        productId: product.id,
        productName: product.name,
        quantity: 1,
        originalPrice,
        discountAmount: Math.max(0, originalPrice - quote.payAmount),
        payAmount: quote.payAmount,
        status: ORDER_STATUS.PENDING,
        payParams: {
          storageMB,
          version: spec,
          planType: product.planType,
          durationDays: product.durationDays,
          firstYear: quote.firstYear,
        },
        platform,
        clientIp: params.clientIp || null,
      })
    );
  }

  /**
   * 发起支付
   */
  async pay(
    userId: number,
    orderId: number,
    payMethod: number,
    ctx?: any,
    params: { code?: string } = {}
  ) {
    const order = await this.orderInfoEntity.findOneBy({
      id: Equal(orderId),
      userId: Equal(userId),
    });
    if (!order) throw new CoolCommException('订单不存在');
    if (order.status !== ORDER_STATUS.PENDING) {
      throw new CoolCommException('订单状态不可支付');
    }
    if (this.isExpired(order)) {
      await this.closeOrder(order, '超时未支付');
      throw new CoolCommException('订单已超时关闭，请重新下单');
    }

    if (payMethod === PAY_METHOD.WECHAT) {
      const result = await this.payByWechat(order, userId, ctx, params);
      await this.orderInfoEntity.update(order.id, { payMethod });
      return result;
    }
    if (payMethod === PAY_METHOD.MOCK) {
      if (!this.isDevMode()) {
        throw new CoolCommException('模拟支付仅开发模式可用');
      }
      await this.orderInfoEntity.update(order.id, { payMethod });
      await this.markOrderPaid(order, `MOCK_${order.orderNo}`);
      return { orderId: order.id, orderNo: order.orderNo, paid: true };
    }
    throw new CoolCommException('暂不支持该支付方式');
  }

  isExpired(order: OrderInfoEntity) {
    return moment(order.createTime as any, 'YYYY-MM-DD HH:mm:ss')
      .add(this.timeoutMinutes, 'minutes')
      .isBefore(moment());
  }

  private isDevMode() {
    return [process.env.NODE_ENV, process.env.MIDWAY_SERVER_ENV].some(env =>
      ['local', 'development', 'unittest'].includes(env || '')
    );
  }

  /** MY + 年月日时分秒 + 4 位随机数，重复时重试 */
  private async generateOrderNo(): Promise<string> {
    for (let attempt = 0; attempt < 10; attempt++) {
      const suffix = crypto.randomInt(0, 10000).toString().padStart(4, '0');
      const orderNo = `MY${now().format('YYYYMMDDHHmmss')}${suffix}`;
      const existing = await this.orderInfoEntity.countBy({
        orderNo: Equal(orderNo),
      });
      if (!existing) return orderNo;
    }
    throw new CoolCommException('订单编号生成失败，请重试');
  }

  private async getWechatPlugin() {
    try {
      return await this.pluginService.getInstance('pay-wx');
    } catch (e) {
      throw new CoolCommException('微信支付暂未开通，请稍后再试');
    }
  }

  /**
   * 小程序 JSAPI 支付
   */
  private async payByWechat(
    order: OrderInfoEntity,
    userId: number,
    ctx?: any,
    params: { code?: string } = {}
  ) {
    const plugin: any = await this.getWechatPlugin();
    const config = await plugin.getConfig();
    const wxpay = await wechatPayClient(plugin, config);
    if (!/^https:\/\//i.test(config.notify_url || '')) {
      throw new CoolCommException('微信支付回调地址未配置，请联系管理员');
    }
    const openid = await this.getWechatJsapiOpenid(userId, params.code);
    const expireAt = moment(order.createTime as any, 'YYYY-MM-DD HH:mm:ss')
      .add(this.timeoutMinutes, 'minutes')
      .format('YYYY-MM-DDTHH:mm:ssZ');

    const result = await wxpay.transactions_jsapi({
      appid: config.appid,
      mchid: config.mchid,
      description: order.productName,
      out_trade_no: order.orderNo,
      time_expire: expireAt,
      notify_url: config.notify_url,
      amount: { total: Number(order.payAmount), currency: 'CNY' },
      payer: { openid },
    });

    // wechatpay-node-v3 的 transactions_jsapi 已返回签好名的调起参数，不能再按 prepay_id 重新拼接
    const jsapi = this.unwrapWechatPayResult(result);
    const base = {
      orderId: order.id,
      orderNo: order.orderNo,
      payAmount: order.payAmount,
    };
    if (this.isValidWechatJsapiParams(jsapi)) {
      return {
        ...base,
        timeStamp: String(jsapi.timeStamp),
        nonceStr: jsapi.nonceStr,
        package: jsapi.package,
        signType: jsapi.signType || 'RSA',
        paySign: jsapi.paySign,
      };
    }

    // 兼容仅返回 prepay_id 的旧版 SDK
    const prepayId = jsapi.prepay_id;
    if (!prepayId) {
      throw new CoolCommException('微信预支付返回参数不完整');
    }
    const packageStr = `prepay_id=${prepayId}`;
    return {
      ...base,
      ...(await this.createWechatPaySign(config, plugin, packageStr)),
      package: packageStr,
    };
  }

  private unwrapWechatPayResult(result: any) {
    if (!result || typeof result !== 'object') return {};
    return result.data || result.body || result;
  }

  private isValidWechatJsapiParams(params: any) {
    return Boolean(
      params?.timeStamp &&
        params?.nonceStr &&
        params?.paySign &&
        typeof params?.package === 'string' &&
        /^prepay_id=.+/.test(params.package) &&
        !params.package.includes('undefined') &&
        !params.package.includes('null')
    );
  }

  /**
   * 支付者必须是当前微信用户：优先用本次 wx.login 的 code 换 openid，其次用登录时绑定的 openid
   */
  private async getWechatJsapiOpenid(userId: number, code?: string) {
    if (code) {
      const session: any = await this.userWxService.miniSession(code);
      if (session?.openid && !session.errcode) return session.openid;
    }
    const openid = await this.userWxService.getOpenid(userId, 0);
    if (!openid) {
      throw new CoolCommException('未获取到微信身份，请重新进入小程序后再支付');
    }
    return openid;
  }

  private async createWechatPaySign(config: any, plugin: any, packageStr: string) {
    const timeStamp = Math.floor(Date.now() / 1000).toString();
    const nonceStr = crypto.randomBytes(16).toString('hex');
    const signStr = `${config.appid}\n${timeStamp}\n${nonceStr}\n${packageStr}\n`;
    let privateKey = config.privateKey;
    if (!privateKey?.includes?.('BEGIN') && plugin.getBuffer && privateKey) {
      privateKey = (await plugin.getBuffer(privateKey)).toString();
    }
    const paySign = crypto
      .createSign('RSA-SHA256')
      .update(signStr)
      .sign(privateKey, 'base64');
    return { timeStamp, nonceStr, signType: 'RSA', paySign };
  }

  /**
   * 微信支付异步通知。必须原样返回 { code, message }
   */
  async wxpayNotify(ctx: any) {
    let plugin: any;
    try {
      plugin = await this.pluginService.getInstance('pay-wx');
    } catch (e) {
      ctx.status = 500;
      return { code: 'FAIL', message: '插件未配置' };
    }

    let notifyData: any;
    try {
      notifyData = await wechatNotification(plugin, ctx, await plugin.getConfig());
    } catch (e) {
      notifyData = null;
    }
    if (!notifyData) {
      ctx.status = 400;
      return { code: 'FAIL', message: '签名验证失败' };
    }

    if (notifyData.trade_state !== 'SUCCESS') {
      return { code: 'SUCCESS', message: '处理成功' };
    }

    const order = await this.orderInfoEntity.findOneBy({
      orderNo: Equal(notifyData.out_trade_no),
    });
    if (!order) {
      return { code: 'SUCCESS', message: '订单不存在' };
    }
    // 已关闭的订单仍可能在关单前完成付款，钱已到账就必须发放权益
    if (![ORDER_STATUS.PENDING, ORDER_STATUS.CLOSED].includes(order.status)) {
      return { code: 'SUCCESS', message: '已处理' };
    }
    if (!this.isMatchingWechatPayment(order, notifyData)) {
      ctx.status = 400;
      return { code: 'FAIL', message: '订单信息校验失败' };
    }

    try {
      await this.markOrderPaid(
        order,
        notifyData.transaction_id,
        this.parseWechatSuccessTime(notifyData.success_time)
      );
    } catch (e) {
      ctx.status = 500;
      return { code: 'FAIL', message: '处理失败' };
    }
    return { code: 'SUCCESS', message: '处理成功' };
  }

  /** 微信退款结果异步通知 */
  async wxpayRefundNotify(ctx: any) {
    let plugin: any;
    let config: any;
    try {
      plugin = await this.pluginService.getInstance('pay-wx');
      config = await plugin.getConfig();
    } catch (e) {
      ctx.status = 500;
      return { code: 'FAIL', message: '插件未配置' };
    }

    let notifyData: any;
    try {
      notifyData = await wechatNotification(plugin, ctx, config);
    } catch (e) {
      notifyData = null;
    }
    if (!notifyData) {
      ctx.status = 400;
      return { code: 'FAIL', message: '签名验证失败' };
    }

    const refundNo = notifyData.out_refund_no;
    const refundStatus = notifyData.refund_status || notifyData.status;
    if (!refundNo || !refundStatus) {
      ctx.status = 400;
      return { code: 'FAIL', message: '退款通知参数不完整' };
    }

    const order = await this.orderInfoEntity.findOneBy({
      refundNo: Equal(refundNo),
    });
    if (!order) {
      return { code: 'SUCCESS', message: '退款单不存在' };
    }
    const refund = { ...notifyData, status: refundStatus };
    if (!this.isMatchingWechatRefund(order, refund, config?.mchid)) {
      ctx.status = 400;
      return { code: 'FAIL', message: '退款信息校验失败' };
    }

    try {
      await this.applyWechatRefundResult(order, refund);
      return { code: 'SUCCESS', message: '处理成功' };
    } catch (error) {
      ctx.status = 500;
      return { code: 'FAIL', message: this.getRefundErrorMessage(error) };
    }
  }

  /** 主动查询微信订单 */
  private async queryWechatTrade(order: OrderInfoEntity) {
    const plugin: any = await this.getWechatPlugin();
    const wxpay = await wechatPayClient(plugin);
    return this.unwrapWechatPayResult(
      await wxpay.query({ out_trade_no: order.orderNo })
    );
  }

  /**
   * 主动查单补偿回调延迟或丢失
   */
  private async reconcileWechatOrder(order: OrderInfoEntity) {
    if (
      order.status !== ORDER_STATUS.PENDING ||
      order.payMethod !== PAY_METHOD.WECHAT
    ) {
      return false;
    }
    try {
      const trade = await this.queryWechatTrade(order);
      if (
        trade?.trade_state !== 'SUCCESS' ||
        !this.isMatchingWechatPayment(order, trade)
      ) {
        return false;
      }
      return await this.markOrderPaid(
        order,
        trade.transaction_id,
        this.parseWechatSuccessTime(trade.success_time)
      );
    } catch (e) {
      // 查单失败不影响用户查看本地订单，下次轮询继续补偿
      return false;
    }
  }

  private isMatchingWechatPayment(order: OrderInfoEntity, trade: any) {
    if (!trade?.transaction_id || trade.out_trade_no !== order.orderNo) {
      return false;
    }
    const total = trade.amount?.total;
    return total !== undefined && Number(total) === Number(order.payAmount);
  }

  private parseWechatSuccessTime(successTime?: string) {
    if (!successTime) return new Date();
    const value = new Date(successTime);
    return Number.isNaN(value.getTime()) ? new Date() : value;
  }

  /**
   * 订单入账与会员发放在同一事务内完成；按状态条件更新保证回调与查单并发时只入账一次
   */
  async markOrderPaid(order: OrderInfoEntity, tradeNo: string, payTime = new Date()) {
    const paid = await this.orderInfoEntity.manager.transaction(async manager => {
      const result = await manager.update(
        OrderInfoEntity,
        {
          id: order.id,
          status: In([ORDER_STATUS.PENDING, ORDER_STATUS.CLOSED]),
        },
        { status: ORDER_STATUS.PAID, payTime, tradeNo }
      );
      if (!result.affected) return false;
      // 扩容以已支付的订单快照为唯一权益来源，退款后自动退出计算。
      if (order.orderType !== PACK_ORDER)
        await this.memberService.grant(order.userId, this.memberChange(order, MEMBER_LOG_TYPE.BUY), manager);
      return true;
    });
    if (paid) {
      order.status = ORDER_STATUS.PAID;
      order.payTime = payTime;
      order.tradeNo = tradeNo;
      await this.notify(
        order.userId,
        order.orderType === PACK_ORDER ? '账号空间已扩容' : '毛与叶 Plus 已开通',
        `${order.productName}已生效，感谢你的支持。`,
        `order-paid:${order.id}`
      );
    }
    return paid;
  }

  private memberChange(order: OrderInfoEntity, type: number): MemberChange {
    const snapshot = this.normalizePayParams(order.payParams);
    return {
      type,
      planType: Number(snapshot.planType),
      storageMB: Number(snapshot.storageMB),
      days: Number(snapshot.durationDays) || 0,
      lifetime: Number(snapshot.planType) === PLAN_TYPE.LIFETIME,
      firstYear: !!snapshot.firstYear,
      orderId: order.id,
    };
  }

  private normalizePayParams(payParams: any) {
    if (!payParams) return {};
    if (typeof payParams === 'string') {
      try {
        return JSON.parse(payParams);
      } catch (e) {
        return {};
      }
    }
    return payParams;
  }

  /**
   * 关闭待支付订单。微信侧已付款则改为入账；否则先调微信关单，避免关单后仍能付款
   */
  async closeOrder(order: OrderInfoEntity, reason = '超时未支付') {
    if (order.status !== ORDER_STATUS.PENDING) return false;
    if (order.payMethod === PAY_METHOD.WECHAT) {
      let trade: any;
      try {
        trade = await this.queryWechatTrade(order);
      } catch (e) {
        // 查单失败时保留订单，等下次任务重试；超过一天仍查不到才直接关闭
        const stale = moment(order.createTime as any, 'YYYY-MM-DD HH:mm:ss')
          .add(1, 'day')
          .isBefore(moment());
        if (!stale) return false;
      }
      if (trade?.trade_state === 'SUCCESS' && this.isMatchingWechatPayment(order, trade)) {
        await this.markOrderPaid(
          order,
          trade.transaction_id,
          this.parseWechatSuccessTime(trade.success_time)
        );
        return false;
      }
      try {
        const plugin: any = await this.getWechatPlugin();
        const wxpay = await wechatPayClient(plugin);
        await wxpay.close(order.orderNo);
      } catch (e) {
        // 微信侧订单不存在或已关闭
      }
    }
    const result = await this.orderInfoEntity.update(
      { id: order.id, status: ORDER_STATUS.PENDING },
      { status: ORDER_STATUS.CLOSED, remark: reason }
    );
    return !!result.affected;
  }

  /** 批量关闭超时订单 */
  async closeTimeoutOrders(limit = 50) {
    const deadline = moment()
      .subtract(this.timeoutMinutes, 'minutes')
      .format('YYYY-MM-DD HH:mm:ss');
    const orders = await this.orderInfoEntity.find({
      where: {
        status: Equal(ORDER_STATUS.PENDING),
        createTime: LessThan(deadline as any),
      },
      order: { id: 'ASC' },
      take: limit,
    });
    let closed = 0;
    for (const order of orders) {
      if (await this.closeOrder(order)) closed += 1;
    }
    return { checked: orders.length, closed };
  }

  /**
   * 查询订单状态（前端支付后轮询）
   */
  async queryStatus(userId: number, orderId: number) {
    const order = await this.orderInfoEntity.findOneBy({
      id: Equal(orderId),
      userId: Equal(userId),
    });
    if (!order) throw new CoolCommException('订单不存在');
    if (await this.reconcileWechatOrder(order)) {
      return this.orderInfoEntity.findOneBy({ id: Equal(orderId) });
    }
    return order;
  }

  /**
   * 订单详情
   */
  async orderDetail(userId: number, orderId: number) {
    const order = await this.orderInfoEntity.findOneBy({
      id: Equal(orderId),
      userId: Equal(userId),
    });
    if (!order) throw new CoolCommException('订单不存在');
    if (await this.reconcileWechatRefund(order)) {
      return this.orderInfoEntity.findOneBy({ id: Equal(orderId) });
    }
    return order;
  }

  /**
   * 用户提交全额退款申请
   */
  async applyRefund(userId: number, orderId: number, reason: string) {
    const refundReason = (reason || '').trim();
    if (refundReason.length < 5 || refundReason.length > 200) {
      throw new CoolCommException('退款原因需填写5-200个字');
    }
    const order = await this.orderInfoEntity.findOneBy({
      id: Equal(orderId),
      userId: Equal(userId),
    });
    if (!order) throw new CoolCommException('订单不存在');
    if (order.status !== ORDER_STATUS.PAID || Number(order.payAmount) <= 0) {
      throw new CoolCommException('当前订单不可申请退款');
    }
    if (
      ![REFUND_STATUS.NONE, REFUND_STATUS.REJECTED].includes(
        Number(order.refundStatus || 0)
      )
    ) {
      throw new CoolCommException('该订单已有退款申请，请勿重复提交');
    }

    const result = await this.orderInfoEntity
      .createQueryBuilder()
      .update(OrderInfoEntity)
      .set({
        refundStatus: REFUND_STATUS.PENDING,
        refundReason,
        refundApplyTime: new Date(),
        refundAuditTime: null,
        refundAuditUserId: null,
        refundRejectReason: null,
      })
      .where('id = :id AND userId = :userId AND status = :status', {
        id: orderId,
        userId,
        status: ORDER_STATUS.PAID,
      })
      .andWhere('refundStatus IN (:...statuses)', {
        statuses: [REFUND_STATUS.NONE, REFUND_STATUS.REJECTED],
      })
      .execute();
    if (!result.affected) {
      throw new CoolCommException('订单状态已变化，请刷新后重试');
    }
    return this.orderDetail(userId, orderId);
  }

  /**
   * 后台审批退款。拒绝直接结束；通过后按原支付渠道退款
   */
  async auditRefund(
    orderId: number,
    approved: boolean,
    remark: string,
    adminUserId: number
  ) {
    const order = await this.orderInfoEntity.findOneBy({ id: Equal(orderId) });
    if (!order) throw new CoolCommException('订单不存在');
    if (order.refundStatus !== REFUND_STATUS.PENDING) {
      throw new CoolCommException('该退款申请已处理，请刷新后重试');
    }

    if (!approved) {
      const rejectReason = (remark || '').trim();
      if (!rejectReason) throw new CoolCommException('请填写拒绝原因');
      const result = await this.orderInfoEntity.update(
        { id: orderId, refundStatus: REFUND_STATUS.PENDING },
        {
          refundStatus: REFUND_STATUS.REJECTED,
          refundAuditTime: new Date(),
          refundAuditUserId: adminUserId,
          refundRejectReason: rejectReason.slice(0, 200),
        }
      );
      if (!result.affected) {
        throw new CoolCommException('该退款申请已被其他管理员处理');
      }
      await this.notify(
        order.userId,
        '退款申请未通过',
        `订单 ${order.orderNo}：${rejectReason.slice(0, 200)}`
      );
      return;
    }

    const refundNo = order.refundNo || `RF${order.orderNo}`;
    const claimed = await this.orderInfoEntity.update(
      { id: orderId, refundStatus: REFUND_STATUS.PENDING },
      {
        refundStatus: REFUND_STATUS.PROCESSING,
        refundAuditTime: new Date(),
        refundAuditUserId: adminUserId,
        refundRejectReason: null,
        refundNo,
      }
    );
    if (!claimed.affected) {
      throw new CoolCommException('该退款申请已被其他管理员处理');
    }

    try {
      if (order.payMethod === PAY_METHOD.WECHAT) {
        order.refundNo = refundNo;
        const result = await this.refundByWechat(order, refundNo);
        await this.applyWechatRefundResult(order, this.unwrapWechatPayResult(result));
      } else if (order.payMethod === PAY_METHOD.MOCK) {
        await this.finishRefund(orderId);
      } else {
        throw new CoolCommException('该支付方式暂不支持自动退款');
      }
    } catch (error) {
      await this.orderInfoEntity.update(
        { id: orderId, refundStatus: REFUND_STATUS.PROCESSING },
        {
          refundStatus: REFUND_STATUS.FAILED,
          refundRejectReason: this.getRefundErrorMessage(error),
        }
      );
      throw error;
    }
  }

  /** 同步微信退款状态 */
  async syncRefund(orderId: number) {
    const order = await this.orderInfoEntity.findOneBy({ id: Equal(orderId) });
    if (!order) throw new CoolCommException('订单不存在');
    if (
      order.payMethod !== PAY_METHOD.WECHAT ||
      ![REFUND_STATUS.PROCESSING, REFUND_STATUS.FAILED].includes(order.refundStatus) ||
      !order.refundNo
    ) {
      throw new CoolCommException('当前订单无需同步退款状态');
    }
    const plugin: any = await this.getWechatPlugin();
    const wxpay = await wechatPayClient(plugin);
    const result = await wxpay.find_refunds(order.refundNo);
    await this.applyWechatRefundResult(order, this.unwrapWechatPayResult(result));
    return this.orderInfoEntity.findOneBy({ id: Equal(orderId) });
  }

  /** 定时补查处理中的退款 */
  async reconcileProcessingWechatRefunds(limit = 50) {
    const orders = await this.orderInfoEntity.find({
      where: {
        payMethod: Equal(PAY_METHOD.WECHAT),
        refundStatus: Equal(REFUND_STATUS.PROCESSING),
        refundNo: Not(IsNull()),
      },
      // 每次同步都会刷新 updateTime，按最早更新排序可让超出单批上限的订单轮转到
      order: { updateTime: 'ASC', id: 'ASC' },
      take: Math.min(100, Math.max(1, Number(limit) || 50)),
    });
    const result = { checked: orders.length, synced: 0, failed: 0 };
    for (const order of orders) {
      try {
        await this.syncRefund(order.id);
        result.synced += 1;
      } catch (e) {
        result.failed += 1;
      }
    }
    return result;
  }

  private async reconcileWechatRefund(order: OrderInfoEntity) {
    if (
      order.payMethod !== PAY_METHOD.WECHAT ||
      order.refundStatus !== REFUND_STATUS.PROCESSING ||
      !order.refundNo
    ) {
      return false;
    }
    try {
      await this.syncRefund(order.id);
      return true;
    } catch (e) {
      return false;
    }
  }

  /** 使用相同商户退款单号幂等重试失败的微信退款 */
  async retryRefund(orderId: number) {
    const order = await this.orderInfoEntity.findOneBy({ id: Equal(orderId) });
    if (
      !order ||
      order.payMethod !== PAY_METHOD.WECHAT ||
      order.refundStatus !== REFUND_STATUS.FAILED ||
      !order.refundNo
    ) {
      throw new CoolCommException('当前订单不可重试退款');
    }
    const claimed = await this.orderInfoEntity.update(
      { id: orderId, refundStatus: REFUND_STATUS.FAILED },
      { refundStatus: REFUND_STATUS.PROCESSING, refundRejectReason: null }
    );
    if (!claimed.affected) {
      throw new CoolCommException('退款状态已变化，请刷新后重试');
    }
    try {
      const result = await this.refundByWechat(order, order.refundNo);
      await this.applyWechatRefundResult(order, this.unwrapWechatPayResult(result));
    } catch (error) {
      await this.orderInfoEntity.update(
        { id: orderId, refundStatus: REFUND_STATUS.PROCESSING },
        {
          refundStatus: REFUND_STATUS.FAILED,
          refundRejectReason: this.getRefundErrorMessage(error),
        }
      );
      throw error;
    }
    return this.orderInfoEntity.findOneBy({ id: Equal(orderId) });
  }

  private async refundByWechat(order: OrderInfoEntity, refundNo: string) {
    const plugin: any = await this.getWechatPlugin();
    const config = await plugin.getConfig();
    const wxpay = await wechatPayClient(plugin, config);
    return wxpay.refunds({
      out_trade_no: order.orderNo,
      out_refund_no: refundNo,
      reason: order.refundReason,
      notify_url: this.getWechatRefundNotifyUrl(config),
      amount: {
        refund: Number(order.payAmount),
        total: Number(order.payAmount),
        currency: 'CNY',
      },
    });
  }

  private getWechatRefundNotifyUrl(config: any) {
    const explicit = config?.refund_notify_url || config?.refundNotifyUrl;
    if (explicit) return String(explicit);
    const paymentNotifyUrl = String(config?.notify_url || '').trim();
    if (!paymentNotifyUrl) {
      throw new CoolCommException('微信退款回调地址未配置');
    }
    try {
      const url = new URL(paymentNotifyUrl);
      url.pathname = `${url.pathname.replace(/\/$/, '')}/refund`;
      url.search = '';
      url.hash = '';
      return url.toString();
    } catch (error) {
      throw new CoolCommException('微信支付回调地址格式不正确');
    }
  }

  private isMatchingWechatRefund(
    order: OrderInfoEntity,
    refund: any,
    expectedMchid?: string
  ) {
    if (!refund?.status || refund.out_refund_no !== order.refundNo) return false;
    if (refund.out_trade_no && refund.out_trade_no !== order.orderNo) return false;
    if (expectedMchid && refund.mchid && refund.mchid !== expectedMchid) {
      return false;
    }
    const refundAmount = refund.amount?.refund;
    if (
      refundAmount !== undefined &&
      Number(refundAmount) !== Number(order.payAmount)
    ) {
      return false;
    }
    return true;
  }

  private async applyWechatRefundResult(order: OrderInfoEntity, refund: any) {
    if (!this.isMatchingWechatRefund(order, refund)) {
      throw new CoolCommException('微信退款结果与订单不匹配');
    }
    if (refund.status === 'SUCCESS') {
      await this.finishRefund(order.id);
      return;
    }
    if (refund.status === 'PROCESSING') {
      await this.orderInfoEntity.update(
        { id: order.id, refundStatus: Not(REFUND_STATUS.REFUNDED) },
        { refundStatus: REFUND_STATUS.PROCESSING, refundRejectReason: null }
      );
      return;
    }
    if (['CLOSED', 'ABNORMAL'].includes(refund.status)) {
      await this.orderInfoEntity.update(
        { id: order.id, refundStatus: Not(REFUND_STATUS.REFUNDED) },
        {
          refundStatus: REFUND_STATUS.FAILED,
          refundRejectReason:
            refund.status === 'CLOSED' ? '退款已关闭' : '微信退款异常',
        }
      );
      return;
    }
    throw new CoolCommException(`未知的微信退款状态：${refund.status}`);
  }

  /**
   * 退款完成：订单置为已退款并回收会员天数，同一事务内完成
   */
  async finishRefund(orderId: number) {
    const refunded = await this.orderInfoEntity.manager.transaction(async (manager: EntityManager) => {
      const repository = manager.getRepository(OrderInfoEntity);
      const order = await repository.findOne({
        where: { id: Equal(orderId) },
        lock: { mode: 'pessimistic_write' },
      });
      if (!order || order.refundStatus === REFUND_STATUS.REFUNDED) return null;
      if (
        ![REFUND_STATUS.PROCESSING, REFUND_STATUS.FAILED].includes(order.refundStatus)
      ) {
        throw new CoolCommException('退款状态异常，请刷新后重试');
      }
      await repository.update(orderId, {
        status: ORDER_STATUS.REFUNDED,
        refundStatus: REFUND_STATUS.REFUNDED,
        refundAmount: Number(order.payAmount),
        refundTime: new Date(),
        refundRejectReason: null,
      });
      if (order.orderType !== PACK_ORDER)
        await this.memberService.revoke(
          order.userId,
          {
            ...this.memberChange(order, MEMBER_LOG_TYPE.REFUND),
            remark: `订单 ${order.orderNo} 退款`,
          },
          manager
        );
      return order;
    });
    if (refunded) {
      await this.notify(
        refunded.userId,
        '退款已完成',
        `订单 ${refunded.orderNo} 已原路退回，对应${
          refunded.orderType === PACK_ORDER ? '扩容额度' : '会员时长'
        }已收回。`,
        `order-refund:${refunded.id}`
      );
    }
  }

  private getRefundErrorMessage(error: any) {
    const message =
      error?.message || error?.response?.body?.message || '退款请求失败';
    return String(message).slice(0, 200);
  }

  /**
   * 我的订单
   */
  async orderList(userId: number, params: { page?: number; size?: number }) {
    const page = Math.max(1, Number(params.page) || 1);
    const size = Math.min(50, Math.max(1, Number(params.size) || 10));
    const options = {
      where: { userId: Equal(userId) },
      order: { id: 'DESC' as const },
      skip: (page - 1) * size,
      take: size,
    };
    let [list, total] = await this.orderInfoEntity.findAndCount(options);

    // 打开账单页时补查最近的待支付与退款中订单
    const reconciled = await Promise.all([
      ...list
        .filter(
          order =>
            order.status === ORDER_STATUS.PENDING &&
            order.payMethod === PAY_METHOD.WECHAT
        )
        .slice(0, 3)
        .map(order => this.reconcileWechatOrder(order)),
      ...list
        .filter(
          order =>
            order.payMethod === PAY_METHOD.WECHAT &&
            order.refundStatus === REFUND_STATUS.PROCESSING &&
            Boolean(order.refundNo)
        )
        .slice(0, 3)
        .map(order => this.reconcileWechatRefund(order)),
    ]);
    if (reconciled.some(Boolean)) {
      [list, total] = await this.orderInfoEntity.findAndCount(options);
    }
    return {
      list: list.map(({ clientIp, ...rest }) => rest),
      pagination: { page, size, total },
    };
  }
}
