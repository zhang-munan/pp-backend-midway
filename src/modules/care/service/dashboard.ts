import { Provide } from '@midwayjs/core';
import { BaseService } from '@cool-midway/core';
import { InjectEntityModel } from '@midwayjs/typeorm';
import { Repository } from 'typeorm';
import { UserInfoEntity } from '../../user/entity/info';
import { PetInfoEntity } from '../../pet/entity/info';
import { PetHealthEntity } from '../../pet/entity/health';
import { PlantInfoEntity } from '../../plant/entity/info';
import { PlantCareEntity } from '../../plant/entity/care';
import { PlantSpeciesEntity } from '../../plant/entity/species';
import { PlantGuideEntity } from '../../plant/entity/guide';
import { PlantDiseaseEntity } from '../../plant/entity/disease';
import { AiMessageEntity } from '../../ai/entity/message';
import { OrderInfoEntity } from '../../order/entity/info';
import { MemberInfoEntity } from '../../member/entity/info';
import { FeedbackInfoEntity } from '../../feedback/entity/info';
import { addDays, nowTime, today } from '../../../comm/date';

const USER_LOGOFF = 2;
const ORDER_PAID = 1;
const REFUND_PENDING = 1;

function rate(part: number, total: number) {
  return total > 0 ? Math.round((part / total) * 1000) / 10 : 0;
}

function dateKey(value: any) {
  if (value instanceof Date) {
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, '0');
    const d = String(value.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return String(value).slice(0, 10);
}

/**
 * 管理端数据看板
 */
@Provide()
export class CareDashboardService extends BaseService {
  @InjectEntityModel(UserInfoEntity)
  userInfoEntity: Repository<UserInfoEntity>;

  @InjectEntityModel(PetInfoEntity)
  petInfoEntity: Repository<PetInfoEntity>;

  @InjectEntityModel(PetHealthEntity)
  petHealthEntity: Repository<PetHealthEntity>;

  @InjectEntityModel(PlantInfoEntity)
  plantInfoEntity: Repository<PlantInfoEntity>;

  @InjectEntityModel(PlantCareEntity)
  plantCareEntity: Repository<PlantCareEntity>;

  @InjectEntityModel(PlantSpeciesEntity)
  plantSpeciesEntity: Repository<PlantSpeciesEntity>;

  @InjectEntityModel(PlantGuideEntity)
  plantGuideEntity: Repository<PlantGuideEntity>;

  @InjectEntityModel(PlantDiseaseEntity)
  plantDiseaseEntity: Repository<PlantDiseaseEntity>;

  @InjectEntityModel(AiMessageEntity)
  aiMessageEntity: Repository<AiMessageEntity>;

  @InjectEntityModel(OrderInfoEntity)
  orderInfoEntity: Repository<OrderInfoEntity>;

  @InjectEntityModel(MemberInfoEntity)
  memberInfoEntity: Repository<MemberInfoEntity>;

  @InjectEntityModel(FeedbackInfoEntity)
  feedbackInfoEntity: Repository<FeedbackInfoEntity>;

  /**
   * 看板总览：用户、活跃、建档率、收入、会员转化与近 N 天趋势
   * 活跃用户按「当天产生健康记录、养护记录或 AI 提问」统计
   */
  async overview(days = 7) {
    days = Math.min(Math.max(Math.floor(Number(days) || 7), 7), 90);
    const end = today();
    const start = addDays(end, -(days - 1));
    const monthStart = `${end.slice(0, 7)}-01`;

    const [users, archived, pets, plants, revenue, paidUsers, members, pending, trend] =
      await Promise.all([
        this.userCounts(end),
        this.archivedUsers(),
        this.petInfoEntity.count(),
        this.plantInfoEntity.count(),
        this.revenue(end, monthStart),
        this.paidUsers(),
        this.activeMembers(),
        this.pending(),
        this.trend(start, end),
      ]);

    const todayRow = trend[trend.length - 1];
    return {
      range: { start, end, days },
      users: { ...users, active: todayRow.active },
      archive: {
        users: archived,
        rate: rate(archived, users.total),
        pets,
        plants,
      },
      revenue,
      member: {
        active: members,
        paidUsers,
        rate: rate(paidUsers, users.total),
        activeRate: rate(members, users.total),
      },
      pending,
      trend,
    };
  }

  private async userCounts(date: string) {
    const [total, todayNew] = await Promise.all([
      this.userInfoEntity
        .createQueryBuilder('a')
        .where('a.status != :off', { off: USER_LOGOFF })
        .getCount(),
      this.userInfoEntity
        .createQueryBuilder('a')
        .where('a.createTime >= :start', { start: `${date} 00:00:00` })
        .getCount(),
    ]);
    return { total, today: todayNew };
  }

  private async archivedUsers() {
    const pet = this.petInfoEntity.metadata.tableName;
    const plant = this.plantInfoEntity.metadata.tableName;
    return this.userInfoEntity
      .createQueryBuilder('a')
      .where('a.status != :off', { off: USER_LOGOFF })
      .andWhere(
        `(EXISTS (SELECT 1 FROM ${pet} p WHERE p.userId = a.id) OR EXISTS (SELECT 1 FROM ${plant} q WHERE q.userId = a.id))`
      )
      .getCount();
  }

  private async revenue(date: string, monthStart: string) {
    const sum = async (from?: string) => {
      const qb = this.orderInfoEntity
        .createQueryBuilder('a')
        .select('COALESCE(SUM(a.payAmount), 0)', 'amount')
        .addSelect('COUNT(*)', 'count')
        .where('a.status = :paid', { paid: ORDER_PAID });
      if (from) qb.andWhere('a.payTime >= :from', { from: `${from} 00:00:00` });
      const row = await qb.getRawOne();
      return { amount: Number(row?.amount || 0), count: Number(row?.count || 0) };
    };
    const [total, todayRow, month] = await Promise.all([sum(), sum(date), sum(monthStart)]);
    return { total, today: todayRow, month };
  }

  private async paidUsers() {
    const row = await this.orderInfoEntity
      .createQueryBuilder('a')
      .select('COUNT(DISTINCT a.userId)', 'count')
      .where('a.status = :paid', { paid: ORDER_PAID })
      .getRawOne();
    return Number(row?.count || 0);
  }

  private async activeMembers() {
    return this.memberInfoEntity
      .createQueryBuilder('a')
      .where('(a.isLifetime = 1 OR a.expireTime > :now)', { now: nowTime() })
      .getCount();
  }

  private async pending() {
    const [refund, feedback, species, guide, disease] = await Promise.all([
      this.orderInfoEntity.countBy({ refundStatus: REFUND_PENDING }),
      this.feedbackInfoEntity.countBy({ status: 0 }),
      this.plantSpeciesEntity.countBy({ status: 0 }),
      this.plantGuideEntity.countBy({ status: 1 }),
      this.plantDiseaseEntity.countBy({ status: 1 }),
    ]);
    return { refund, feedback, review: species + guide + disease };
  }

  private async trend(start: string, end: string) {
    const from = `${start} 00:00:00`;
    const dates: string[] = [];
    for (let d = start; d <= end; d = addDays(d, 1)) dates.push(d);

    const byDay = async (repo: Repository<any>, column = 'createTime', where?: string) => {
      const qb = repo
        .createQueryBuilder('a')
        .select(`DATE(a.${column})`, 'day')
        .addSelect('COUNT(*)', 'count')
        .where(`a.${column} >= :from`, { from });
      if (where) qb.andWhere(where);
      const rows = await qb.groupBy('day').getRawMany();
      return new Map(rows.map(r => [dateKey(r.day), Number(r.count)]));
    };

    const activeUsers = async (repo: Repository<any>, where?: string) => {
      const qb = repo
        .createQueryBuilder('a')
        .select('DATE(a.createTime)', 'day')
        .addSelect('a.userId', 'userId')
        .where('a.createTime >= :from', { from });
      if (where) qb.andWhere(where);
      return qb.groupBy('day').addGroupBy('a.userId').getRawMany();
    };

    const [newUsers, pets, plants, orders, revenueRows, ...activity] = await Promise.all([
      byDay(this.userInfoEntity),
      byDay(this.petInfoEntity),
      byDay(this.plantInfoEntity),
      byDay(this.orderInfoEntity, 'payTime', `a.status = ${ORDER_PAID}`),
      this.orderInfoEntity
        .createQueryBuilder('a')
        .select('DATE(a.payTime)', 'day')
        .addSelect('COALESCE(SUM(a.payAmount), 0)', 'amount')
        .where('a.payTime >= :from', { from })
        .andWhere('a.status = :paid', { paid: ORDER_PAID })
        .groupBy('day')
        .getRawMany(),
      activeUsers(this.petHealthEntity),
      activeUsers(this.plantCareEntity),
      activeUsers(this.aiMessageEntity, 'a.role = 0'),
    ]);

    const revenue = new Map(revenueRows.map(r => [dateKey(r.day), Number(r.amount)]));
    const active = new Map<string, Set<number>>();
    for (const row of activity.flat()) {
      const key = dateKey(row.day);
      if (!active.has(key)) active.set(key, new Set());
      active.get(key).add(Number(row.userId));
    }

    return dates.map(date => ({
      date,
      newUsers: newUsers.get(date) || 0,
      active: active.get(date)?.size || 0,
      archives: (pets.get(date) || 0) + (plants.get(date) || 0),
      orders: orders.get(date) || 0,
      revenue: revenue.get(date) || 0,
    }));
  }
}
