import { ModuleConfig } from '@cool-midway/core';

/** 模板字段映射可用 JSON 环境变量覆盖，例如 {"thing1":"title","date2":"date","thing3":"content"} */
function fields(env: string | undefined, fallback: Record<string, string>) {
  if (!env) return fallback;
  try {
    const parsed = JSON.parse(env);
    return parsed && typeof parsed === 'object' ? parsed : fallback;
  } catch (e) {
    return fallback;
  }
}

/**
 * 模块配置
 */
export default () => {
  return {
    name: '消息通知',
    description: '站内消息、小程序订阅消息、服务号模板消息与定时提醒',
    middlewares: [],
    globalMiddlewares: [],
    order: 0,
    // 未设置时的每日提醒时间
    remindTime: '09:00',
    // 疫苗/驱虫默认提前天数
    advanceDays: 7,
    // 小程序订阅消息单个模板最多累计的可发送次数
    subscribeMaxCount: 100,
    // developer / trial / formal
    miniProgramState: process.env.WX_SUBSCRIBE_STATE || 'formal',
    /**
     * 模板：key 为业务模板，fields 把模板字段映射到消息属性
     * 可用属性：title 标题、content 内容、date 日期、time 时间、name 对象名称
     */
    templates: {
      mini: {
        care: {
          id: process.env.WX_SUBSCRIBE_CARE_TPL || '',
          fields: fields(process.env.WX_SUBSCRIBE_CARE_FIELDS, {
            thing1: 'title',
            date2: 'date',
            thing3: 'content',
          }),
        },
        medication: {
          id: process.env.WX_SUBSCRIBE_MEDICATION_TPL || '',
          fields: fields(process.env.WX_SUBSCRIBE_MEDICATION_FIELDS, {
            thing1: 'title',
            time2: 'time',
            thing3: 'content',
          }),
        },
      },
      official: {
        care: {
          id: process.env.WX_MP_CARE_TPL || '',
          fields: fields(process.env.WX_MP_CARE_FIELDS, {
            thing1: 'title',
            time2: 'date',
            thing3: 'content',
          }),
        },
        medication: {
          id: process.env.WX_MP_MEDICATION_TPL || '',
          fields: fields(process.env.WX_MP_MEDICATION_FIELDS, {
            thing1: 'title',
            time2: 'time',
            thing3: 'content',
          }),
        },
      },
    },
  } as ModuleConfig;
};
