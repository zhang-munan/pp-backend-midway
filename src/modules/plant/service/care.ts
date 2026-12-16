import { Config, Inject, Provide } from '@midwayjs/core';
import { InjectEntityModel } from '@midwayjs/typeorm';
import { CoolCommException } from '@cool-midway/core';
import { Between, In, Repository } from 'typeorm';
import * as moment from 'moment';
import { PlantInfoEntity } from '../entity/info';
import { PlantCareEntity } from '../entity/care';
import { PlantSpeciesEntity } from '../entity/species';
import { addDays, diffDays, isDate, monthOf, today } from '../../../comm/date';
import { MemberService } from '../../member/service/info';
import { MessageService } from '../../message/service/info';
import { saveRecordMedia, dropLinks, isVideo, urls } from '../../user/service/album';
import { FamilyAccessService } from '../../family/service/access';

type Season = 'summer' | 'winter';
type SpeciesLike = Pick<PlantSpeciesEntity, 'waterCycleDays' | 'seasonAdjust'> | null;

const DEFAULT_SEASON = {
  summer: { months: [6, 7, 8], ratio: 0.75 },
  winter: { months: [12, 1, 2], ratio: 1.5 },
};
/** 1施肥 2换盆 3拍照 4其他 5晒太阳；浇水走 water() */
const CARE_TYPES = [1, 2, 3, 4, 5];
const MILESTONES = ['新叶', '开花', '长高', '换盆', '结果'];

export function parseSeasonAdjust(value?: string | null): Partial<Record<Season, number>> | null {
  if (!value) return null;
  try {
    const data = JSON.parse(value);
    return data && typeof data === 'object' ? data : null;
  } catch (e) {
    return null;
  }
}

/**
 * 植物养护服务
 */
@Provide()
export class PlantCareService {
  @Config('module.plant.season')
  seasonConfig;

  @InjectEntityModel(PlantInfoEntity)
  plantInfoEntity: Repository<PlantInfoEntity>;

  @InjectEntityModel(PlantCareEntity)
  plantCareEntity: Repository<PlantCareEntity>;

  @InjectEntityModel(PlantSpeciesEntity)
  plantSpeciesEntity: Repository<PlantSpeciesEntity>;

  @Inject()
  memberService: MemberService;

  @Inject()
  messageService: MessageService;

  @Inject()
  familyAccessService: FamilyAccessService;

  /** 自己的植物，或家庭主人共享给我的植物（只读） */
  async readablePlant(plantId: number, userId: number) {
    const plant =
      (await this.plantInfoEntity.findOneBy({ id: Number(plantId), userId })) ||
      (await this.familyAccessService.readablePlant(plantId, userId));
    if (!plant) throw new CoolCommException('植物不存在');
    return plant;
  }

  seasonOf(date: string): Season | null {
    const season = this.seasonConfig || DEFAULT_SEASON;
    const month = monthOf(date);
    if (season.summer.months.includes(month)) return 'summer';
    if (season.winter.months.includes(month)) return 'winter';
    return null;
  }

  /**
   * 某天开始的实际浇水周期：开启季节自适应时，夏季缩短、冬季延长。
   * 品种有 seasonAdjust 时按「季节天数 / 品种基准天数」等比换算到用户自己的周期
   */
  effectiveCycle(plant: Partial<PlantInfoEntity>, from: string, species?: SpeciesLike) {
    const base = Number(plant.waterCycleDays) || 5;
    if (Number(plant.autoSeason ?? 1) !== 1) return base;
    const season = this.seasonOf(from);
    if (!season) return base;
    const adjust = parseSeasonAdjust(species?.seasonAdjust);
    const ratio =
      adjust?.[season] && species?.waterCycleDays
        ? Number(adjust[season]) / Number(species.waterCycleDays)
        : (this.seasonConfig || DEFAULT_SEASON)[season].ratio;
    return Math.min(365, Math.max(1, Math.round(base * ratio)));
  }

  async findSpecies(plant: Partial<PlantInfoEntity>) {
    if (plant.speciesId) return this.plantSpeciesEntity.findOne({ where: { id: plant.speciesId } });
    if (plant.speciesName) {
      return this.plantSpeciesEntity.findOne({ where: { name: plant.speciesName, status: 1 } });
    }
    return null;
  }

  /**
   * 重算下次浇水与施肥日期。浇水：按上次浇水 + 当季周期；从未浇过水的保持原到期日（默认建档当天）。
   * 施肥：按上次施肥 + 周期；从未施过肥的从设置当天起算
   */
  async refreshSchedule(plant: PlantInfoEntity, species?: SpeciesLike) {
    if (plant.lastWaterDate) {
      if (species === undefined) species = await this.findSpecies(plant);
      plant.nextWaterDate = addDays(
        plant.lastWaterDate,
        this.effectiveCycle(plant, plant.lastWaterDate, species)
      );
    } else if (!plant.nextWaterDate) {
      plant.nextWaterDate = today();
    }
    const fertilize = Number(plant.fertilizeCycleDays) || 0;
    if (fertilize <= 0) plant.nextFertilizeDate = null;
    else if (plant.lastFertilizeDate) plant.nextFertilizeDate = addDays(plant.lastFertilizeDate, fertilize);
    else if (!plant.nextFertilizeDate) plant.nextFertilizeDate = addDays(today(), fertilize);
  }

  /**
   * 添加植物：按品种库或默认周期初始化浇水/施肥计划
   */
  async addPlant(userId: number, data: any) {
    if (!data.name?.trim()) throw new CoolCommException('请填写植物昵称');
    const species = data.speciesName
      ? await this.plantSpeciesEntity.findOne({ where: { name: String(data.speciesName), status: 1 } })
      : null;
    // 用户填写的周期优先于品种建议
    const cycle = data.waterCycleDays != null ? Number(data.waterCycleDays) : species?.waterCycleDays || 5;
    if (!Number.isInteger(cycle) || cycle < 1 || cycle > 365) {
      throw new CoolCommException('浇水周期应为 1–365 天');
    }
    const fertilize =
      data.fertilizeCycleDays != null ? Number(data.fertilizeCycleDays) : species?.fertilizeCycleDays || 0;
    if (!Number.isInteger(fertilize) || fertilize < 0 || fertilize > 365) {
      throw new CoolCommException('施肥周期应为 0–365 天');
    }
    const now = today();
    const lastWaterDate = data.lastWaterDate || null;
    if (lastWaterDate && (!isDate(lastWaterDate) || lastWaterDate > now)) {
      throw new CoolCommException('请填写有效的上次浇水日期');
    }
    if (data.arriveDate && (!isDate(data.arriveDate) || data.arriveDate > now)) {
      throw new CoolCommException('到家日期无效');
    }
    await this.memberService.assertBenefit(userId, 'plantCount');
    const draft = {
      name: data.name.trim().slice(0, 50),
      speciesName: data.speciesName || null,
      speciesId: species?.id || null,
      avatar: data.avatar,
      location: data.location ?? 0,
      arriveDate: data.arriveDate || null,
      description: data.description,
      fertilizeCycleDays: fertilize,
      autoSeason: data.autoSeason === undefined ? 1 : Number(data.autoSeason) ? 1 : 0,
      userId,
      waterCycleDays: cycle,
      lastWaterDate,
      nextWaterDate: null,
      nextFertilizeDate: null,
    } as PlantInfoEntity;
    await this.refreshSchedule(draft, species);
    const plant = await this.plantInfoEntity.save(draft);
    // 建档不能凭空制造一次浇水
    if (lastWaterDate) {
      await this.plantCareEntity.save({
        userId,
        plantId: plant.id,
        type: 0,
        occurDate: lastWaterDate,
        remark: '建档时填写的上次浇水',
      });
    }
    return plant;
  }

  /**
   * 浇水打卡：更新档案并生成记录
   */
  async water(userId: number, plantId: number, date?: string, media: string[] = [], remark = '') {
    const plant = await this.plantInfoEntity.findOneBy({
      id: Number(plantId),
      userId,
    });
    if (!plant) throw new CoolCommException('植物不存在');
    const now = today();
    const day = date || now;
    if (!isDate(day) || day > now) {
      throw new CoolCommException('浇水日期无效');
    }
    if (plant.lastWaterDate === day) {
      if (media.length || remark) {
        const r = await this.plantCareEntity.findOneBy({
          plantId: plant.id,
          userId,
          type: 0,
          occurDate: day,
        });
        if (!r) throw new CoolCommException('当天没有浇水记录');
        const old = r.attachments ? urls(r.attachments) : r.photo ? [r.photo] : [],
          all = urls([...old, ...media]);
        await saveRecordMedia(
          this.plantCareEntity,
          {
            ...r,
            remark: remark || r.remark,
            attachments: all.length ? JSON.stringify(all) : null,
            photo: all.find(v => !isVideo(v)) || null,
          },
          'plant',
          old
        );
      }
      return { nextWaterDate: plant.nextWaterDate };
    }
    await saveRecordMedia(
      this.plantCareEntity,
      {
        userId,
        plantId: plant.id,
        type: 0,
        occurDate: day,
        remark: remark || null,
        attachments: media.length ? JSON.stringify(media) : null,
        photo: media.find(v => !isVideo(v)) || null,
      },
      'plant'
    );
    if (!plant.lastWaterDate || day > plant.lastWaterDate) {
      plant.lastWaterDate = day;
      await this.refreshSchedule(plant);
      await this.plantInfoEntity.save(plant);
    }
    await this.messageService.readBiz(userId, 'plant', plant.id, 'water');
    return { nextWaterDate: plant.nextWaterDate };
  }

  /**
   * 施肥 / 换盆 / 拍照 / 晒太阳 / 其他养护记录；浇水走 water() 以便重算浇水计划
   */
  async addCare(userId: number, data: any) {
    const type = Number(data.type);
    const media = urls(
      data.media ||
        (typeof data.photo === 'string' && data.photo.includes('/maoyu/users/') ? [data.photo] : [])
    );
    if (type === 0)
      return this.water(
        userId,
        data.plantId,
        data.occurDate,
        media,
        String(data.remark || '')
          .trim()
          .slice(0, 500)
      );
    if (!CARE_TYPES.includes(type)) throw new CoolCommException('养护类型无效');
    const plant = await this.plantInfoEntity.findOneBy({ id: Number(data.plantId), userId });
    if (!plant) throw new CoolCommException('植物不存在');
    const day = data.occurDate || today();
    if (!isDate(day) || day > today()) throw new CoolCommException('日期无效');
    const height =
      data.height === undefined || data.height === null || data.height === '' ? null : Number(data.height);
    if (height !== null && (!Number.isFinite(height) || height <= 0 || height > 2000)) {
      throw new CoolCommException('请填写有效的植株高度（cm）');
    }
    const milestone = MILESTONES.includes(data.milestone) ? data.milestone : null;
    const remark = String(data.remark || '')
      .trim()
      .slice(0, 500);
    if (type === 3 && !media.length && !data.photo && height === null && !milestone && !remark) {
      throw new CoolCommException('请添加一项成长内容');
    }
    const record = await saveRecordMedia(
      this.plantCareEntity,
      {
        userId,
        plantId: plant.id,
        type,
        occurDate: day,
        attachments: media.length ? JSON.stringify(media) : null,
        photo: media.length
          ? media.find(v => !isVideo(v)) || null
          : data.photo
          ? String(data.photo).slice(0, 500)
          : null,
        height: height === null ? null : Math.round(height * 10) / 10,
        milestone: milestone || (type === 2 ? '换盆' : null),
        remark: remark || null,
      },
      'plant'
    );
    if (type === 1 && (!plant.lastFertilizeDate || day >= plant.lastFertilizeDate)) {
      plant.lastFertilizeDate = day;
      await this.refreshSchedule(plant);
      await this.plantInfoEntity.save(plant);
      await this.messageService.readBiz(userId, 'plant', plant.id, 'fertilize');
    }
    return record;
  }

  /**
   * 删除一条养护记录；删的是浇水/施肥时回退到剩余记录里最近的一次
   */
  async removeCare(userId: number, id: number) {
    const record = await this.plantCareEntity.findOneBy({ id: Number(id), userId });
    if (!record) throw new CoolCommException('记录不存在');
    await this.plantCareEntity.delete({ id: record.id, userId });
    if (record.attachments || record.photo)
      await this.plantCareEntity.manager.transaction(m =>
        dropLinks(m, userId, 'plant', { recordId: record.id })
      );
    if (record.type === 0 || record.type === 1) {
      const plant = await this.plantInfoEntity.findOneBy({ id: record.plantId, userId });
      if (plant) {
        const last = await this.plantCareEntity.findOne({
          where: { plantId: plant.id, type: record.type, userId },
          order: { occurDate: 'DESC' },
        });
        if (record.type === 0) {
          plant.lastWaterDate = last?.occurDate || null;
          plant.nextWaterDate = plant.lastWaterDate ? null : today();
        } else {
          plant.lastFertilizeDate = last?.occurDate || null;
          plant.nextFertilizeDate = null;
        }
        await this.refreshSchedule(plant);
        await this.plantInfoEntity.save(plant);
      }
    }
    return true;
  }

  /**
   * 撤销今日浇水（误点）
   */
  async undoWater(userId: number, plantId: number) {
    const now = today();
    const plant = await this.plantInfoEntity.findOneBy({ id: Number(plantId), userId });
    if (!plant) return true;
    await this.plantCareEntity.manager.transaction(async m => {
      await m.delete(PlantCareEntity, { userId, plantId: plant.id, type: 0, occurDate: now });
      await dropLinks(m, userId, 'plant', { profileId: plant.id, day: now, source: 'water' });
    });
    // 回退到上一次浇水记录
    const last = await this.plantCareEntity.findOne({
      where: { plantId: plant.id, type: 0, userId },
      order: { occurDate: 'DESC' },
    });
    plant.lastWaterDate = last?.occurDate || null;
    plant.nextWaterDate = plant.lastWaterDate
      ? null
      : String(plant.createTime).slice(0, 10);
    await this.refreshSchedule(plant);
    await this.plantInfoEntity.save(plant);
    return true;
  }

  /**
   * 待浇水列表（今天该浇 + 已超期）
   */
  async waterReminders(userId: number) {
    const now = today();
    const plants = await this.plantInfoEntity.find({
      where: { userId, status: 0 },
    });
    return plants
      .filter(p => p.nextWaterDate && p.nextWaterDate <= now)
      .map(p => ({
        id: p.id,
        name: p.name,
        speciesName: p.speciesName,
        avatar: p.avatar,
        location: p.location,
        nextWaterDate: p.nextWaterDate,
        overdueDays: diffDays(now, p.nextWaterDate),
      }))
      .sort((a, b) => b.overdueDays - a.overdueDays);
  }

  /**
   * 待施肥列表（今天该施 + 已超期）
   */
  async fertilizeReminders(userId: number) {
    const now = today();
    const plants = await this.plantInfoEntity.find({ where: { userId, status: 0 } });
    return plants
      .filter(p => p.fertilizeCycleDays > 0 && p.nextFertilizeDate && p.nextFertilizeDate <= now)
      .map(p => ({
        id: p.id,
        name: p.name,
        speciesName: p.speciesName,
        avatar: p.avatar,
        nextFertilizeDate: p.nextFertilizeDate,
        overdueDays: diffDays(now, p.nextFertilizeDate),
      }))
      .sort((a, b) => b.overdueDays - a.overdueDays);
  }

  /**
   * 养护时间线
   */
  async timeline(userId: number, plantId: number) {
    const plant = await this.readablePlant(plantId, userId);
    return this.plantCareEntity.find({
      where: { plantId: plant.id },
      order: { occurDate: 'DESC', id: 'DESC' },
    });
  }

  /**
   * 养护月历：当月已完成的记录 + 从今天起推算的浇水/施肥计划（超期的计划放在今天）
   */
  async calendar(userId: number, month?: string, plantId?: number) {
    const m = /^\d{4}-(0[1-9]|1[0-2])$/.test(month || '') ? month : today().slice(0, 7);
    const start = `${m}-01`;
    const end = moment(start, 'YYYY-MM-DD').endOf('month').format('YYYY-MM-DD');
    const now = today();
    const where: any = { userId };
    if (plantId) where.id = Number(plantId);
    const plants = await this.plantInfoEntity.find({ where });
    const result = { month: m, today: now, days: {} as Record<string, { done: number[]; todo: number[] }>, records: [], plans: [] };
    if (!plants.length) return result;
    const brief = (p: PlantInfoEntity) => ({
      plantId: p.id,
      plantName: p.name,
      speciesName: p.speciesName,
      avatar: p.avatar,
    });
    const plantMap = new Map(plants.map(p => [p.id, p]));
    const records = await this.plantCareEntity.find({
      where: { plantId: In([...plantMap.keys()]), occurDate: Between(start, end) },
      order: { occurDate: 'ASC', id: 'ASC' },
    });
    const speciesIds = [...new Set(plants.map(p => p.speciesId).filter(Boolean))];
    const speciesMap = new Map(
      (speciesIds.length ? await this.plantSpeciesEntity.find({ where: { id: In(speciesIds) } }) : []).map(s => [
        s.id,
        s,
      ])
    );
    const plans: any[] = [];
    if (end >= now) {
      for (const p of plants.filter(p => p.status === 0)) {
        const species = speciesMap.get(p.speciesId) || null;
        const project = (first: string | null, type: number, step: (d: string) => number) => {
          if (!first) return;
          const overdue = first < now ? diffDays(now, first) : 0;
          let d = first < now ? now : first;
          for (let guard = 0; d <= end && guard < 62; guard++) {
            if (d >= start) plans.push({ date: d, type, overdueDays: d === now ? overdue : 0, ...brief(p) });
            d = addDays(d, Math.max(1, step(d)));
          }
        };
        project(p.nextWaterDate, 0, d => this.effectiveCycle(p, d, species));
        if (p.fertilizeCycleDays > 0) {
          const nextFertilize =
            p.nextFertilizeDate || (p.lastFertilizeDate ? addDays(p.lastFertilizeDate, p.fertilizeCycleDays) : null);
          project(nextFertilize, 1, () => p.fertilizeCycleDays);
        }
      }
    }
    const mark = (date: string, key: 'done' | 'todo', type: number) => {
      const day = (result.days[date] = result.days[date] || { done: [], todo: [] });
      if (!day[key].includes(type)) day[key].push(type);
    };
    records.forEach(r => mark(r.occurDate, 'done', r.type));
    plans.forEach(p => mark(p.date, 'todo', p.type));
    result.records = records.map(r => ({ ...r, ...brief(plantMap.get(r.plantId)) }));
    result.plans = plans.sort((a, b) => a.date.localeCompare(b.date) || a.type - b.type);
    return result;
  }

  /**
   * 生长记录：带照片的记录、首末高度变化与一句话总结
   */
  async growth(userId: number, plantId: number) {
    const plant = await this.readablePlant(plantId, userId);
    const list = (
      await this.plantCareEntity.find({
        where: { plantId: plant.id },
        order: { occurDate: 'ASC', id: 'ASC' },
      })
    ).filter(
      r => r.type === 3 || r.photo || (r.attachments && r.attachments !== '[]') || r.height || r.milestone
    );
    const heights = list.filter(r => Number(r.height) > 0);
    const first = heights[0];
    const last = heights[heights.length - 1];
    const heightChange =
      first && last && first !== last ? Math.round((Number(last.height) - Number(first.height)) * 10) / 10 : null;
    const start = plant.arriveDate || String(plant.createTime || today()).slice(0, 10);
    const days = Math.max(0, diffDays(today(), start));
    const newLeaves = list.filter(r => r.milestone === '新叶').length;
    const parts = [`到家 ${days} 天`];
    if (heightChange && heightChange > 0) parts.push(`长高了 ${heightChange}cm`);
    if (newLeaves) parts.push(`新长了 ${newLeaves} 片叶`);
    return {
      plant: {
        id: plant.id,
        name: plant.name,
        speciesName: plant.speciesName,
        avatar: plant.avatar,
        arriveDate: plant.arriveDate,
      },
      days,
      newLeaves,
      heightChange,
      summary: parts.join('，'),
      photos: list
        .flatMap(r =>
          (r.attachments ? urls(r.attachments) : [r.photo])
            .filter(src => src && !isVideo(src))
            .map(photo => ({ ...r, photo }))
        )
        .reverse(),
      records: list.reverse().map(r => ({ ...r, media: urls(r.attachments) })),
    };
  }
}
