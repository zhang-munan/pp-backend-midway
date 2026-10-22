import { ModuleConfig } from '@cool-midway/core';

/**
 * 模块配置
 */
export default () => {
  return {
    name: '订单模块',
    description: '会员套餐、订单创建、微信支付与退款',
    middlewares: [],
    globalMiddlewares: [],
    order: 0,
    // 待支付订单超时关闭（分钟）
    timeoutMinutes: 30,
  } as ModuleConfig;
};
