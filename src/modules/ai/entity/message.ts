import { BaseEntity } from '../../base/entity/base';
import { Column, Entity, Index } from 'typeorm';

/**
 * AI 会话消息
 */
@Entity('ai_message')
@Index('idx_ai_message_conversation', ['conversationId', 'id'])
export class AiMessageEntity extends BaseEntity {
  @Column({ comment: '会话ID' })
  conversationId: number;

  @Column({ comment: '用户ID' })
  userId: number;

  @Column({ comment: '角色', dict: ['用户', '助手'], default: 0 })
  role: number;

  @Column({ comment: '文本内容', type: 'text' })
  content: string;

  @Column({ comment: '图片', nullable: true, length: 500 })
  image: string;

  @Column({ comment: '结构化结果JSON', type: 'text', nullable: true })
  structured: string;

  @Column({ comment: '模型', nullable: true, length: 100 })
  model: string;

  @Column({ comment: '输入token', default: 0 })
  promptTokens: number;

  @Column({ comment: '输出token', default: 0 })
  completionTokens: number;

  @Column({ comment: '内容安全', dict: ['通过', '已拦截'], default: 0 })
  secStatus: number;
}
