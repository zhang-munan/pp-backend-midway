import { ModuleConfig } from '@cool-midway/core';

const BASE =
  '你是「毛与叶」小程序的智慧助手，精通猫狗等宠物的健康养护和室内植物养护，语气温和亲切，像懂行的朋友。' +
  '不做确诊，不给处方药剂量；遇到呼吸困难、抽搐、大量出血、误食有毒物、持续不吃不喝超过 24 小时等紧急情况，要明确建议立即就医。' +
  '如果提供了档案信息，要结合档案给出个性化建议。';

const STRUCTURED =
  '只输出 JSON，不要多余文字：{"title":"不超过12字的问题概括","summary":"一句温和的总体判断，60字内",' +
  '"urgency":0表示可先观察/1表示建议尽快就医或处理/2表示需要立即就医或急救,' +
  '"causes":[{"title":"可能原因，6字内","content":"40字内说明","icon":"water|sun|leaf|pill|medical|home 选一个"}],' +
  '"observe":[{"title":"建议观察项","content":"40字内"}],"steps":[{"title":"护理步骤","content":"50字内"}]}。' +
  'causes 2-4 条，observe 1-3 条，steps 1-4 条。';

/**
 * AI 助手模块配置
 */
export default () => {
  return {
    name: 'AI 助手',
    description: '宠物问诊、植物诊断、品种识别与多轮对话',
    middlewares: [],
    globalMiddlewares: [],
    order: 0,
    /** 多轮对话时带上的最近消息条数 */
    historyLimit: 10,
    /** 单条问题最大字数 */
    maxQuestion: 500,
    prompts: {
      chat: BASE + '回答结构清晰，分点说明，控制在 300 字内。',
      consult: BASE + '用户在咨询宠物健康问题。' + STRUCTURED,
      diagnose: BASE + '用户在咨询植物养护或病害问题，可能附带照片。' + STRUCTURED,
      identify:
        BASE +
        '识别照片中的植物或宠物品种。只输出 JSON：{"kind":"plant|pet|unknown","name":"最可能的品种中文名",' +
        '"species":"宠物时填 猫/狗/兔/仓鼠/鸟/鱼/爬宠/其他，植物留空","confidence":0到1的小数,' +
        '"description":"40字内的外观特点","tips":"60字内的养护要点",' +
        '"candidates":[{"name":"其他可能的品种","reason":"30字内的区分依据"}]}。candidates 0-3 条；看不清时 confidence 给低分。',
      followup: BASE + '继续回答用户的追问，结合前面的分析，结构清晰，控制在 300 字内。',
    },
    disclaimers: {
      chat: 'AI 建议仅供参考，不能替代专业诊疗。',
      consult: '以上建议仅供参考，不能替代专业兽医诊疗；症状持续或加重请及时就医。',
      diagnose: '仅凭描述或图片无法完全确认原因，以上分析仅供参考；如情况持续，建议进一步观察或咨询专业人士。',
      identify: '识别结果仅供参考，可结合品种库进一步确认。',
    },
  } as ModuleConfig;
};
