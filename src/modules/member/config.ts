import { ModuleConfig } from '@cool-midway/core';

/**
 * 模块配置
 */
export default () => {
  return {
    name: '会员模块',
    description: '毛与叶 Plus 会员状态、发放回收与权益校验',
    middlewares: [],
    globalMiddlewares: [],
    order: 0,
    // 免费版额度
    free: {
      pets: 2,
      plants: 2,
      aiAsk: 3,
      aiIdentify: 3,
    },
  } as ModuleConfig;
};
