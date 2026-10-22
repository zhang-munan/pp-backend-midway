import { BaseEntity } from '../../base/entity/base';
import { Column, Entity, Index } from 'typeorm';

/**
 * AI 每日用量（问答与识别分开计数）
 */
@Entity('ai_usage')
@Index('uk_ai_usage', ['userId', 'date', 'kind'], { unique: true })
export class AiUsageEntity extends BaseEntity {
  @Column({ comment: '用户ID' })
  userId: number;

  @Column({ comment: '日期', length: 10 })
  date: string;

  @Column({ comment: '类型', dict: ['问答', '识别'], default: 0 })
  kind: number;

  @Column({ comment: '已用次数', default: 0 })
  used: number;
}
