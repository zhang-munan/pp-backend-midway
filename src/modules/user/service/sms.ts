import { Provide, Config, InjectClient, Logger } from '@midwayjs/core';
import { BaseService, CoolCommException } from '@cool-midway/core';
import { CachingFactory, MidwayCache } from '@midwayjs/cache-manager';
import { randomInt } from 'crypto';
import { ILogger } from '@midwayjs/logger';

const PHONE_REGEXP = /^1[3-9]\d{9}$/;
const FIXED_SMS_CODE = '9999';

/**
 * 用户短信验证码服务（脚手架精简版）
 * 说明：未接入真实短信网关，验证码仅输出到日志，方便本地联调。
 * 接入正式网关时替换 sendSms 中的发送逻辑即可。
 */
@Provide()
export class UserSmsService extends BaseService {
  // 获得模块的配置信息
  @Config('module.user.sms')
  config;

  @InjectClient(CachingFactory, 'default')
  midwayCache: MidwayCache;

  @Logger()
  logger: ILogger;

  /** 前端只读取模式；验证码是否有效始终由后端判断。 */
  usesRealCode(): boolean {
    return this.config?.useRealCode !== false;
  }

  /**
   * 发送验证码
   * @param phone 手机号
   */
  async sendSms(phone: string) {
    if (!PHONE_REGEXP.test(phone)) {
      throw new CoolCommException('手机号格式不正确');
    }
    if (!this.usesRealCode()) return;
    // 限流：60 秒内只允许发一次
    const limitKey = `sms:limit:${phone}`;
    if (await this.midwayCache.get(limitKey)) {
      throw new CoolCommException('发送太频繁了，请稍后再试');
    }

    // 生成验证码
    const code = String(randomInt(100000, 999999));
    await this.midwayCache.set(`sms:code:${phone}`, code, 300);
    await this.midwayCache.set(limitKey, 1, 60);

    // TODO: 接入真实短信网关后替换为真实发送
    this.logger.info(`[sms] 手机号 ${phone} 的验证码为 ${code}（5分钟内有效）`);
  }

  /**
   * 校验验证码
   * @param phone 手机号
   * @param code 验证码
   */
  async checkCode(phone: string, code: string) {
    if (!PHONE_REGEXP.test(phone)) {
      throw new CoolCommException('手机号格式不正确');
    }
    if (!this.usesRealCode()) {
      if (code !== FIXED_SMS_CODE) {
        throw new CoolCommException('验证码错误');
      }
      return true;
    }
    const cacheCode = await this.midwayCache.get(`sms:code:${phone}`);
    if (!cacheCode || cacheCode !== code) {
      throw new CoolCommException('验证码错误或已过期');
    }
    // 校验通过后清除
    await this.midwayCache.del(`sms:code:${phone}`);
    return true;
  }
}
