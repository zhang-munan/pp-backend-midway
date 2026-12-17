jest.mock('@cool-midway/core', () => {
  class BaseException extends Error {
    status: number;
    constructor(name: string, code: number, message: string) {
      super(message);
      this.name = name;
      this.status = code;
    }
  }
  return {
    CoolBaseEntity: class {},
    BaseService: class {},
    BaseException,
    CoolCommException: class extends BaseException {
      constructor(message: string) {
        super('CoolCommException', 1001, message);
      }
    },
  };
});
jest.mock('../../src/modules/plugin/service/info', () => ({ PluginService: class {} }));
jest.mock('../../src/modules/user/service/wx', () => ({ UserWxService: class {} }));
import { MemberService, MEMBER_LOG_TYPE } from '../../src/modules/member/service/info';
import { PLUS_REQUIRED_CODE } from '../../src/modules/member/exception';
import { ProductInfoService } from '../../src/modules/order/service/product';
import { ORDER_STATUS, OrderInfoService, PAY_METHOD } from '../../src/modules/order/service/info';
import { addDaysTime, nowTime } from '../../src/comm/date';

function memberWith(record: any) {
  const service = new MemberService();
  const saved: any[] = [];
  const logs: any[] = [];
  const repository = {
    createQueryBuilder: () => ({
      insert: () => ({
        values: () => ({ orIgnore: () => ({ updateEntity: () => ({ execute: async () => ({}) }) }) }),
      }),
    }),
    findOne: async () => record,
    save: async (value: any) => saved.push({ ...value }),
  };
  const manager = {
    getRepository: (entity: any) => (entity.name === 'MemberLogEntity' ? { save: async (v: any) => logs.push(v) } : repository),
  };
  service.memberInfoEntity = { manager: { transaction: async (fn: any) => fn(manager) } } as any;
  service.free = { pets: 2, plants: 2, aiAsk: 3, aiIdentify: 3 };
  return { service, saved, logs };
}

test('grant extends an active membership from its current expiry', async () => {
  const expire = addDaysTime(nowTime(), 10);
  const { service, saved, logs } = memberWith({ userId: 1, expireTime: expire, isLifetime: 0, firstYearUsed: 0 });
  await service.grant(1, { type: MEMBER_LOG_TYPE.BUY, days: 365, firstYear: true, orderId: 9 });
  expect(saved[0].expireTime).toBe(addDaysTime(expire, 365));
  expect(saved[0].firstYearUsed).toBe(1);
  expect(logs[0]).toMatchObject({ userId: 1, days: 365, orderId: 9 });
});

test('grant on an expired membership starts from now', async () => {
  const { service, saved } = memberWith({ userId: 1, expireTime: '2000-01-01 00:00:00', isLifetime: 0 });
  await service.grant(1, { type: MEMBER_LOG_TYPE.BUY, days: 31 });
  expect(saved[0].expireTime > addDaysTime(nowTime(), 30)).toBe(true);
});

test('refund rolls back granted days but never into the past', async () => {
  const expire = addDaysTime(nowTime(), 5);
  const { service, saved } = memberWith({ userId: 1, expireTime: expire, isLifetime: 0, firstYearUsed: 1 });
  await service.revoke(1, { type: MEMBER_LOG_TYPE.REFUND, days: 365, firstYear: true });
  expect(saved[0].expireTime <= nowTime()).toBe(true);
  expect(saved[0].firstYearUsed).toBe(0);
  expect(service.isActive(saved[0])).toBe(false);
});

test('refund of a lifetime order removes lifetime status', async () => {
  const { service, saved } = memberWith({ userId: 1, expireTime: null, isLifetime: 1 });
  await service.revoke(1, { type: MEMBER_LOG_TYPE.REFUND, lifetime: true });
  expect(saved[0].isLifetime).toBe(0);
});

test('free users are limited to two active pets with a Plus-specific error code', async () => {
  const { service } = memberWith(null);
  service.memberInfoEntity.findOneBy = jest.fn(async () => null) as any;
  service.petInfoEntity = { countBy: jest.fn(async () => 2) } as any;
  await expect(service.assertBenefit(1, 'petCount')).rejects.toMatchObject({ status: PLUS_REQUIRED_CODE });
  service.petInfoEntity = { countBy: jest.fn(async () => 1) } as any;
  await expect(service.assertBenefit(1, 'petCount')).resolves.toBeUndefined();
});

test('year plan first price applies only once', () => {
  const service = new ProductInfoService();
  const product: any = { planType: 1, sellPrice: 2500, firstPrice: 1500 };
  expect(service.quote(product, false)).toEqual({ payAmount: 1500, firstYear: true });
  expect(service.quote(product, true)).toEqual({ payAmount: 2500, firstYear: false });
  expect(service.quote({ planType: 0, sellPrice: 600, firstPrice: 300 } as any, false).payAmount).toBe(600);
});

function orderService(updateAffected: number) {
  const service = new OrderInfoService();
  const grant = jest.fn();
  const update = jest.fn(async () => ({ affected: updateAffected }));
  const system = jest.fn();
  service.memberService = { grant } as any;
  service.messageService = { system } as any;
  service.orderInfoEntity = {
    manager: { transaction: async (fn: any) => fn({ update }) },
    findOneBy: jest.fn(),
  } as any;
  return { service, grant, update, system };
}

test('a paid order grants membership once and repeated settlement is a no-op', async () => {
  const order: any = { id: 3, userId: 7, status: ORDER_STATUS.PENDING, payParams: '{"planType":1,"durationDays":365,"firstYear":true}' };
  const first = orderService(1);
  expect(await first.service.markOrderPaid(order, 'T1')).toBe(true);
  expect(first.grant).toHaveBeenCalledWith(7, expect.objectContaining({ days: 365, firstYear: true, lifetime: false, orderId: 3 }), expect.anything());
  expect(first.system).toHaveBeenCalledWith(7, expect.any(String), expect.any(String), expect.objectContaining({ dedupeKey: 'order-paid:3' }));
  const again = orderService(0);
  expect(await again.service.markOrderPaid({ ...order }, 'T1')).toBe(false);
  expect(again.grant).not.toHaveBeenCalled();
  expect(again.system).not.toHaveBeenCalled();
});

test('a failing notification never breaks settlement', async () => {
  const { service, system } = orderService(1);
  system.mockRejectedValue(new Error('db down'));
  const order: any = { id: 4, userId: 7, status: ORDER_STATUS.PENDING, payParams: { planType: 0, durationDays: 31 } };
  await expect(service.markOrderPaid(order, 'T2')).resolves.toBe(true);
});

function notifyCtx() {
  return { status: 200 } as any;
}

test('payment notify settles an order closed locally but paid on WeChat', async () => {
  const { service, grant } = orderService(1);
  const order = { id: 3, userId: 7, orderNo: 'MY1', payAmount: 1500, status: ORDER_STATUS.CLOSED, payParams: { planType: 0, durationDays: 31 } };
  (service.orderInfoEntity.findOneBy as jest.Mock).mockResolvedValue(order);
  service.pluginService = { getInstance: async () => ({ getConfig: async () => ({}), signVerify: async () => ({ trade_state: 'SUCCESS', out_trade_no: 'MY1', transaction_id: 'W1', amount: { total: 1500 } }) }) } as any;
  expect(await service.wxpayNotify(notifyCtx())).toEqual({ code: 'SUCCESS', message: '处理成功' });
  expect(grant).toHaveBeenCalledTimes(1);
});

test('payment notify with a mismatched amount is rejected', async () => {
  const { service, grant } = orderService(1);
  (service.orderInfoEntity.findOneBy as jest.Mock).mockResolvedValue({ id: 3, orderNo: 'MY1', payAmount: 1500, status: ORDER_STATUS.PENDING });
  service.pluginService = { getInstance: async () => ({ getConfig: async () => ({}), signVerify: async () => ({ trade_state: 'SUCCESS', out_trade_no: 'MY1', transaction_id: 'W1', amount: { total: 1 } }) }) } as any;
  const ctx = notifyCtx();
  expect((await service.wxpayNotify(ctx)).code).toBe('FAIL');
  expect(ctx.status).toBe(400);
  expect(grant).not.toHaveBeenCalled();
});

test.each(['mp-weixin', 'iOS', 'android'])('%s membership orders use the same WeChat JSAPI flow', async platform => {
  const { service, grant } = orderService(1);
  service.timeoutMinutes = 30;
  service.productInfoEntity = {
    findOneBy: async () => ({
      id: 1,
      name: '年卡',
      planType: 1,
      durationDays: 365,
      storageMB: 3000,
      sellPrice: 2500,
      firstPrice: 1500,
    }),
  } as any;
  service.memberService.status = jest.fn().mockResolvedValue({ isLifetime: false, firstYearUsed: false });
  service.productInfoService = new ProductInfoService();
  Object.assign(service.orderInfoEntity, {
    findOne: async () => null, countBy: async () => 0,
    create: (data: any) => data,
    save: async (data: any) => ({ ...data, id: 3, createTime: nowTime() }),
    update: jest.fn(),
  });
  const order = await service.createOrder(7, { productId: 1, platform });
  expect(order).toMatchObject({ payAmount: 1500, platform: platform.toLowerCase(), status: ORDER_STATUS.PENDING });
  (service.orderInfoEntity.findOneBy as jest.Mock).mockResolvedValue(order);
  const signed = { timeStamp: '1234567890', nonceStr: 'nonce', package: 'prepay_id=test', signType: 'RSA', paySign: 'signed' };
  const transactions_jsapi = jest.fn().mockResolvedValue({ data: signed });
  service.pluginService = { getInstance: async () => ({
    getConfig: async () => ({ appid: 'wx-test', mchid: 'merchant', notify_url: 'https://example.org/app/order/notify/wxpay' }),
    getInstance: async () => ({ transactions_jsapi }),
  }) } as any;
  service.userWxService = { miniSession: jest.fn().mockResolvedValue({ openid: 'payer' }) } as any;
  const payment = await service.pay(7, order.id, PAY_METHOD.WECHAT, {}, { code: 'login-code' });
  expect(service.userWxService.miniSession).toHaveBeenCalledWith('login-code');
  expect(transactions_jsapi).toHaveBeenCalledWith(expect.objectContaining({
    out_trade_no: order.orderNo, payer: { openid: 'payer' }, amount: { total: 1500, currency: 'CNY' },
  }));
  expect(payment).toMatchObject(signed);
  expect(grant).not.toHaveBeenCalled();
});

test('space-only purchase accepts lifetime accounts and requires an up-to-date quote', async () => {
  const { service, grant } = orderService(1);
  const product = {
    id: 9,
    name: '单独扩容',
    planType: 3,
    storageMB: 5000,
    durationDays: 365,
    sellPrice: 1200,
    firstPrice: 300,
  };
  service.productInfoEntity = { findOneBy: async () => product } as any;
  service.productInfoService = new ProductInfoService();
  service.memberService.status = jest.fn().mockResolvedValue({ isLifetime: true, firstYearUsed: false });
  Object.assign(service.orderInfoEntity, {
    findOne: async () => null,
    countBy: async () => 0,
    create: (v: any) => v,
    save: async (v: any) => ({ ...v, id: 50 }),
  });
  await expect(service.createOrder(7, { productId: 9, version: 'stale' })).rejects.toThrow('变更');
  const order = await service.createOrder(7, { productId: 9, version: '1-3-365-5000-1200-1200-300' });
  expect(order).toMatchObject({
    orderType: 2,
    payAmount: 1200,
    payParams: { firstYear: false, storageMB: 5000, durationDays: 365 },
  });
  expect(await service.markOrderPaid(order, 'space')).toBe(true);
  expect(grant).not.toHaveBeenCalled();
});
test('refunding a pack only changes the order, leaving membership intact', async () => {
  const { service, update } = orderService(1);
  service.memberService.revoke = jest.fn();
  const repo = {
    findOne: async () => ({ id: 20, userId: 7, orderType: 2, refundStatus: 4, payAmount: 1200 }),
    update,
  };
  service.orderInfoEntity.manager.transaction = (async (fn: any) => fn({ getRepository: () => repo })) as any;
  await service.finishRefund(20);
  expect(update).toHaveBeenCalledWith(20, expect.objectContaining({ status: 2, refundAmount: 1200 }));
  expect(service.memberService.revoke).not.toHaveBeenCalled();
});

test('duplicate seed products collapse without hiding distinct expansion sizes or changing quotes', async () => {
  const service = new ProductInfoService();
  const pack = {
    name: '空间',
    planType: 3,
    sellPrice: 1200,
    firstPrice: 0,
    durationDays: 365,
    storageMB: 5000,
  };
  service.productInfoEntity = {
    find: async () => [
      { ...pack, id: 6 },
      { ...pack, id: 7 },
      { ...pack, storageMB: 20000, id: 8 },
    ],
  } as any;
  const list = await service.listProducts();
  expect(list.map(p => p.id)).toEqual([6, 8]);
  expect(list[0].payAmount).toBe(1200);
  expect(list[1].version).not.toEqual(list[0].version);
});
