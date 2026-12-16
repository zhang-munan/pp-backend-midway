import { isVideo } from '../../user/service/album';
import { Provide, Inject } from '@midwayjs/core';
import { InjectEntityModel } from '@midwayjs/typeorm';
import { Between, In, IsNull, Not, Repository } from 'typeorm';
import { PetHealthService } from '../../pet/service/health';
import { PlantCareService } from '../../plant/service/care';
import { PetInfoEntity } from '../../pet/entity/info';
import { PetHealthEntity } from '../../pet/entity/health';
import { PlantInfoEntity } from '../../plant/entity/info';
import { PlantCareEntity } from '../../plant/entity/care';
import { AiConversationEntity } from '../../ai/entity/conversation';
import { MemberService } from '../../member/service/info';
import { diffDays, isDate, today } from '../../../comm/date';

const SPECIES_UNITS = [
  ['猫', '只'],
  ['狗', '只'],
  ['兔', '只'],
  ['仓鼠', '只'],
  ['鸟', '只'],
  ['鱼', '条'],
  ['爬宠', '只'],
  ['小伙伴', '位'],
];

/** 档案照片：JSON 数组或逗号分隔 */
export function photoList(value: any): string[] {
  if (!value) return [];
  if (Array.isArray(value)) return value.filter(Boolean);
  try {
    const data = JSON.parse(value);
    if (Array.isArray(data)) return data.filter(i => typeof i === 'string' && i);
  } catch (e) {
    /* 非 JSON 时按逗号分隔 */
  }
  return String(value).split(',').map(s => s.trim()).filter(Boolean);
}

export const BADGES = [
  { key: 'care', name: '用心照顾', desc: '累计记录 30 次照顾', target: 30 },
  { key: 'water', name: '浇水达人', desc: '累计浇水 100 次', target: 100 },
  { key: 'year', name: '陪伴一年', desc: '陪伴满 365 天', target: 365 },
  { key: 'health', name: '健康守护', desc: '完成 10 次疫苗或驱虫', target: 10 },
  { key: 'album', name: '成长相册', desc: '留下 50 张成长照片', target: 50 },
];

/**
 * 今日待办聚合与统计服务
 */
@Provide()
export class CareService {
  @Inject()
  petHealthService: PetHealthService;

  @Inject()
  plantCareService: PlantCareService;

  @InjectEntityModel(PetInfoEntity)
  petInfoEntity: Repository<PetInfoEntity>;

  @InjectEntityModel(PetHealthEntity)
  petHealthEntity: Repository<PetHealthEntity>;

  @InjectEntityModel(PlantInfoEntity)
  plantInfoEntity: Repository<PlantInfoEntity>;

  @InjectEntityModel(PlantCareEntity)
  plantCareEntity: Repository<PlantCareEntity>;

  @InjectEntityModel(AiConversationEntity)
  aiConversationEntity: Repository<AiConversationEntity>;

  @Inject()
  memberService: MemberService;

  /**
   * 今日待办聚合：浇水、施肥、疫苗/驱虫、按顿用药、日常打卡
   */
  async today(userId: number) {
    const [water, fertilize, health, medication, checkin] = await Promise.all([
      this.plantCareService.waterReminders(userId),
      this.plantCareService.fertilizeReminders(userId),
      this.petHealthService.reminders(userId, 7),
      this.petHealthService.todayDoses(userId),
      this.petHealthService.checkinTodo(userId),
    ]);
    const due = health.filter(h => h.daysLeft <= 0).length;
    const doses = medication.filter(d => !d.taken).length;
    return {
      date: today(),
      water,
      fertilize,
      health,
      medication,
      checkin,
      total: water.length + fertilize.length + due + doses + checkin.length,
    };
  }

  /**
   * 「我的」页统计，一次返回，替代逐个档案请求
   */
  async stats(userId: number) {
    const [pets, plants, healthCount, careCount, checkinCount, waterCount, aiCount] = await Promise.all([
      this.petInfoEntity.find({ where: { userId }, select: ['id', 'status', 'arriveDate', 'createTime'] }),
      this.plantInfoEntity.find({ where: { userId }, select: ['id', 'status', 'arriveDate', 'createTime'] }),
      this.petHealthEntity.countBy({ userId }),
      this.plantCareEntity.countBy({ userId }),
      this.petHealthEntity.countBy({ userId, type: 5 }),
      this.plantCareEntity.countBy({ userId, type: 0 }),
      this.aiConversationEntity.countBy({ userId }),
    ]);
    const starts = [...pets, ...plants]
      .map(p => p.arriveDate || String(p.createTime || '').slice(0, 10))
      .filter(d => isDate(d) && d <= today())
      .sort();
    return {
      companionDays: starts.length ? diffDays(today(), starts[0]) + 1 : 0,
      petCount: pets.filter(p => p.status === 0).length,
      plantCount: plants.filter(p => p.status === 0).length,
      totalPets: pets.length,
      totalPlants: plants.length,
      recordCount: healthCount + careCount,
      checkinCount: checkinCount + waterCount,
      aiCount,
    };
  }

  /**
   * 年度报告：免费版给陪伴天数与核心次数，Plus 完整版加体重变化、月度分布、照片与徽章
   */
  async annualReport(userId: number, year?: number | string) {
    const now = today();
    const y = /^\d{4}$/.test(String(year)) && Number(year) <= Number(now.slice(0, 4)) ? Number(year) : Number(now.slice(0, 4));
    const start = `${y}-01-01`;
    const end = `${y}-12-31` < now ? `${y}-12-31` : now;
    const [isPlus, allPets, allPlants, health, care] = await Promise.all([
      this.memberService.isPlus(userId),
      this.petInfoEntity.find({ where: { userId }, order: { id: 'ASC' } }),
      this.plantInfoEntity.find({ where: { userId }, order: { id: 'ASC' } }),
      this.petHealthEntity.find({ where: { userId, occurDate: Between(start, end) }, order: { occurDate: 'ASC', id: 'ASC' } }),
      this.plantCareEntity.find({ where: { userId, occurDate: Between(start, end) }, order: { occurDate: 'ASC', id: 'ASC' } }),
    ]);
    const arrival = (p: { arriveDate?: string; createTime?: any }) => p.arriveDate || String(p.createTime || '').slice(0, 10);
    const pets = allPets.filter(p => isDate(arrival(p)) && arrival(p) <= end);
    const plants = allPlants.filter(p => isDate(arrival(p)) && arrival(p) <= end);
    const first = [...pets, ...plants].map(arrival).sort()[0];
    const companionDays = first ? diffDays(end, first < start ? start : first) + 1 : 0;
    const speciesCount = new Map<number, number>();
    pets.forEach(p => speciesCount.set(p.species, (speciesCount.get(p.species) || 0) + 1));
    const parts = [...speciesCount.entries()].map(([s, n]) => `${n}${(SPECIES_UNITS[s] || SPECIES_UNITS[7])[1]}${(SPECIES_UNITS[s] || SPECIES_UNITS[7])[0]}`);
    if (plants.length) parts.push(`${plants.length}盆绿植`);
    const count = <T extends { type: number }>(list: T[], type: number) => list.filter(r => r.type === type).length;
    const basic = {
      year: y,
      isPlus,
      full: isPlus,
      range: { start, end },
      companionDays,
      petCount: pets.length,
      plantCount: plants.length,
      companions: parts.length ? `和${parts.join('、')}一起走过。` : '新的一年，从记录第一位小伙伴开始。',
      water: count(care, 0),
      deworm: count(health, 1),
      vaccine: count(health, 0),
      covers: [...pets.map(p => ({ kind: 'pet', id: p.id, name: p.name, avatar: p.avatar })), ...plants.map(p => ({ kind: 'plant', id: p.id, name: p.name, avatar: p.avatar }))].slice(0, 4),
    };
    if (!isPlus) return basic;
    const photos = [
      ...health.flatMap(r =>
        photoList(r.attachments)
          .filter(src => !isVideo(src))
          .map(url => ({ url, date: r.occurDate, kind: 'pet', id: r.petId }))
      ),
      ...care.flatMap(r =>
        photoList(r.attachments || r.photo)
          .filter(src => !isVideo(src))
          .map(url => ({ url, date: r.occurDate, kind: 'plant', id: r.plantId }))
      ),
    ];
    const months = Array.from({ length: 12 }, () => 0);
    [...health, ...care].forEach(r => months[Number(r.occurDate.slice(5, 7)) - 1]++);
    const busiest = months.reduce((best, n, i) => (n > months[best] ? i : best), 0);
    const weights = pets
      .map(p => {
        const points = health.filter(r => r.petId === p.id && r.type === 2 && Number(r.value) > 0).map(r => ({ date: r.occurDate, value: Number(r.value) }));
        return points.length ? { petId: p.id, name: p.name, from: points[0].value, to: points[points.length - 1].value, points } : null;
      })
      .filter(Boolean);
    const firsts = [...health.map(r => ({ date: r.occurDate, kind: 'pet', id: r.petId })), ...care.map(r => ({ date: r.occurDate, kind: 'plant', id: r.plantId }))].sort((a, b) => a.date.localeCompare(b.date));
    return {
      ...basic,
      fertilize: count(care, 1),
      repot: count(care, 2),
      visit: count(health, 4),
      medication: count(health, 3),
      checkin: count(health, 5),
      records: health.length + care.length,
      photoCount: photos.length,
      photos: photos.slice(-9).reverse(),
      months,
      busiestMonth: months[busiest] ? busiest + 1 : null,
      firstRecordDate: firsts[0]?.date || null,
      weights,
      badges: (await this.badges(userId)).list,
    };
  }

  /**
   * 徽章进度（全量累计）；展示与佩戴为 Plus 专属
   */
  async badges(userId: number) {
    const [isPlus, s, cycle, carePhotos, healthRows, water] = await Promise.all([
      this.memberService.isPlus(userId),
      this.stats(userId),
      this.petHealthEntity.countBy({ userId, type: In([0, 1]) }),
      this.plantCareEntity.count({ where: { userId, photo: Not(IsNull()) } }),
      this.petHealthEntity.find({ where: { userId, attachments: Not(IsNull()) }, select: ['id', 'attachments'] }),
      this.plantCareEntity.countBy({ userId, type: 0 }),
    ]);
    const healthPhotos = healthRows.reduce(
      (n, r) => n + photoList(r.attachments).filter(src => !isVideo(src)).length,
      0
    );
    const progress: Record<string, number> = {
      care: s.recordCount,
      water,
      year: s.companionDays,
      health: cycle,
      album: carePhotos + healthPhotos,
    };
    const list = BADGES.map(b => ({
      ...b,
      progress: Math.min(progress[b.key] || 0, b.target),
      earned: (progress[b.key] || 0) >= b.target,
    }));
    return { isPlus, earned: list.filter(b => b.earned).length, list };
  }
}
