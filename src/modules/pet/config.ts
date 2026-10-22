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
      dewormBrands: ['博来恩', '大宠爱', '福来恩', '海乐妙', '拜宠清', '尼可信'],
      daily: {
        common: ['喂食', '洗澡', '美容', '剪指甲', '陪伴'],
        狗: ['遛狗'],
        猫: ['铲屎'],
      },
      medicationFrequencies: [
        { name: '每日1次', times: ['09:00'] },
        { name: '每日2次', times: ['09:00', '21:00'] },
        { name: '每日3次', times: ['08:00', '13:00', '20:00'] },
      ],
    },
    /**
     * 成年体重参考区间（kg）。keys 按品种关键词匹配，未匹配时用物种默认值；
     * adultMonths 之前处于生长期，不给区间
     */
    weightRanges: {
      0: {
        adultMonths: 12,
        default: [3, 6],
        breeds: [
          { keys: ['布偶'], range: [4.5, 9] },
          { keys: ['缅因'], range: [5, 11] },
          { keys: ['英短', '英国短毛', '蓝猫', '渐层'], range: [4, 7] },
          { keys: ['美短', '美国短毛'], range: [3.5, 6.5] },
          { keys: ['暹罗'], range: [2.5, 5] },
          { keys: ['加菲', '异国短毛'], range: [3, 6] },
          { keys: ['橘猫', '狸花', '中华田园'], range: [3.5, 6.5] },
          { keys: ['无毛', '斯芬克斯'], range: [3, 5.5] },
        ],
      },
      1: {
        adultMonths: 12,
        default: null,
        breeds: [
          { keys: ['泰迪', '贵宾'], range: [2, 4] },
          { keys: ['博美'], range: [1.5, 3.5] },
          { keys: ['吉娃娃'], range: [1.5, 3] },
          { keys: ['比熊'], range: [3, 6] },
          { keys: ['约克夏'], range: [2, 3.5] },
          { keys: ['马尔济斯'], range: [2, 4] },
          { keys: ['西施'], range: [4, 7.5] },
          { keys: ['法斗', '法国斗牛'], range: [8, 13] },
          { keys: ['柯基'], range: [10, 14] },
          { keys: ['柴犬'], range: [8, 11] },
          { keys: ['雪纳瑞'], range: [5, 9] },
          { keys: ['边牧', '边境牧羊'], range: [14, 20], adultMonths: 15 },
          { keys: ['哈士奇', '西伯利亚'], range: [16, 27], adultMonths: 15 },
          { keys: ['萨摩耶'], range: [16, 30], adultMonths: 18 },
          { keys: ['金毛'], range: [25, 34], adultMonths: 18 },
          { keys: ['拉布拉多'], range: [25, 36], adultMonths: 18 },
          { keys: ['阿拉斯加'], range: [34, 45], adultMonths: 18 },
          { keys: ['德牧', '德国牧羊'], range: [22, 40], adultMonths: 18 },
        ],
      },
      2: {
        adultMonths: 6,
        default: [1.5, 3],
        breeds: [
          { keys: ['侏儒'], range: [0.8, 1.3] },
          { keys: ['垂耳'], range: [1.5, 2.5] },
          { keys: ['狮子'], range: [1.2, 1.8] },
          { keys: ['安哥拉'], range: [2.5, 4.5] },
        ],
      },
      3: {
        adultMonths: 3,
        default: [0.03, 0.15],
        breeds: [
          { keys: ['金丝熊', '叙利亚'], range: [0.1, 0.2] },
          { keys: ['三线', '一线', '布丁', '侏儒'], range: [0.025, 0.05] },
        ],
      },
    },
  } as ModuleConfig;
};
