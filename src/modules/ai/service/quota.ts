import { Inject, Provide } from '@midwayjs/core';
import { InjectEntityModel } from '@midwayjs/typeorm';
import { Repository } from 'typeorm';
import { AiUsageEntity } from '../entity/usage';
import { MemberService } from '../../member/service/info';
import { PlusRequiredException } from '../../member/exception';
import { isDuplicateError } from '../../message/service/info';
import { today } from '../../../comm/date';

export const USAGE_KIND = { ASK: 0, IDENTIFY: 1 };

/**
 * AI 每日额度：免费用户问答与识别分开计数，Plus 不限次数（仍记录用量）
 */
@Provide()
export class AiQuotaService {
  @InjectEntityModel(AiUsageEntity)
  aiUsageEntity: Repository<AiUsageEntity>;

  @Inject()
  memberService: MemberService;

  limitOf(kind: number) {
    const free = this.memberService.free;
    return kind === USAGE_KIND.IDENTIFY ? free.aiIdentify : free.aiAsk;
  }

  async quota(userId: number) {
    const [isPlus, rows] = await Promise.all([
      this.memberService.isPlus(userId),
      this.aiUsageEntity.findBy({ userId, date: today() }),
    ]);
    const item = (kind: number) => {
      const used = rows.find(r => r.kind === kind)?.used || 0;
      const limit = this.limitOf(kind);
      return {
        used,
        limit: isPlus ? null : limit,
        remaining: isPlus ? null : Math.max(0, limit - used),
      };
    };
    return { isPlus, ask: item(USAGE_KIND.ASK), identify: item(USAGE_KIND.IDENTIFY) };
  }

  /**
   * 原子占用一次额度，免费用户用完时抛出 PlusRequiredException
   */
  async consume(userId: number, kind: number) {
    const date = today();
    try {
      await this.aiUsageEntity.insert({ userId, date, kind, used: 0 });
    } catch (e) {
      if (!isDuplicateError(e)) throw e;
    }
    const isPlus = await this.memberService.isPlus(userId);
    const limit = this.limitOf(kind);
    const qb = this.aiUsageEntity
      .createQueryBuilder()
      .update()
      .set({ used: () => 'used + 1' })
      .where('userId = :userId AND date = :date AND kind = :kind', { userId, date, kind });
    if (!isPlus) qb.andWhere('used < :limit', { limit });
    const result = await qb.execute();
    if (!result.affected) {
      throw new PlusRequiredException(
        `今天的 ${limit} 次免费${kind === USAGE_KIND.IDENTIFY ? '识别' : '咨询'}用完啦，明天会恢复；开通 Plus 可无限使用`
      );
    }
    return { date, kind };
  }

  /** 调用失败时退回额度 */
  async refund(userId: number, kind: number, date: string) {
    await this.aiUsageEntity
      .createQueryBuilder()
      .update()
      .set({ used: () => 'GREATEST(used - 1, 0)' })
      .where('userId = :userId AND date = :date AND kind = :kind', { userId, date, kind })
      .execute();
  }
}
