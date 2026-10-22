import { ModuleConfig } from '@cool-midway/core';

/**
 * 陪伴模块配置
 */
export default () => {
  return {
    // 模块名称
    name: '陪伴中心',
    // 模块描述
    description: '今日待办聚合、时间线与统计',
    // 中间件，只对本模块有效
    middlewares: [],
    // 中间件，全局有效
    globalMiddlewares: [],
    // 模块加载顺序
    order: 0,
  } as ModuleConfig;
};
