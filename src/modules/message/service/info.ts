import { BaseService, CoolCommException } from '@cool-midway/core';
import { Config, Provide } from '@midwayjs/core';
import { InjectEntityModel } from '@midwayjs/typeorm';
import { In, MoreThan, Repository } from 'typeorm';
import { MessageInfoEntity } from '../entity/info';
import { MessageSettingEntity } from '../entity/setting';
import { MessageSnoozeEntity } from '../entity/snooze';
import { PlantInfoEntity } from '../../plant/entity/info';
import { PetHealthEntity } from '../../pet/entity/health';
import { addDays, isDate, today } from '../../../comm/date';
import { toIds } from '../../../comm/ids';

export const MESSAGE_TYPE = { REMIND: 0, SYSTEM: 1 };
export const PUSH_STATUS = { NONE: 0, SENT: 1, FAILED: 2, NO_AUTH: 3, DISABLED: 4 };
export const PUSH_CHANNEL = { NONE: 0, MINI: 1, OFFICIAL: 2 };
export const REMIND_SWITCHES = ['water', 'fertilize', 'vaccine', 'deworm', 'medication'] as const;
export const ADVANCE_DAYS = [7, 3, 0];

/** 二期商城：提醒消息附带的商品推荐卡片（mall_product_sku.remindCategory 与消息 category 对应） */
export interface MessageProductCard {
  skuId: number;
  merchantId: number;
  title: string;
  image?: string;
  /** 售价（分） */
  price: number;
  /** 点击跳转的小程序页面 */
  page: string;
}

export interface MessageExtra {
  productCard?: MessageProductCard;
  [key: string]: any;
}

export interface MessageDraft {
  userId: number;
  type?: number;
  category: string;
  title: string;
  content?: string;
  image?: string;
  bizType?: string;
  bizId?: number;
  page?: string;
  dedupeKey?: string;
  extra?: MessageExtra;
}

export interface PushOutcome {
  status: number;
  channel: number;
  error?: string;
}

export function isDuplicateError(e: any) {
  return (
    e?.code === 'ER_DUP_ENTRY' ||
    e?.driverError?.code === 'ER_DUP_ENTRY' ||
    /duplicate entry|unique constraint/i.test(String(e?.message || ''))
  );
}

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * 站内消息、消息设置与延后提醒
 */
@Provide()
export class MessageService extends BaseService {
  @InjectEntityModel(MessageInfoEntity)
  messageInfoEntity: Repository<MessageInfoEntity>;

  @InjectEntityModel(MessageSettingEntity)
  messageSettingEntity: Repository<MessageSettingEntity>;

  @InjectEntityModel(MessageSnoozeEntity)
  messageSnoozeEntity: Repository<MessageSnoozeEntity>;

  @InjectEntityModel(PlantInfoEntity)
  plantInfoEntity: Repository<PlantInfoEntity>;

  @InjectEntityModel(PetHealthEntity)
  petHealthEntity: Repository<PetHealthEntity>;

  @Config('module.message')
  config;

  /** 写入消息；dedupeKey 已存在时返回 null，表示这条提醒已经发过 */
  async create(draft: MessageDraft): Promise<MessageInfoEntity | null> {
    try {
      return await this.messageInfoEntity.save({
        ...draft,
        type: draft.type ?? MESSAGE_TYPE.REMIND,
        extra: draft.extra == null ? null : JSON.stringify(draft.extra),
        readFlag: 0,
        pushStatus: PUSH_STATUS.NONE,
      } as MessageInfoEntity);
    } catch (e) {
      if (isDuplicateError(e)) return null;
      throw e;
    }
  }

  /** 系统通知（会员、订单、家庭等） */
  async system(
    userId: number,
    title: string,
    content: string,
    options: Partial<MessageDraft> = {}
  ) {
    return this.create({
      category: 'system',
      ...options,
      userId,
      type: MESSAGE_TYPE.SYSTEM,
      title,
      content,
    });
  }

  async ensureWelcome(userId: number) {
    await this.system(userId, '欢迎来到毛与叶', '从记录第一位小伙伴开始。', {
      dedupeKey: `welcome:${userId}`,
      page: '/pages/index',
    });
  }

  async updatePush(ids: number[], outcome: PushOutcome) {
    if (!ids.length) return;
    await this.messageInfoEntity.update(
      { id: In(ids) },
      {
        pushStatus: outcome.status,
        pushChannel: outcome.channel,
        pushError: outcome.error ? String(outcome.error).slice(0, 255) : null,
      }
    );
  }

  async list(userId: number, query: { type?: any; page?: any; size?: any }) {
    await this.ensureWelcome(userId);
    const page = Math.max(1, Number(query.page) || 1);
    const size = Math.min(50, Math.max(1, Number(query.size) || 20));
    const where: any = { userId };
    if (query.type !== undefined && query.type !== null && query.type !== '') {
      where.type = Number(query.type);
    }
    const [list, total] = await this.messageInfoEntity.findAndCount({
      where,
      order: { id: 'DESC' },
      skip: (page - 1) * size,
      take: size,
    });
    return {
      list: list.map(item => ({
        ...item,
        extra: item.extra ? this.parse(item.extra) : null,
        pushError: undefined,
      })),
      pagination: { page, size, total },
    };
  }

  async unread(userId: number) {
    await this.ensureWelcome(userId);
    const rows = await this.messageInfoEntity
      .createQueryBuilder('a')
      .select('a.type', 'type')
      .addSelect('COUNT(*)', 'count')
      .where('a.userId = :userId', { userId })
      .andWhere('a.readFlag = 0')
      .groupBy('a.type')
      .getRawMany();
    const count = (type: number) =>
      Number(rows.find(r => Number(r.type) === type)?.count || 0);
    const remind = count(MESSAGE_TYPE.REMIND);
    const system = count(MESSAGE_TYPE.SYSTEM);
    return { total: remind + system, remind, system };
  }

  async read(userId: number, ids: any) {
    const list = toIds(undefined, ids);
    if (!list.length) return;
    await this.messageInfoEntity.update({ userId, id: In(list) }, { readFlag: 1 });
  }

  async readAll(userId: number, type?: any) {
    const where: any = { userId, readFlag: 0 };
    if (type !== undefined && type !== null && type !== '') where.type = Number(type);
    await this.messageInfoEntity.update(where, { readFlag: 1 });
  }

  /** 某个对象的提醒已处理（浇水、记录了疫苗等），标记相关提醒已读 */
  async readBiz(userId: number, bizType: string, bizId: number, category?: string) {
    const where: any = { userId, bizType, bizId, readFlag: 0 };
    if (category) where.category = category;
    await this.messageInfoEntity.update(where, { readFlag: 1 });
  }

  async readKey(userId: number, dedupeKey: string) {
    await this.messageInfoEntity.update({ userId, dedupeKey, readFlag: 0 }, { readFlag: 1 });
  }

  defaultSetting(userId: number) {
    return {
      userId,
      enabled: 1,
      remindTime: this.config?.remindTime || '09:00',
      water: 1,
      fertilize: 1,
      vaccine: 1,
      deworm: 1,
      medication: 1,
      advanceDays: this.config?.advanceDays ?? 7,
    } as MessageSettingEntity;
  }

  async setting(userId: number) {
    const row = await this.messageSettingEntity.findOneBy({ userId });
    return row || this.defaultSetting(userId);
  }

  async saveSetting(userId: number, data: any) {
    const current = await this.setting(userId);
    const next: any = { ...current };
    if (data.remindTime !== undefined) {
      if (!TIME_RE.test(String(data.remindTime))) {
        throw new CoolCommException('提醒时间格式应为 HH:mm');
      }
      next.remindTime = String(data.remindTime);
    }
    if (data.advanceDays !== undefined) {
      const days = Number(data.advanceDays);
      if (!ADVANCE_DAYS.includes(days)) throw new CoolCommException('提前天数只能是 7、3 或 0');
      next.advanceDays = days;
    }
    for (const key of ['enabled', ...REMIND_SWITCHES]) {
      if (data[key] !== undefined) next[key] = data[key] ? 1 : 0;
    }
    delete next.createTime;
    delete next.updateTime;
    if (current.id) {
      await this.messageSettingEntity.update(current.id, next);
    } else {
      try {
        await this.messageSettingEntity.insert(next);
      } catch (e) {
        if (!isDuplicateError(e)) throw e;
        await this.messageSettingEntity.update({ userId }, next);
      }
    }
    return this.setting(userId);
  }

  async settingsMap(): Promise<Map<number, MessageSettingEntity>> {
    const rows = await this.messageSettingEntity.find();
    return new Map(rows.map(row => [row.userId, row]));
  }

  /** 延后提醒：days 天后（或指定日期）再提醒，最长 30 天 */
  async snooze(userId: number, bizType: string, bizId: number, until?: string, days?: number) {
    const now = today();
    const date = until || addDays(now, Number(days) || 1);
    if (!isDate(date) || date <= now || date > addDays(now, 30)) {
      throw new CoolCommException('请选择明天到 30 天内的日期');
    }
    if (bizType === 'plant') {
      if (!(await this.plantInfoEntity.countBy({ id: Number(bizId), userId }))) {
        throw new CoolCommException('植物不存在');
      }
    } else if (bizType === 'pet_health') {
      if (!(await this.petHealthEntity.countBy({ id: Number(bizId), userId }))) {
        throw new CoolCommException('记录不存在');
      }
    } else {
      throw new CoolCommException('不支持延后的提醒');
    }
    const exists = await this.messageSnoozeEntity.findOneBy({ bizType, bizId: Number(bizId) });
    if (exists) {
      await this.messageSnoozeEntity.update(exists.id, { userId, untilDate: date });
    } else {
      await this.messageSnoozeEntity.insert({ userId, bizType, bizId: Number(bizId), untilDate: date });
    }
    await this.readBiz(userId, bizType, Number(bizId));
    return { untilDate: date };
  }

  /** date 当天仍在延后期内的对象 ID */
  async snoozedIds(bizType: string, date: string) {
    const rows = await this.messageSnoozeEntity.find({
      where: { bizType, untilDate: MoreThan(date) },
      select: ['bizId'],
    });
    return new Set(rows.map(r => r.bizId));
  }

  /** 后台群发系统消息 */
  async broadcast(userIds: number[], title: string, content: string) {
    const rows = userIds.map(userId => ({
      userId,
      type: MESSAGE_TYPE.SYSTEM,
      category: 'system',
      title,
      content,
      readFlag: 0,
      pushStatus: PUSH_STATUS.NONE,
    }));
    for (let i = 0; i < rows.length; i += 500) {
      await this.messageInfoEntity.insert(rows.slice(i, i + 500) as any);
    }
    return rows.length;
  }

  private parse(value: string) {
    try {
      return JSON.parse(value);
    } catch (e) {
      return null;
    }
  }
}
