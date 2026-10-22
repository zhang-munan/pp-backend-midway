import { BaseEntity } from '../../base/entity/base';
import { Column, Entity, Index } from 'typeorm';

/**
 * 小程序订阅消息可用次数（一次性订阅，每次授权 +1，每次发送 -1）
 */
@Entity('message_subscribe')
@Index('uk_message_subscribe', ['userId', 'templateKey'], { unique: true })
export class MessageSubscribeEntity extends BaseEntity {
  @Column({ comment: '用户ID' })
  userId: number;

  @Column({ comment: '模板标识（care/medication）', length: 50 })
  templateKey: string;

  @Column({ comment: '剩余可发送次数', default: 0 })
  remainCount: number;
}
