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
  } as ModuleConfig;
};
