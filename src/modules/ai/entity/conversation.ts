import { BaseEntity } from '../../base/entity/base';
import { Column, Entity, Index } from 'typeorm';

/**
 * AI 咨询会话
 */
@Entity('ai_conversation')
@Index('idx_ai_conversation_user', ['userId', 'lastTime'])
export class AiConversationEntity extends BaseEntity {
  @Column({ comment: '用户ID' })
  userId: number;

  @Column({ comment: '模式', dict: ['直接提问', '宠物问诊', '植物诊断', '品种识别'], default: 0 })
  mode: number;

  @Column({ comment: '分类', dict: ['综合', '宠物', '植物'], default: 0 })
  kind: number;

  @Column({ comment: '关联档案类型', dict: ['无', '宠物', '植物'], default: 0 })
  targetType: number;

  @Column({ comment: '关联档案ID', nullable: true })
  targetId: number;

  @Column({ comment: '标题', length: 50 })
  title: string;

  @Column({ comment: '封面图', nullable: true, length: 500 })
  cover: string;

  @Column({ comment: '最近一次回答摘要', nullable: true, length: 255 })
  summary: string;

  @Column({ comment: '消息条数', default: 0 })
  messageCount: number;

  @Column({ comment: '最近消息时间', length: 19 })
  lastTime: string;
}
