import { Config, ILogger, Inject, Provide } from '@midwayjs/core';
import { InjectEntityModel } from '@midwayjs/typeorm';
import { Repository } from 'typeorm';
import * as moment from 'moment';
import { MessageSubscribeEntity } from '../entity/subscribe';
import { MessageSettingEntity } from '../entity/setting';
import { UserInfoEntity } from '../../user/entity/info';
import { UserWxEntity } from '../../user/entity/wx';
import { UserWxService } from '../../user/service/wx';
import { PluginService } from '../../plugin/service/info';
import { PUSH_CHANNEL, PUSH_STATUS, PushOutcome, isDuplicateError } from './info';
import { today } from '../../../comm/date';

export type TemplateKey = 'care' | 'medication';

export interface PushPayload {
  templateKey: TemplateKey;
  title: string;
  content?: string;
  /** YYYY-MM-DD */
  date?: string;
  /** YYYY-MM-DD HH:mm 或 HH:mm */
  time?: string;
  name?: string;
  /** 小程序页面，可带参数 */
  page?: string;
}

interface Template {
  id: string;
  fields: Record<string, string>;
}

/** 用户拒收或订阅次数已用完 */
const ERR_SUBSCRIBE_REFUSED = 43101;

/**
 * 微信推送：服务号模板消息优先（不限次数），否则消耗一次小程序订阅消息
 */
@Provide()
export class WxNotifyService {
  @Config('module.message')
  config;

  @Inject()
  userWxService: UserWxService;

  @Inject()
  pluginService: PluginService;

  @Inject()
  logger: ILogger;

  @InjectEntityModel(MessageSubscribeEntity)
  messageSubscribeEntity: Repository<MessageSubscribeEntity>;

  @InjectEntityModel(MessageSettingEntity)
  messageSettingEntity: Repository<MessageSettingEntity>;

  @InjectEntityModel(UserInfoEntity)
  userInfoEntity: Repository<UserInfoEntity>;

  @InjectEntityModel(UserWxEntity)
  userWxEntity: Repository<UserWxEntity>;

  private miniTemplate(key: string): Template | undefined {
    const tpl = this.config?.templates?.mini?.[key];
    return tpl?.id ? tpl : undefined;
  }

  private officialTemplate(key: string): Template | undefined {
    const tpl = this.config?.templates?.official?.[key];
    return tpl?.id ? tpl : undefined;
  }

  /** 小程序端 requestSubscribeMessage 需要的模板 */
  templates() {
    return Object.keys(this.config?.templates?.mini || {})
      .map(key => ({ key, id: this.miniTemplate(key)?.id }))
      .filter(t => !!t.id);
  }

  async counts(userId: number) {
    const rows = await this.messageSubscribeEntity.findBy({ userId });
    return Object.fromEntries(rows.map(r => [r.templateKey, r.remainCount]));
  }

  async officialOpenid(userId: number) {
    const user = await this.userInfoEntity.findOneBy({ id: userId });
    if (!user?.unionid) return null;
    const wx = await this.userWxEntity.findOneBy({ unionid: user.unionid, type: 1 });
    return wx?.openid || null;
  }

  async subscribeInfo(userId: number) {
    return {
      templates: this.templates(),
      counts: await this.counts(userId),
      officialLinked: !!(await this.officialOpenid(userId)),
      officialEnabled: Object.keys(this.config?.templates?.official || {}).some(
        key => !!this.officialTemplate(key)
      ),
    };
  }

  /** 上报 requestSubscribeMessage 结果：{ [templateId]: 'accept' | 'reject' | 'ban' | 'filter' } */
  async report(userId: number, results: Record<string, string>) {
    const max = Number(this.config?.subscribeMaxCount) || 100;
    for (const { key, id } of this.templates()) {
      if (results?.[id] !== 'accept') continue;
      try {
        await this.messageSubscribeEntity.insert({ userId, templateKey: key, remainCount: 0 });
      } catch (e) {
        if (!isDuplicateError(e)) throw e;
      }
      await this.messageSubscribeEntity
        .createQueryBuilder()
        .update()
        .set({ remainCount: () => `LEAST(remainCount + 1, ${max})` })
        .where('userId = :userId AND templateKey = :key', { userId, key })
        .execute();
    }
    return this.counts(userId);
  }

  private async consume(userId: number, key: string) {
    const result = await this.messageSubscribeEntity
      .createQueryBuilder()
      .update()
      .set({ remainCount: () => 'remainCount - 1' })
      .where('userId = :userId AND templateKey = :key AND remainCount > 0', { userId, key })
      .execute();
    return !!result.affected;
  }

  private async giveBack(userId: number, key: string) {
    await this.messageSubscribeEntity
      .createQueryBuilder()
      .update()
      .set({ remainCount: () => 'remainCount + 1' })
      .where('userId = :userId AND templateKey = :key', { userId, key })
      .execute();
  }

  async push(userId: number, payload: PushPayload): Promise<PushOutcome> {
    const setting = await this.messageSettingEntity.findOneBy({ userId });
    if (setting && !setting.enabled) {
      return { status: PUSH_STATUS.DISABLED, channel: PUSH_CHANNEL.NONE };
    }
    let lastError = '';
    const official = this.officialTemplate(payload.templateKey);
    if (official) {
      const openid = await this.officialOpenid(userId);
      if (openid) {
        try {
          await this.sendOfficial(openid, official, payload);
          return { status: PUSH_STATUS.SENT, channel: PUSH_CHANNEL.OFFICIAL };
        } catch (e) {
          // 已取关等情况回退到小程序订阅消息
          lastError = this.errorText(e);
        }
      }
    }
    const mini = this.miniTemplate(payload.templateKey);
    const failed = (error?: string, channel = PUSH_CHANNEL.NONE): PushOutcome => ({
      status: error ? PUSH_STATUS.FAILED : PUSH_STATUS.NO_AUTH,
      channel,
      error,
    });
    if (!mini || !(await this.consume(userId, payload.templateKey))) {
      return failed(lastError || undefined);
    }
    const openid = await this.userWxService.getOpenid(userId, 0).catch(() => null);
    if (!openid) {
      await this.giveBack(userId, payload.templateKey);
      return failed('未找到小程序 openid', PUSH_CHANNEL.MINI);
    }
    try {
      await this.sendMini(openid, mini, payload);
      return { status: PUSH_STATUS.SENT, channel: PUSH_CHANNEL.MINI };
    } catch (e) {
      if (e?.errcode === ERR_SUBSCRIBE_REFUSED) {
        await this.messageSubscribeEntity.update(
          { userId, templateKey: payload.templateKey },
          { remainCount: 0 }
        );
      }
      return failed(this.errorText(e), PUSH_CHANNEL.MINI);
    }
  }

  async sendMini(openid: string, tpl: Template, payload: PushPayload) {
    const app = await this.userWxService.getMiniApp();
    return this.post(app, '/cgi-bin/message/subscribe/send', {
      touser: openid,
      template_id: tpl.id,
      page: this.pagePath(payload.page),
      miniprogram_state: this.config?.miniProgramState || 'formal',
      lang: 'zh_CN',
      data: this.buildData(tpl.fields, payload),
    });
  }

  async sendOfficial(openid: string, tpl: Template, payload: PushPayload) {
    const app = await this.userWxService.getOfficialAccount();
    const config = await this.pluginService.getConfig('wx').catch(() => null);
    const miniAppId = String(config?.MiniApp?.app_id || '').trim();
    return this.post(app, '/cgi-bin/message/template/send', {
      touser: openid,
      template_id: tpl.id,
      miniprogram: miniAppId
        ? { appid: miniAppId, pagepath: this.pagePath(payload.page) }
        : undefined,
      data: this.buildData(tpl.fields, payload),
    });
  }

  /**
   * 拉取服务号关注者并按 unionid 建立 user_wx(type=1) 关联，
   * 这样只在小程序登录过的用户也能收到服务号提醒
   */
  async syncOfficialFollowers() {
    let app: any;
    try {
      app = await this.userWxService.getOfficialAccount();
    } catch (e) {
      return 0;
    }
    let next = '';
    let synced = 0;
    for (let round = 0; round < 1000; round++) {
      const res = await this.get(app, '/cgi-bin/user/get', next ? { next_openid: next } : {});
      const openids: string[] = res?.data?.openid || [];
      for (let i = 0; i < openids.length; i += 100) {
        const info = await this.post(app, '/cgi-bin/user/info/batchget', {
          user_list: openids.slice(i, i + 100).map(openid => ({ openid, lang: 'zh_CN' })),
        });
        for (const user of info?.user_info_list || []) {
          if (!user?.openid || !user?.unionid) continue;
          const exists = await this.userWxEntity.findOneBy({ openid: user.openid, type: 1 });
          if (!exists) {
            await this.userWxEntity.insert({ openid: user.openid, unionid: user.unionid, type: 1 });
            synced++;
          } else if (exists.unionid !== user.unionid) {
            await this.userWxEntity.update(exists.id, { unionid: user.unionid });
            synced++;
          }
        }
      }
      next = res?.next_openid || '';
      if (!openids.length || !next) break;
    }
    return synced;
  }

  /** 按字段前缀格式化，满足微信模板的长度与格式限制 */
  buildData(fields: Record<string, string>, payload: PushPayload) {
    const data: Record<string, { value: string }> = {};
    for (const [field, source] of Object.entries(fields || {})) {
      const raw = String((payload as any)[source] ?? '').trim();
      data[field] = { value: this.formatValue(field, raw) };
    }
    return data;
  }

  private formatValue(field: string, value: string) {
    const prefix = field.replace(/\d+$/, '');
    const cut = (max: number) => {
      const chars = Array.from(value || '—');
      return chars.length > max ? chars.slice(0, max - 1).join('') + '…' : chars.join('');
    };
    if (prefix === 'date' || prefix === 'time') {
      const withTime = /^\d{2}:\d{2}$/.test(value) ? `${today()} ${value}` : value;
      const m = moment(withTime || today(), ['YYYY-MM-DD HH:mm', 'YYYY-MM-DD'], true);
      if (!m.isValid()) return value;
      return /\d{2}:\d{2}$/.test(withTime) ? m.format('YYYY年M月D日 HH:mm') : m.format('YYYY年M月D日');
    }
    if (prefix === 'phrase') return cut(5);
    if (prefix === 'name') return cut(10);
    if (prefix === 'character_string') return cut(32);
    return cut(20);
  }

  private pagePath(page?: string) {
    return String(page || '/package-user/notifications').replace(/^\//, '');
  }

  private unwrap(response: any) {
    if (!response) return {};
    if (typeof response.toObject === 'function') return response.toObject() || {};
    return response.data || response;
  }

  private check(body: any) {
    if (body?.errcode) {
      const error: any = new Error(`${body.errcode}: ${body.errmsg || '微信接口调用失败'}`);
      error.errcode = body.errcode;
      throw error;
    }
    return body;
  }

  private async post(app: any, url: string, data: any) {
    const client = app.getClient();
    const response =
      typeof client.postJson === 'function'
        ? await client.postJson(url, data)
        : await client.post(url, { json: data });
    return this.check(this.unwrap(response));
  }

  private async get(app: any, url: string, params: any) {
    const response = await app.getClient().get(url, { params });
    return this.check(this.unwrap(response));
  }

  private errorText(e: any) {
    return String(e?.message || e || '推送失败').slice(0, 255);
  }
}
