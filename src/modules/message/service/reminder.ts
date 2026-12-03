import { ILogger, Inject, Provide } from '@midwayjs/core';
import { InjectEntityModel } from '@midwayjs/typeorm';
import { In, Repository } from 'typeorm';
import * as moment from 'moment';
import { PetHealthEntity } from '../../pet/entity/health';
import { PetDoseLogEntity } from '../../pet/entity/dose';
import { PetInfoEntity } from '../../pet/entity/info';
import { PlantInfoEntity } from '../../plant/entity/info';
import { MessageSettingEntity } from '../entity/setting';
import { MessageDraft, MessageService } from './info';
import { TemplateKey, WxNotifyService } from './notify';
import { addDays, diffDays, now } from '../../../comm/date';

export interface ReminderItem {
  draft: MessageDraft;
  templateKey: TemplateKey;
  /** 推送里展示的对象名 */
  name: string;
  date: string;
  time?: string;
}

const HEALTH_LABEL = { 0: '疫苗', 1: '驱虫' };
const HEALTH_CATEGORY = { 0: 'vaccine', 1: 'deworm' };
/** 用药提醒允许的补发窗口（分钟），覆盖一次任务漏跑 */
const DOSE_WINDOW_MINUTES = 30;

/**
 * 定时提醒：生成站内消息并推送。dedupeKey 保证多实例、重复执行也只提醒一次
 */
@Provide()
export class ReminderService {
  @InjectEntityModel(PetHealthEntity)
  petHealthEntity: Repository<PetHealthEntity>;

  @InjectEntityModel(PlantInfoEntity)
  plantInfoEntity: Repository<PlantInfoEntity>;

  @InjectEntityModel(PetDoseLogEntity)
  petDoseLogEntity: Repository<PetDoseLogEntity>;

  @Inject()
  messageService: MessageService;

  @Inject()
  wxNotifyService: WxNotifyService;

  @Inject()
  logger: ILogger;

  /** 每日提醒：到达用户设定的提醒时间后生成当天提醒，并给每位用户推送一条汇总 */
  async runDaily(at: moment.Moment = now()) {
    const date = at.format('YYYY-MM-DD');
    const hhmm = at.format('HH:mm');
    const settings = await this.messageService.settingsMap();
    const pick = (userId: number) =>
      settings.get(userId) || this.messageService.defaultSetting(userId);
    const items = [
      ...(await this.healthItems(date, pick)),
      ...(await this.plantItems(date, pick)),
    ].filter(item => (item.time || pick(item.draft.userId).remindTime) <= hhmm);
    return this.deliver(items, true);
  }

  /** 用药按顿提醒：疗程内每个用药时间点提醒一次 */
  async runMedication(at: moment.Moment = now()) {
    const date = at.format('YYYY-MM-DD');
    const hhmm = at.format('HH:mm');
    const from = at.clone().subtract(DOSE_WINDOW_MINUTES, 'minutes');
    const since = from.format('YYYY-MM-DD') === date ? from.format('HH:mm') : '00:00';
    const settings = await this.messageService.settingsMap();
    const rows = await this.petHealthEntity
      .createQueryBuilder('h')
      .innerJoin(PetInfoEntity, 'p', 'p.id = h.petId')
      .select([
        'h.id AS id',
        'h.userId AS userId',
        'h.petId AS petId',
        'h.itemName AS itemName',
        'h.value AS value',
        'h.unit AS unit',
        'h.dosage AS dosage',
        'h.doseTimes AS doseTimes',
        'p.name AS petName',
        'p.avatar AS avatar',
      ])
      .where('h.type = 3')
      .andWhere('h.remind = 1')
      .andWhere('p.status = 0')
      .andWhere('h.doseTimes IS NOT NULL')
      .andWhere('h.occurDate <= :date', { date })
      .andWhere('(h.endDate >= :date OR (h.endDate IS NULL AND h.occurDate = :date))', { date })
      .getRawMany();
    const taken = new Set(
      rows.length
        ? (
            await this.petDoseLogEntity.find({
              where: { healthId: In(rows.map(r => Number(r.id))), doseDate: date },
            })
          ).map(l => `${l.healthId}:${l.doseTime}`)
        : []
    );
    const items: ReminderItem[] = [];
    for (const row of rows) {
      const setting = settings.get(Number(row.userId));
      if (setting && !setting.medication) continue;
      for (const time of this.parseTimes(row.doseTimes)) {
        if (time > hhmm || time <= since || taken.has(`${row.id}:${time}`)) continue;
        const dose = row.dosage
          ? ` ${row.dosage}`
          : row.value
          ? ` ${Number(row.value)}${row.unit || ''}`
          : '';
        items.push({
          templateKey: 'medication',
          name: row.petName,
          date,
          time: `${date} ${time}`,
          draft: {
            userId: Number(row.userId),
            category: 'medication',
            title: `该给${row.petName}喂药啦`,
            content: `${row.itemName}${dose} · ${time}`,
            image: row.avatar,
            bizType: 'pet_health',
            bizId: Number(row.id),
            page: `/package-user/medication?petId=${row.petId}`,
            dedupeKey: `med:${row.id}:${date}:${time}`,
          },
        });
      }
    }
    return this.deliver(items, false);
  }

  /** 疫苗/驱虫：提前 N 天、当天、逾期后每 7 天（最多 4 周） */
  async healthItems(date: string, pick: (userId: number) => MessageSettingEntity) {
    const snoozed = await this.messageService.snoozedIds('pet_health', date);
    const rows = await this.petHealthEntity
      .createQueryBuilder('h')
      .innerJoin(PetInfoEntity, 'p', 'p.id = h.petId')
      .select([
        'h.id AS id',
        'h.userId AS userId',
        'h.petId AS petId',
        'h.type AS type',
        'h.itemName AS itemName',
        'h.nextDate AS nextDate',
        'p.name AS petName',
        'p.avatar AS avatar',
      ])
      .where('h.type IN (0, 1)')
      .andWhere('h.closed = 0')
      .andWhere('h.remind = 1')
      .andWhere('p.status = 0')
      .andWhere('h.nextDate BETWEEN :from AND :to', {
        from: addDays(date, -28),
        to: addDays(date, 7),
      })
      .getRawMany();
    const items: ReminderItem[] = [];
    for (const row of rows) {
      const type = Number(row.type);
      const category = HEALTH_CATEGORY[type];
      const setting = pick(Number(row.userId));
      if (!setting[category] || snoozed.has(Number(row.id))) continue;
      const days = diffDays(row.nextDate, date);
      const advance = Number(setting.advanceDays);
      const due =
        (advance > 0 && days === advance) || days === 0 || (days < 0 && -days % 7 === 0);
      if (!due) continue;
      const label = HEALTH_LABEL[type];
      const title =
        days > 0
          ? `${row.petName}${label}还有${days}天`
          : days === 0
          ? `今天该给${row.petName}${type === 0 ? '打疫苗' : '驱虫'}啦`
          : `${row.petName}${label}已逾期${-days}天`;
      items.push({
        templateKey: 'care',
        name: row.petName,
        date: row.nextDate,
        draft: {
          userId: Number(row.userId),
          category,
          title,
          content: `${row.itemName} · 计划 ${row.nextDate}`,
          image: row.avatar,
          bizType: 'pet_health',
          bizId: Number(row.id),
          page: `/package-user/pet-records?petId=${row.petId}&type=${type}`,
          dedupeKey: `${category}:${row.id}:${date}`,
        },
      });
    }
    return items;
  }

  /** 浇水到期当天提醒、超期每天提醒；施肥到期当天及之后每 7 天提醒 */
  async plantItems(date: string, pick: (userId: number) => MessageSettingEntity) {
    const snoozed = await this.messageService.snoozedIds('plant', date);
    const plants = await this.plantInfoEntity
      .createQueryBuilder('a')
      .where('a.status = 0')
      .andWhere('(a.nextWaterDate <= :date OR (a.fertilizeCycleDays > 0 AND (a.nextFertilizeDate <= :date OR a.nextFertilizeDate IS NULL)))', { date })
      .getMany();
    const items: ReminderItem[] = [];
    for (const plant of plants) {
      if (snoozed.has(plant.id)) continue;
      const setting = pick(plant.userId);
      const base = {
        userId: plant.userId,
        image: plant.avatar,
        bizType: 'plant',
        bizId: plant.id,
      };
      if (
        setting.water &&
        plant.nextWaterDate &&
        plant.nextWaterDate <= date &&
        (plant.nextWaterDate === date || plant.waterOverdueRemind !== 0)
      ) {
        const overdue = diffDays(date, plant.nextWaterDate);
        items.push({
          templateKey: 'care',
          name: plant.name,
          date,
          time: plant.waterRemindTime || undefined,
          draft: {
            ...base,
            category: 'water',
            title: overdue > 0 ? `${plant.name}已经${overdue}天没浇水了` : `该给${plant.name}浇水啦`,
            content: `${plant.speciesName || '绿植'} · 先摸摸土壤，干了再浇`,
            page: `/package-user/reminder?plantId=${plant.id}&kind=water`,
            dedupeKey: `water:${plant.id}:${date}`,
          },
        });
      }
      const fertilizeDue = this.fertilizeDue(plant);
      if (
        setting.fertilize &&
        fertilizeDue &&
        fertilizeDue <= date &&
        diffDays(date, fertilizeDue) % 7 === 0
      ) {
        items.push({
          templateKey: 'care',
          name: plant.name,
          date,
          draft: {
            ...base,
            category: 'fertilize',
            title: `该给${plant.name}施肥啦`,
            content: `每 ${plant.fertilizeCycleDays} 天施肥一次，薄肥勤施`,
            page: `/package-user/reminder?plantId=${plant.id}&kind=fertilize`,
            dedupeKey: `fertilize:${plant.id}:${date}`,
          },
        });
      }
    }
    return items;
  }

  fertilizeDue(plant: PlantInfoEntity): string | null {
    if (!plant.fertilizeCycleDays) return null;
    if (plant.nextFertilizeDate) return plant.nextFertilizeDate;
    if (!plant.lastFertilizeDate) return null;
    return addDays(plant.lastFertilizeDate, plant.fertilizeCycleDays);
  }

  /** 写入消息并推送；summary 时每位用户只推一条汇总，节省订阅次数 */
  async deliver(items: ReminderItem[], summary: boolean) {
    const created = new Map<number, { item: ReminderItem; id: number; page?: string }[]>();
    for (const item of items) {
      const message = await this.messageService.create(item.draft);
      if (!message) continue;
      const list = created.get(item.draft.userId) || [];
      list.push({ item, id: message.id, page: item.draft.page });
      created.set(item.draft.userId, list);
    }
    let count = 0;
    for (const [userId, list] of created) {
      count += list.length;
      const groups = summary ? [list] : list.map(entry => [entry]);
      for (const group of groups) {
        try {
          const first = group[0];
          const many = group.length > 1;
          const outcome = await this.wxNotifyService.push(userId, {
            templateKey: first.item.templateKey,
            title: many ? `今天有${group.length}项照顾待办` : first.item.draft.title,
            content: many
              ? Array.from(new Set(group.map(g => g.item.name))).join('、')
              : first.item.draft.content,
            name: first.item.name,
            date: first.item.date,
            time: first.item.time,
            page: many ? '/package-user/notifications' : first.page,
          });
          await this.messageService.updatePush(
            group.map(g => g.id),
            outcome
          );
        } catch (e) {
          this.logger.warn(`提醒推送失败 userId=${userId}：${e.message}`);
        }
      }
    }
    return count;
  }

  private parseTimes(value: string): string[] {
    try {
      const list = JSON.parse(value);
      return Array.isArray(list)
        ? Array.from(new Set(list.map(String).filter(t => /^([01]\d|2[0-3]):[0-5]\d$/.test(t)))).sort()
        : [];
    } catch (e) {
      return [];
    }
  }
}
