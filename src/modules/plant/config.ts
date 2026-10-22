import { ModuleConfig } from '@cool-midway/core';

/**
 * 植物模块配置
 */
export default () => {
  return {
    // 模块名称
    name: '植物管理',
    // 模块描述
    description: '植物档案、浇水施肥提醒与养护记录',
    // 中间件，只对本模块有效
    middlewares: [],
    // 中间件，全局有效
    globalMiddlewares: [],
    // 模块加载顺序
    order: 0,
    // 季节自适应浇水：品种没有 seasonAdjust 时按比例调整周期
    season: {
      summer: { months: [6, 7, 8], ratio: 0.75 },
      winter: { months: [12, 1, 2], ratio: 1.5 },
    },
  } as ModuleConfig;
};
