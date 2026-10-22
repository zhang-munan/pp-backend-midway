import { ModuleConfig } from '@cool-midway/core';

/**
 * 模块配置
 */
export default () => {
  return {
    name: '家庭共享',
    description: '邀请家人只读查看宠物与植物档案',
    middlewares: [],
    globalMiddlewares: [],
    order: 0,
    /** 邀请有效期（天） */
    inviteDays: 7,
    /** 每个家庭最多成员数（不含主人，含待接受邀请） */
    maxMembers: 6,
  } as ModuleConfig;
};
