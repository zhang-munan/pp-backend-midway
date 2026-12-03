import { ModuleConfig } from '@cool-midway/core';
import { UserMiddleware } from './middleware/app';

/**
 * 模块配置
 */
export default () => {
  return {
    // 模块名称
    name: '用户模块',
    // 模块描述
    description: 'APP、小程序、公众号等用户',
    // 中间件，只对本模块有效
    middlewares: [],
    // 中间件，全局有效
    globalMiddlewares: [UserMiddleware],
    // 模块加载顺序，默认为0，值越大越优先加载
    order: 0,
    // 短信
    sms: {
      // 仅显式 False（忽略大小写）启用固定验证码 9999；未配置时使用真实验证码流程。
      useRealCode: process.env.SMS_USE_REAL_CODE?.trim().toLowerCase() !== 'false',
      // 验证码有效期，单位秒
      timeout: 60 * 3,
    },
    // jwt
    jwt: {
      // token 过期时间，单位秒
      expire: 60 * 60 * 24,
      // 刷新token 过期时间，单位秒
      refreshExpire: 60 * 60 * 24 * 30,
      // jwt 秘钥，生产环境必须通过 JWT_SECRET 注入
      secret: process.env.JWT_SECRET || '2a2339f7-9030-4862-a4d5-88132b69bd11x',
    },
  } as ModuleConfig;
};
