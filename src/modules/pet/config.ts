import { ModuleConfig } from '@cool-midway/core';

/**
 * 宠物模块配置
 */
export default () => {
  return {
    // 模块名称
    name: '宠物管理',
    // 模块描述
    description: '宠物档案、疫苗驱虫体重等健康记录与提醒',
    // 中间件，只对本模块有效
    middlewares: [],
    // 中间件，全局有效
    globalMiddlewares: [],
    // 模块加载顺序
    order: 0,
    // 常用疫苗/驱虫预设模板（前端选择用）
    presets: {
      vaccine: {
        猫: [
          { name: '猫三联（首免第1针）', cycleDays: 21 },
          { name: '猫三联（第2针）', cycleDays: 21 },
          { name: '猫三联（第3针）', cycleDays: 365 },
          { name: '狂犬疫苗', cycleDays: 365 },
        ],
        狗: [
          { name: '卫佳伍（首免第1针）', cycleDays: 21 },
          { name: '卫佳伍（第2针）', cycleDays: 21 },
          { name: '卫佳伍（第3针）', cycleDays: 365 },
          { name: '狂犬疫苗', cycleDays: 365 },
        ],
      },
      deworm: {
        体内驱虫: { cycleDays: 90, unit: '口服' },
        体外驱虫: { cycleDays: 30, unit: '滴剂' },
      },
    },
  } as ModuleConfig;
};
