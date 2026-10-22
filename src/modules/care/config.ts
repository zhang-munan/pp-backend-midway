import { ModuleConfig } from '@cool-midway/core';

/**
 * 陪伴模块配置
 */
export default () => {
  return {
    // 模块名称
    name: '陪伴中心',
    // 模块描述
    description: '今日待办聚合与AI养护助手',
    // 中间件，只对本模块有效
    middlewares: [],
    // 中间件，全局有效
    globalMiddlewares: [],
    // 模块加载顺序
    order: 0,
    // AI 助手配置
    ai: {
      // 免费用户每日次数
      freeDailyLimit: 3,
      // 系统提示词
      systemPrompt:
        '你是「毛与叶」小程序的养护顾问，同时精通宠物健康养护（猫狗为主）和室内植物养护。' +
        '回答要求：1.结构化（可能原因/建议做法/是否需要就医或紧急处理）2.温和亲切，像懂行的朋友 ' +
        '3.宠物医疗问题给出就医判断建议但注明"仅供参考，不能替代专业诊疗" ' +
        '4.植物问题给具体操作步骤 5.回复控制在300字内',
    },
  } as ModuleConfig;
};
