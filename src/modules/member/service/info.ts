import { BaseService, CoolCommException } from '@cool-midway/core';
import { Config, Provide } from '@midwayjs/core';
import { InjectEntityModel } from '@midwayjs/typeorm';
import { EntityManager, Equal, Repository } from 'typeorm';
import { MemberInfoEntity } from '../entity/info';
import { MemberLogEntity } from '../entity/log';
import { PetInfoEntity } from '../../pet/entity/info';
import { PlantInfoEntity } from '../../plant/entity/info';
import { PlusRequiredException } from '../exception';
import { addDaysTime, nowTime } from '../../../comm/date';

import {
  baseAt,
  BASE_MB,
  FREE_MB,
  extend,
  remaining,
  refundTerms,
  localTime,
} from './storage';

/** 套餐类型 */
export const PLAN_TYPE = { MONTH: 0, YEAR: 1, LIFETIME: 2 };

/** 会员变更类型 */
export const MEMBER_LOG_TYPE = {
  BUY: 0,
  ADMIN_GRANT: 1,
  REFUND: 2,
  ADMIN_REVOKE: 3,
};

export type BenefitKey =
  | 'petCount'
  | 'plantCount'
  | 'vaccineExport'
  | 'weightAdvanced'
  | 'annualReportFull'
  | 'exclusiveSkin';

const BENEFIT_NAMES: Record<string, string> = {
  vaccineExport: '疫苗本导出',
  weightAdvanced: '体重趋势分析',
  annualReportFull: '完整版年度报告',
  exclusiveSkin: '专属徽章与皮肤',
};

export interface MemberChange {
  type: number;
  /** 顺延或回收的天数 */
  days?: number;
  planType?: number;
  storageMB?: number;
  lifetime?: boolean;
  firstYear?: boolean;
  /** 撤销全部权益（后台操作） */
  all?: boolean;
  orderId?: number;
  operatorId?: number;
  remark?: string;
}

/**
 * 会员
 */
@Provide()
export class MemberService extends BaseService {
  @InjectEntityModel(MemberInfoEntity)
  memberInfoEntity: Repository<MemberInfoEntity>;

  @InjectEntityModel(PetInfoEntity)
  petInfoEntity: Repository<PetInfoEntity>;

  @InjectEntityModel(PlantInfoEntity)
  plantInfoEntity: Repository<PlantInfoEntity>;

  @Config('module.member.free')
  free: { pets: number; plants: number; aiAsk: number; aiIdentify: number };

  isActive(member?: Partial<MemberInfoEntity> | null) {
    if (!member) return false;
    if (Number(member.isLifetime) === 1) return true;
    return !!member.expireTime && member.expireTime > nowTime();
  }

  async isPlus(userId: number) {
    return this.isActive(
      await this.memberInfoEntity.findOneBy({ userId: Equal(userId) })
    );
  }

  async status(userId: number) {
    const member = await this.memberInfoEntity.findOneBy({
      userId: Equal(userId),
    });
    return {
      isPlus: this.isActive(member),
      isLifetime: Number(member?.isLifetime) === 1,
      expireTime: member?.expireTime || null,
      firstYearUsed: Number(member?.firstYearUsed) === 1,
      free: { ...this.free, storageMB: FREE_MB },
      storage: baseAt(member, Date.now()),
    };
  }

  /**
   * 校验权益，免费用户超出额度或使用专属功能时抛出 PlusRequiredException
   */
  async assertBenefit(userId: number, key: BenefitKey) {
    if (await this.isPlus(userId)) return;
    if (key === 'petCount') {
      const count = await this.petInfoEntity.countBy({
        userId: Equal(userId),
        status: Equal(0),
      });
      if (count < this.free.pets) return;
      throw new PlusRequiredException(
        `免费版最多陪伴 ${this.free.pets} 只毛孩子，开通 Plus 可无限添加`
      );
    }
    if (key === 'plantCount') {
      const count = await this.plantInfoEntity.countBy({
        userId: Equal(userId),
        status: Equal(0),
      });
      if (count < this.free.plants) return;
      throw new PlusRequiredException(
        `免费版最多养护 ${this.free.plants} 株植物，开通 Plus 可无限添加`
      );
    }
    throw new PlusRequiredException(
      `${BENEFIT_NAMES[key] || '该功能'}为 Plus 会员专属`
    );
  }

  /**
   * 发放会员：按天数从当前有效期末尾顺延，或升级为终身
   */
  async grant(userId: number, change: MemberChange, manager?: EntityManager) {
    if (!change.lifetime) this.checkDays(change.days);
    return this.mutate(userId, change, manager, member => {
      if (change.lifetime) {
        member.isLifetime = 1;
        member.lifetimeMB = change.storageMB || BASE_MB[2];
      } else {
        const at = Math.floor(Date.now() / 1000) * 1000;
        const plan = change.planType ?? (change.days >= 365 ? 1 : 0);
        member.storageTerms = extend(
          remaining(member, at),
          at,
          plan,
          change.storageMB || BASE_MB[plan],
          Number(change.days),
          change.orderId
        );
        member.expireTime = localTime(
          member.storageTerms[member.storageTerms.length - 1].end
        );
      }
      if (change.firstYear) member.firstYearUsed = 1;
    });
  }

  /**
   * 回收会员：退款时扣回对应天数，后台撤销时立即失效
   */
  async revoke(userId: number, change: MemberChange, manager?: EntityManager) {
    if (!change.all && !change.lifetime) this.checkDays(change.days);
    return this.mutate(userId, change, manager, member => {
      const now = nowTime();
      if (change.all) {
        member.storageTerms = [];
        member.lifetimeMB = 0;
        member.isLifetime = 0;
        if (member.expireTime && member.expireTime > now) {
          member.expireTime = now;
        }
        return;
      }
      if (change.lifetime) {
        member.isLifetime = 0;
      } else if (change.orderId && member.storageTerms?.length) {
        const at = Math.floor(Date.now() / 1000) * 1000;
        const terms = remaining(member, at);
        member.storageTerms = refundTerms(terms, at, change.orderId);
        member.expireTime = localTime(
          member.storageTerms[member.storageTerms.length - 1]?.end || at
        );
      } else if (member.expireTime) {
        const rolled = addDaysTime(member.expireTime, -Number(change.days));
        member.expireTime = rolled > now ? rolled : now;
      }
      if (change.firstYear) member.firstYearUsed = 0;
    });
  }

  private checkDays(days?: number) {
    const value = Number(days);
    if (!Number.isInteger(value) || value < 1 || value > 36500) {
      throw new CoolCommException('会员天数需为 1-36500 的整数');
    }
  }

  private async mutate(
    userId: number,
    change: MemberChange,
    manager: EntityManager | undefined,
    apply: (member: MemberInfoEntity) => void
  ) {
    const run = async (em: EntityManager) => {
      const repository = em.getRepository(MemberInfoEntity);
      await repository
        .createQueryBuilder()
        .insert()
        .values({ userId })
        .orIgnore()
        // 已有会员行时 MySQL 不返回 insertId，后面统一按 userId 加锁读取。
        .updateEntity(false)
        .execute();
      const member = await repository.findOne({
        where: { userId: Equal(userId) },
        lock: { mode: 'pessimistic_write' },
      });
      apply(member);
      await repository.save(member);
      await em.getRepository(MemberLogEntity).save({
        userId,
        type: change.type,
        days: change.lifetime ? -1 : Number(change.days) || 0,
        expireTime: member.expireTime,
        isLifetime: member.isLifetime,
        orderId: change.orderId ?? null,
        operatorId: change.operatorId ?? null,
        remark: change.remark?.slice(0, 200) ?? null,
      });
      return member;
    };
    return manager
      ? run(manager)
      : this.memberInfoEntity.manager.transaction(run);
  }
}
