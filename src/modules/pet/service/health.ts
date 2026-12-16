import { Provide, Inject, Config } from '@midwayjs/core';
import { InjectEntityModel } from '@midwayjs/typeorm';
import { CoolCommException } from '@cool-midway/core';
import { Between, In, IsNull, Not, Repository } from 'typeorm';
import * as moment from 'moment';
import { PetInfoEntity } from '../entity/info';
import { PetHealthEntity } from '../entity/health';
import { PetDoseLogEntity } from '../entity/dose';
import { RecycleHelper } from '../../../comm/recycle';
import { addDays, diffDays, isDate, now, today } from '../../../comm/date';
import { MessageService, isDuplicateError } from '../../message/service/info';
import { MemberService } from '../../member/service/info';
import { saveRecordMedia, dropLinks, isVideo, urls } from '../../user/service/album';
import { FamilyAccessService } from '../../family/service/access';

/** 有下次日期、需要提醒的记录类型：疫苗、驱虫 */
export const CYCLE_TYPES = [0, 1];
export const SPECIES_NAMES = ['猫', '狗', '兔', '仓鼠', '鸟', '鱼', '爬宠', '其他'];
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const TIMELINE_KINDS = ['all', 'health', 'daily', 'photo'];

export function parseList(value: any): string[] {
  if (Array.isArray(value)) return value.filter(v => v !== null && v !== '').map(String);
  if (typeof value !== 'string' || !value) return [];
  try {
    const list = JSON.parse(value);
    return Array.isArray(list) ? parseList(list) : [];
  } catch (e) {
    return [];
  }
}

export function parseTimes(value: any): string[] {
  return Array.from(new Set(parseList(value).filter(t => TIME_RE.test(t)))).sort();
}

function text(value: any, max: number) {
  const s = value === undefined || value === null ? '' : String(value).trim();
  return s ? s.slice(0, max) : null;
}

function blank(value: any) {
  return value === undefined || value === null || value === '';
}

/**
 * 宠物健康服务
 */
@Provide()
export class PetHealthService {
  @Config('module.pet')
  petConfig;

  @InjectEntityModel(PetInfoEntity)
  petInfoEntity: Repository<PetInfoEntity>;

  @InjectEntityModel(PetHealthEntity)
  petHealthEntity: Repository<PetHealthEntity>;

  @InjectEntityModel(PetDoseLogEntity)
  petDoseLogEntity: Repository<PetDoseLogEntity>;

  @Inject()
  recycleHelper: RecycleHelper;

  @Inject()
  messageService: MessageService;

  @Inject()
  memberService: MemberService;

  @Inject()
  familyAccessService: FamilyAccessService;

  /**
   * 校验宠物归属（可写）
   */
  async checkOwner(petId: number, userId: number) {
    return this.petInfoEntity.findOneBy({ id: Number(petId), userId });
  }

  /**
   * 校验宠物可读：自己的，或家庭主人共享给我的
   */
  async checkReadable(petId: number, userId: number) {
    return (
      (await this.checkOwner(petId, userId)) ||
      (await this.familyAccessService.readablePet(petId, userId))
    );
  }

  private async readablePet(petId: number, userId: number) {
    const pet = await this.checkReadable(petId, userId);
    if (!pet) throw new CoolCommException('宠物不存在');
    return pet;
  }

  /**
   * 同一条提醒链：疫苗按疫苗名，驱虫按体内/体外
   */
  chainKey(record: Partial<PetHealthEntity>) {
    return record.type === 1
      ? record.subType || record.itemName
      : record.itemName;
  }

  /**
   * 表单预设：按物种给出疫苗、驱虫、日常打卡与用药频率
   */
  presets(species?: number) {
    const conf = this.petConfig?.presets || {};
    const name = SPECIES_NAMES[Number(species)] || '';
    return {
      vaccine: conf.vaccine?.[name] || [],
      deworm: Object.entries(conf.deworm || {}).map(([key, v]: [string, any]) => ({
        name: key,
        subType: key.replace('驱虫', ''),
        cycleDays: v.cycleDays,
        unit: v.unit,
      })),
      dewormBrands: conf.dewormBrands || [],
      daily: [...(conf.daily?.common || []), ...(conf.daily?.[name] || [])],
      medicationFrequencies: conf.medicationFrequencies || [],
    };
  }

  /**
   * 新增健康记录：周期类记录自动推算下次日期，并接替同一提醒链上的旧提醒
   */
  async addRecord(userId: number, data: any) {
    const pet = await this.checkOwner(data.petId, userId);
    if (!pet) throw new CoolCommException('宠物不存在');
    const fields = { ...this.recordFields(data), userId, petId: pet.id, closed: 0 };
    const saved =
      fields.type === 5
        ? await saveRecordMedia(this.petHealthEntity, fields, 'pet')
        : await this.petHealthEntity.save(fields);
    await this.syncChain(saved);
    return this.present(saved);
  }

  async updateRecord(userId: number, data: any) {
    const record = await this.petHealthEntity.findOneBy({
      id: Number(data.id),
      userId,
    });
    if (!record) throw new CoolCommException('记录不存在');
    const fields = { ...record, ...this.recordFields({ ...record, ...data, type: record.type }) };
    const saved =
      record.type === 5
        ? await saveRecordMedia(this.petHealthEntity, fields, 'pet', parseList(record.attachments))
        : await this.petHealthEntity.save(fields);
    await this.syncChain(saved);
    return this.present(saved);
  }

  async removeRecord(userId: number, ids: number[]) {
    const records = await this.petHealthEntity.find({
      where: { id: In(ids), userId },
    });
    if (!records.length) throw new CoolCommException('记录不存在');
    const recordIds = records.map(r => r.id);
    await this.recycleHelper.remove(this.petHealthEntity, {
      id: In(recordIds),
      userId,
    });
    if (records.some(r => r.type === 5 && r.attachments))
      await this.petHealthEntity.manager.transaction(m =>
        dropLinks(m, userId, 'pet', { recordId: In(recordIds) })
      );
    await this.petDoseLogEntity.delete({ healthId: In(recordIds), userId });
    for (const r of records) {
      await this.messageService.readBiz(userId, 'pet_health', r.id);
    }
    // 删掉的是链上最新的一条时，让上一条重新生效
    for (const r of records.filter(r => r.nextDate && !r.closed)) {
      await this.reopenLatest(r);
    }
    return true;
  }

  async detail(userId: number, id: number) {
    const record = await this.petHealthEntity.findOneBy({ id: Number(id) });
    if (!record || !(await this.checkReadable(record.petId, userId))) {
      throw new CoolCommException('记录不存在');
    }
    return this.present(record);
  }

  /**
   * 按宠物获取健康记录（可按类型过滤）
   */
  async listByPet(userId: number, petId: number, type?: number | string) {
    const pet = await this.readablePet(petId, userId);
    const where: any = { petId: pet.id };
    if (type !== undefined && type !== null && String(type).trim() !== '' && Number(type) >= 0) {
      where.type = Number(type);
    }
    const list = await this.petHealthEntity.find({
      where,
      order: { occurDate: 'DESC', id: 'DESC' },
    });
    return list.map(r => this.present(r));
  }

  /**
   * 体重曲线（按时间正序）
   */
  async weightCurve(userId: number, petId: number) {
    const pet = await this.readablePet(petId, userId);
    const list = await this.petHealthEntity.find({
      where: { petId: pet.id, type: 2 },
      order: { occurDate: 'ASC', id: 'ASC' },
    });
    return list.map(i => ({ date: i.occurDate, value: Number(i.value) }));
  }

  /**
   * 体重参考区间与偏离提示（免费）
   */
  async weightRange(userId: number, petId: number) {
    const pet = await this.readablePet(petId, userId);
    const latest = await this.petHealthEntity.findOne({
      where: { petId: pet.id, type: 2 },
      order: { occurDate: 'DESC', id: 'DESC' },
    });
    return {
      weight: latest ? Number(latest.value) : null,
      ...this.assessWeight(pet, latest ? Number(latest.value) : null),
    };
  }

  assessWeight(pet: PetInfoEntity, weight: number | null) {
    const conf = this.petConfig?.weightRanges?.[pet.species];
    if (!conf) {
      return { range: null, status: null, tip: '这类伙伴个体差异较大，持续记录、关注变化即可' };
    }
    const breed = String(pet.breed || '');
    const match = (conf.breeds || []).find(b => b.keys.some(k => breed.includes(k)));
    const range: number[] | null = match?.range || conf.default;
    if (!range) {
      return { range: null, status: null, tip: '填写品种后可显示体重参考区间' };
    }
    const months = pet.birthday
      ? Math.max(0, moment(today()).diff(moment(pet.birthday), 'months'))
      : null;
    if (months !== null && months < (match?.adultMonths || conf.adultMonths)) {
      return { range: null, status: null, tip: '还在长身体，体重稳步上升是好事' };
    }
    const [min, max] = range;
    const label = match ? match.keys[0] : SPECIES_NAMES[pet.species];
    let status: string | null = null;
    let tip = `${label}成年体重参考 ${min}–${max} kg`;
    if (weight) {
      status = weight < min ? 'low' : weight > max ? 'high' : 'normal';
      const deviation = status === 'low' ? (min - weight) / min : status === 'high' ? (weight - max) / max : 0;
      tip =
        status === 'normal'
          ? `处于参考区间 ${min}–${max} kg，继续保持`
          : `${status === 'low' ? '低于' : '高于'}参考区间约 ${Math.max(1, Math.round(deviation * 100))}%，${
              deviation > 0.15 ? '建议咨询兽医' : '留意饮食与运动'
            }`;
    }
    if (months === null) tip += '（未填生日，按成年判断）';
    return { range: { min, max, label }, status, tip };
  }

  /**
   * Plus：近 90 天体重线性趋势、30 天预测与健康报告
   */
  async weightAnalysis(userId: number, petId: number) {
    await this.memberService.assertBenefit(userId, 'weightAdvanced');
    const pet = await this.readablePet(petId, userId);
    const all = (await this.weightCurve(userId, pet.id)).filter(p => p.value > 0);
    const from = addDays(today(), -90);
    const recent = all.filter(p => p.date >= from);
    const points = recent.length >= 2 ? recent : all.slice(-6);
    if (points.length < 2) {
      return { enough: false, report: ['至少记录两次体重后，才能分析变化趋势'] };
    }
    const xs = points.map(p => diffDays(p.date, points[0].date));
    const ys = points.map(p => p.value);
    const n = points.length;
    const mx = xs.reduce((a, b) => a + b, 0) / n;
    const my = ys.reduce((a, b) => a + b, 0) / n;
    const sxx = xs.reduce((s, x) => s + (x - mx) ** 2, 0);
    const slope = sxx ? xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0) / sxx : 0;
    const latest = ys[n - 1];
    const lastX = xs[n - 1];
    const fit = (x: number) => Number((my + slope * (x - mx)).toFixed(2));
    const predicted = Math.max(0, fit(lastX + 30));
    const change30 = Number((slope * 30).toFixed(2));
    const rate = latest ? change30 / latest : 0;
    const trend = Math.abs(rate) < 0.02 ? 'stable' : change30 > 0 ? 'up' : 'down';
    const span = diffDays(points[n - 1].date, points[0].date);
    const weekly = Math.abs(slope * 7).toFixed(2);
    const report = [
      `近 ${span} 天共 ${n} 次记录，${
        trend === 'stable' ? '体重基本稳定' : `平均每周${slope > 0 ? '增加' : '减少'} ${weekly} kg`
      }`,
      `按当前趋势，30 天后约 ${predicted.toFixed(1)} kg`,
    ];
    const current = this.assessWeight(pet, latest);
    const future = this.assessWeight(pet, predicted);
    if (current.range) report.push(current.tip);
    if (future.status && future.status !== 'normal' && future.status !== current.status) {
      report.push(`预计将${future.status === 'high' ? '超出' : '低于'}参考区间，建议提前调整饮食与运动`);
    }
    if (Math.abs(rate) > 0.1) report.push('30 天变化超过 10%，建议尽快咨询兽医');
    return {
      enough: true,
      trend,
      slopePerWeek: Number((slope * 7).toFixed(2)),
      change30,
      predicted,
      range: current.range,
      points,
      fit: [
        { date: points[0].date, value: fit(0) },
        { date: points[n - 1].date, value: fit(lastX) },
        { date: addDays(points[n - 1].date, 30), value: predicted },
      ],
      report,
    };
  }

  /**
   * 待办提醒：即将到期/已过期的疫苗与驱虫（默认未来7天内 + 已超期）
   */
  async reminders(userId: number, days = 7) {
    const now = today();
    const deadline = addDays(now, Number(days) || 7);
    const pets = await this.petInfoEntity.find({ where: { userId, status: 0 } });
    if (!pets.length) return [];
    const petMap = new Map(pets.map(p => [p.id, p]));
    const list = await this.petHealthEntity
      .createQueryBuilder('h')
      .where('h.petId IN (:...petIds)', { petIds: [...petMap.keys()] })
      .andWhere('h.type IN (:...types)', { types: CYCLE_TYPES })
      .andWhere('h.closed = 0')
      .andWhere('h.nextDate IS NOT NULL')
      .andWhere('h.nextDate <= :deadline', { deadline })
      .orderBy('h.nextDate', 'ASC')
      .getMany();
    return list.map(i => ({
      id: i.id,
      petId: i.petId,
      petName: petMap.get(i.petId)?.name || '',
      petAvatar: petMap.get(i.petId)?.avatar || '',
      type: i.type,
      itemName: i.itemName,
      subType: i.subType,
      nextDate: i.nextDate,
      // 状态：0已超期 1今天 2即将到期
      status: i.nextDate < now ? 0 : i.nextDate === now ? 1 : 2,
      daysLeft: diffDays(i.nextDate, now),
    }));
  }

  /**
   * 完成循环提醒（打卡：生成新记录并滚动下次日期）
   */
  async doneCycle(userId: number, recordId: number, occurDate?: string) {
    const record = await this.petHealthEntity.findOneBy({
      id: Number(recordId),
      userId,
    });
    if (!record) throw new CoolCommException('记录不存在');
    return this.addRecord(userId, {
      petId: record.petId,
      type: record.type,
      itemName: record.itemName,
      subType: record.subType,
      occurDate: occurDate || today(),
      value: record.value,
      unit: record.unit,
      dosage: record.dosage,
      remind: record.remind,
      cycleDays: record.cycleDays,
    });
  }

  /**
   * 日常一键打卡
   */
  async checkin(userId: number, data: any) {
    const itemName = String(data.itemName || '').trim();
    if (!itemName) throw new CoolCommException('请选择打卡事项');
    return this.addRecord(userId, {
      petId: data.petId,
      type: 5,
      itemName,
      occurDate: data.occurDate || today(),
      occurTime: data.occurTime || now().format('HH:mm'),
      attachments: data.photos ?? data.attachments,
      remark: data.remark,
    });
  }

  /**
   * 今日已打卡事项；不传 petId 时返回全部在养宠物
   */
  async todayCheckin(userId: number, petId?: number) {
    const petIds = petId
      ? [(await this.readablePet(petId, userId)).id]
      : (await this.petInfoEntity.find({ where: { userId, status: 0 }, select: ['id'] })).map(p => p.id);
    if (!petIds.length) return [];
    const list = await this.petHealthEntity.find({
      where: { petId: In(petIds), type: 5, occurDate: today() },
      order: { id: 'DESC' },
    });
    return list.map(r => this.present(r));
  }

  /**
   * 今天还没打卡的在养宠物
   */
  async checkinTodo(userId: number) {
    const pets = await this.petInfoEntity.find({ where: { userId, status: 0 } });
    if (!pets.length) return [];
    const done = await this.petHealthEntity.find({
      where: { petId: In(pets.map(p => p.id)), type: 5, occurDate: today() },
      select: ['petId'],
    });
    const checked = new Set(done.map(d => d.petId));
    return pets
      .filter(p => !checked.has(p.id))
      .map(p => ({ petId: p.id, petName: p.name, petAvatar: p.avatar, species: p.species }));
  }

  /**
   * 今天所有在养宠物的用药顿次（按时间排序）
   */
  async todayDoses(userId: number) {
    const day = today();
    const pets = await this.petInfoEntity.find({ where: { userId, status: 0 } });
    if (!pets.length) return [];
    const petMap = new Map(pets.map(p => [p.id, p]));
    const courses = (
      await this.petHealthEntity.find({ where: { petId: In([...petMap.keys()]), type: 3 } })
    ).filter(r => this.inCourse(r, day));
    if (!courses.length) return [];
    const logs = await this.petDoseLogEntity.find({
      where: { healthId: In(courses.map(r => r.id)), doseDate: day },
    });
    const doses = [];
    for (const r of courses) {
      for (const time of parseTimes(r.doseTimes)) {
        doses.push({
          healthId: r.id,
          petId: r.petId,
          petName: petMap.get(r.petId)?.name || '',
          petAvatar: petMap.get(r.petId)?.avatar || '',
          itemName: r.itemName,
          dosage: r.dosage,
          time,
          taken: logs.some(l => l.healthId === r.id && l.doseTime === time),
        });
      }
    }
    return doses.sort((a, b) => a.time.localeCompare(b.time) || a.petId - b.petId);
  }

  /**
   * 某天的用药计划（含每顿是否已服用）与历史疗程
   */
  async medications(userId: number, petId: number, date?: string) {
    const pet = await this.readablePet(petId, userId);
    const day = isDate(date) ? date : today();
    const list = await this.petHealthEntity.find({
      where: { petId: pet.id, type: 3 },
      order: { occurDate: 'DESC', id: 'DESC' },
    });
    const active = list.filter(r => this.inCourse(r, day));
    const logs = active.length
      ? await this.petDoseLogEntity.find({
          where: { healthId: In(active.map(r => r.id)), doseDate: day },
        })
      : [];
    return {
      date: day,
      active: active.map(r => ({
        ...this.present(r),
        totalDays: this.courseDays(r),
        day: diffDays(day, r.occurDate) + 1,
        doses: parseTimes(r.doseTimes).map(time => {
          const log = logs.find(l => l.healthId === r.id && l.doseTime === time);
          return {
            time,
            taken: !!log,
            takenAt: log ? String(log.createTime || '').slice(11, 16) : null,
          };
        }),
      })),
      upcoming: list.filter(r => r.occurDate > day).map(r => ({ ...this.present(r), totalDays: this.courseDays(r) })),
      history: list
        .filter(r => r.occurDate <= day && !this.inCourse(r, day))
        .map(r => ({ ...this.present(r), totalDays: this.courseDays(r) })),
    };
  }

  /**
   * 标记某一顿已服用/取消
   */
  async takeDose(userId: number, data: any) {
    const record = await this.petHealthEntity.findOneBy({ id: Number(data.id), userId, type: 3 });
    if (!record) throw new CoolCommException('用药计划不存在');
    const date = data.date || today();
    if (!isDate(date) || date > today()) throw new CoolCommException('只能记录今天及之前的服药');
    if (!this.inCourse(record, date)) throw new CoolCommException('该日期不在疗程内');
    const time = String(data.time || '');
    if (!parseTimes(record.doseTimes).includes(time)) throw new CoolCommException('用药时间无效');
    const where = { healthId: record.id, doseDate: date, doseTime: time };
    if (data.taken === false || Number(data.taken) === 0) {
      await this.petDoseLogEntity.delete(where);
      return { taken: false, takenAt: null };
    }
    try {
      await this.petDoseLogEntity.insert({ ...where, userId, petId: record.petId });
    } catch (e) {
      if (!isDuplicateError(e)) throw e;
    }
    await this.messageService.readKey(userId, `med:${record.id}:${date}:${time}`);
    return { taken: true, takenAt: now().format('HH:mm') };
  }

  /**
   * 统一时间线：健康记录与照片按时间倒序，疫苗/驱虫/就医高亮
   */
  async timeline(userId: number, query: { petId: number; kind?: string; page?: number; size?: number }) {
    const pet = await this.readablePet(query.petId, userId);
    const kind = TIMELINE_KINDS.includes(query.kind) ? query.kind : 'all';
    const page = Math.max(1, Number(query.page) || 1);
    const size = Math.min(50, Math.max(1, Number(query.size) || 20));
    const qb = this.petHealthEntity.createQueryBuilder('h').where('h.petId = :petId', { petId: pet.id });
    if (kind === 'health') qb.andWhere('h.type IN (0, 1, 2, 3, 4)');
    if (kind === 'daily') qb.andWhere('h.type = 5');
    if (kind === 'photo') qb.andWhere("h.attachments IS NOT NULL AND h.attachments NOT IN ('', '[]')");
    const [rows, total] = await qb
      .orderBy('h.occurDate', 'DESC')
      .addOrderBy('h.id', 'DESC')
      .skip((page - 1) * size)
      .take(size)
      .getManyAndCount();
    return {
      list: rows.map(r => this.timelineItem(r)),
      pagination: { page, size, total },
    };
  }

  /**
   * 一年前的今天（前后 3 天内），优先带照片的记录；没有时看是否是到家周年
   */
  async memories(userId: number, petId?: number) {
    const pets = petId
      ? [await this.readablePet(petId, userId)]
      : await this.petInfoEntity.find({ where: { userId } });
    if (!pets.length) return null;
    const date = moment(today()).subtract(1, 'year').format('YYYY-MM-DD');
    const rows = await this.petHealthEntity.find({
      where: { petId: In(pets.map(p => p.id)), occurDate: Between(addDays(date, -3), addDays(date, 3)) },
      order: { occurDate: 'DESC', id: 'DESC' },
      take: 30,
    });
    const items = rows.map(r => this.timelineItem(r));
    const pick = items.find(i => i.photos.length) || items[0];
    const arrived = pets.find(p => p.arriveDate && Math.abs(diffDays(p.arriveDate, date)) <= 3);
    if (!pick && !arrived) return null;
    const pet = pets.find(p => p.id === (pick ? pick.petId : arrived.id));
    return {
      date,
      petId: pet.id,
      petName: pet.name,
      cover: pick?.photos[0] || pet.avatar || null,
      title: pick ? pick.title : `${pet.name}到家`,
      desc: pick ? pick.desc : '从这天起，家里多了一份牵挂',
      items: items.slice(0, 3),
    };
  }

  /**
   * Plus：疫苗本导出数据（小程序端绘制成图片）
   */
  async vaccineBook(userId: number, petId: number) {
    await this.memberService.assertBenefit(userId, 'vaccineExport');
    const pet = await this.readablePet(petId, userId);
    const records = await this.petHealthEntity.find({
      where: { petId: pet.id, type: In(CYCLE_TYPES) },
      order: { occurDate: 'ASC', id: 'ASC' },
    });
    const row = (r: PetHealthEntity) => ({
      itemName: r.itemName,
      subType: r.subType,
      occurDate: r.occurDate,
      nextDate: r.nextDate,
      hospital: r.hospital,
      dosage: r.dosage,
    });
    return {
      pet: {
        name: pet.name,
        species: SPECIES_NAMES[pet.species] || '',
        breed: pet.breed,
        gender: ['未知', '男孩', '女孩'][pet.gender] || '未知',
        birthday: pet.birthday,
        neutered: pet.neutered === 2 ? null : pet.neutered === 1,
        avatar: pet.avatar,
      },
      vaccines: records.filter(r => r.type === 0).map(row),
      deworms: records.filter(r => r.type === 1).map(row),
      upcoming: records
        .filter(r => !r.closed && r.nextDate)
        .sort((a, b) => a.nextDate.localeCompare(b.nextDate))
        .map(row),
      generatedAt: today(),
    };
  }

  /** 列表/详情输出：附带解析好的照片与用药时间 */
  present(record: PetHealthEntity) {
    return {
      ...record,
      media: parseList(record.attachments),
      photos: parseList(record.attachments).filter(x => !isVideo(x)),
      times: parseTimes(record.doseTimes),
    };
  }

  timelineItem(r: PetHealthEntity) {
    const value = r.value === null || r.value === undefined ? null : Number(r.value);
    const course = r.endDate && r.endDate !== r.occurDate ? `${r.occurDate} ~ ${r.endDate}` : '';
    const titles = {
      0: r.itemName,
      1: `${r.subType || ''}驱虫`,
      2: '记录体重',
      3: r.itemName,
      4: '就医记录',
      5: r.itemName,
    };
    const descs = {
      0: r.nextDate ? `下次接种 ${r.nextDate}` : '已接种',
      1: r.itemName,
      2: `${value} kg`,
      3: [r.dosage, course].filter(Boolean).join(' · ') || '用药计划',
      4: [r.hospital, r.diagnosis].filter(Boolean).join(' · ') || r.itemName,
      5: r.remark || '已打卡',
    };
    return {
      id: r.id,
      petId: r.petId,
      type: r.type,
      title: titles[r.type] || r.itemName,
      desc: descs[r.type] || r.remark || '',
      date: r.occurDate,
      time: r.occurTime || String(r.createTime || '').slice(11, 16),
      value,
      cost: r.cost === null || r.cost === undefined ? null : Number(r.cost),
      media: parseList(r.attachments),
      photos: parseList(r.attachments).filter(x => !isVideo(x)),
      highlight: [0, 1, 4].includes(r.type),
    };
  }

  inCourse(r: PetHealthEntity, date: string) {
    return r.occurDate <= date && (r.endDate ? r.endDate >= date : r.occurDate === date);
  }

  courseDays(r: PetHealthEntity) {
    return r.endDate ? diffDays(r.endDate, r.occurDate) + 1 : 1;
  }

  /**
   * 维护提醒链：最新一条保持进行中，更早的全部标记为已接替，并把旧提醒消息置为已读
   */
  private async syncChain(record: PetHealthEntity) {
    if (!CYCLE_TYPES.includes(record.type)) return;
    const chain = (
      await this.petHealthEntity.find({
        where: { petId: record.petId, type: record.type, nextDate: Not(IsNull()) },
        order: { occurDate: 'DESC', id: 'DESC' },
      })
    ).filter(r => this.chainKey(r) === this.chainKey(record));
    if (!chain.length) return;
    const [latest, ...older] = chain;
    if (latest.closed) await this.petHealthEntity.update(latest.id, { closed: 0 });
    const toClose = older.filter(r => !r.closed).map(r => r.id);
    if (toClose.length) await this.petHealthEntity.update(toClose, { closed: 1 });
    for (const id of toClose) {
      await this.messageService.readBiz(record.userId, 'pet_health', id);
    }
  }

  private async reopenLatest(removed: PetHealthEntity) {
    const latest = (
      await this.petHealthEntity.find({
        where: { petId: removed.petId, type: removed.type, nextDate: Not(IsNull()) },
        order: { occurDate: 'DESC', id: 'DESC' },
      })
    ).find(r => this.chainKey(r) === this.chainKey(removed));
    if (latest?.closed) await this.petHealthEntity.update(latest.id, { closed: 0 });
  }

  /**
   * 白名单字段与校验
   */
  recordFields(data: any) {
    const type = Number(data.type);
    if (!Number.isInteger(type) || type < 0 || type > 5) {
      throw new CoolCommException('记录类型无效');
    }
    const occurDate = data.occurDate || today();
    // 用药计划允许提前 30 天建好
    const latestDate = type === 3 ? addDays(today(), 30) : today();
    if (!isDate(occurDate) || occurDate > latestDate) {
      throw new CoolCommException('记录日期无效');
    }
    const occurTime = text(data.occurTime, 5);
    if (occurTime && !TIME_RE.test(occurTime)) throw new CoolCommException('时间格式无效');
    const hospital = text(data.hospital, 100);
    const fallbackName = type === 2 ? '体重记录' : type === 4 ? hospital || '就医记录' : '';
    const itemName = String(data.itemName || fallbackName).trim();
    if (!itemName || itemName.length > 100) {
      throw new CoolCommException('请填写记录名称');
    }
    let value = blank(data.value) ? null : Number(data.value);
    if (type === 2 && (!Number.isFinite(value) || value <= 0 || value > 1000)) {
      throw new CoolCommException('请填写有效体重（kg）');
    }
    if (value !== null && !Number.isFinite(value)) value = null;
    const cycleDays = CYCLE_TYPES.includes(type) ? Number(data.cycleDays) || 0 : 0;
    if (!Number.isInteger(cycleDays) || cycleDays < 0 || cycleDays > 3650) {
      throw new CoolCommException('周期天数无效');
    }
    const cost = blank(data.cost) ? null : Number(data.cost);
    if (cost !== null && (!Number.isFinite(cost) || cost < 0 || cost > 999999)) {
      throw new CoolCommException('费用无效');
    }
    let doseTimes = null;
    let endDate = null;
    if (type === 3) {
      const times = parseTimes(data.doseTimes);
      if (times.length > 8) throw new CoolCommException('每天最多设置 8 个用药时间');
      doseTimes = times.length ? JSON.stringify(times) : null;
      endDate = data.endDate || null;
      if (
        endDate &&
        (!isDate(endDate) || endDate < occurDate || diffDays(endDate, occurDate) > 365)
      ) {
        throw new CoolCommException('疗程结束日期无效');
      }
    }
    const photos =
      type === 5
        ? urls(data.attachments ?? data.photos)
        : parseList(data.attachments ?? data.photos)
            .filter(url => url.length <= 500)
            .slice(0, 9);
    return {
      type,
      itemName,
      subType: data.subType ? String(data.subType).slice(0, 50) : null,
      occurDate,
      occurTime,
      value,
      unit: data.unit ? String(data.unit).slice(0, 20) : type === 2 ? 'kg' : null,
      cycleDays,
      nextDate: cycleDays > 0 ? addDays(occurDate, cycleDays) : null,
      doseTimes,
      endDate,
      dosage: [1, 3].includes(type) ? text(data.dosage, 50) : null,
      hospital,
      diagnosis: type === 4 ? text(data.diagnosis, 500) : null,
      cost: cost === null ? null : Math.round(cost * 100) / 100,
      remind: [0, 1, 3].includes(type) ? (Number(data.remind) === 0 ? 0 : 1) : 0,
      remark: data.remark ? String(data.remark).slice(0, 500) : null,
      attachments: photos.length ? JSON.stringify(photos) : null,
    };
  }
}
