import { BaseEntity } from '../../base/entity/base';
import { Column, Entity, Index } from 'typeorm';

/**
 * 意见反馈
 */
@Entity('feedback_info')
@Index('idx_feedback_user', ['userId'])
export class FeedbackInfoEntity extends BaseEntity {
  @Column({ comment: '用户ID' })
  userId: number;

  @Column({ comment: '反馈类型', dict: ['功能建议', '遇到问题', '投诉举报', '其他'], default: 0 })
  type: number;

  @Column({ comment: '反馈内容', type: 'text' })
  content: string;

  @Column({ comment: '截图', type: 'json', nullable: true })
  images: string[];

  @Column({ comment: '联系方式', nullable: true, length: 100 })
  contact: string;

  @Column({ comment: '状态', dict: ['待处理', '已回复', '已关闭'], default: 0 })
  status: number;

  @Column({ comment: '管理员回复', type: 'text', nullable: true })
  reply: string;

  @Column({ comment: '回复时间', nullable: true, type: 'varchar', length: 19 })
  replyTime: string;
}
