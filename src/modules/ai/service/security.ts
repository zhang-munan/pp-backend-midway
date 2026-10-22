import { ILogger, Inject, Logger, Provide } from '@midwayjs/core';
import { UserWxService } from '../../user/service/wx';

/** 内容含有违法违规信息 */
const ERR_RISKY = 87014;

export const SEC_SCENE = { PROFILE: 1, COMMENT: 2, FORUM: 3, SOCIAL: 4 };

/**
 * 微信内容安全 msgSecCheck（2.0）
 */
@Provide()
export class AiSecurityService {
  @Inject()
  userWxService: UserWxService;

  @Logger()
  logger: ILogger;

  /**
   * 返回 false 表示内容有风险。小程序未配置或接口异常时放行并记录日志，避免影响正常咨询
   */
  async check(userId: number, content: string, scene = SEC_SCENE.COMMENT) {
    const text = String(content || '').trim();
    if (!text) return true;
    let app: any;
    let openid: string | null = null;
    try {
      app = await this.userWxService.getMiniApp();
      openid = await this.userWxService.getOpenid(userId, 0);
    } catch (e) {
      return true;
    }
    if (!app || !openid) return true;
    try {
      const client = app.getClient();
      const data = { content: text.slice(0, 2500), version: 2, scene, openid };
      const response =
        typeof client.postJson === 'function'
          ? await client.postJson('/wxa/msg_sec_check', data)
          : await client.post('/wxa/msg_sec_check', { json: data });
      const body =
        typeof response?.toObject === 'function' ? response.toObject() : response?.data || response;
      if (body?.errcode === ERR_RISKY) return false;
      if (body?.errcode) {
        this.logger.warn('[ai] msgSecCheck %s: %s', body.errcode, body.errmsg);
        return true;
      }
      return body?.result?.suggest !== 'risky';
    } catch (e) {
      this.logger.warn('[ai] msgSecCheck 调用失败: %s', e?.message);
      return true;
    }
  }
}
