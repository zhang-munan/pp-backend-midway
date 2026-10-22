import { BaseEntity } from '../../base/entity/base';
import { Column, Entity, Index } from 'typeorm';

/**
 * 站内消息（提醒与系统通知），提醒类按 dedupeKey 去重
 */
@Entity('message_info')
@Index('idx_message_info_user', ['userId', 'type', 'readFlag'])
export class MessageInfoEntity extends BaseEntity {
  @Column({ comment: '用户ID' })
  userId: number;

  @Column({ comment: '类型', dict: ['提醒', '系统'], default: 0 })
  type: number;

  @Column({
    comment: '分类（water/fertilize/vaccine/deworm/medication/member/order/family/system）',
    length: 20,
    default: 'system',
  })
  category: string;

  @Column({ comment: '标题', length: 100 })
  title: string;

  @Column({ comment: '内容', length: 500, nullable: true })
  content: string;

  @Column({ comment: '配图', nullable: true })
  image: string;

  @Column({ comment: '关联业务（plant/pet/pet_health/order/family）', length: 30, nullable: true })
  bizType: string;

  @Column({ comment: '关联业务ID', nullable: true })
  bizId: number;

  @Column({ comment: '点击跳转的小程序页面', nullable: true })
  page: string;

  @Index({ unique: true })
  @Column({ comment: '去重键', length: 120, nullable: true })
  dedupeKey: string;

  @Column({ comment: '已读', dict: ['未读', '已读'], default: 0 })
  readFlag: number;

  @Column({
    comment: '推送状态',
    dict: ['无需推送', '已推送', '推送失败', '未授权', '已关闭通知'],
    default: 0,
  })
  pushStatus: number;

  @Column({ comment: '推送渠道', dict: ['', '小程序订阅', '服务号'], default: 0 })
  pushChannel: number;

  @Column({ comment: '推送失败原因', length: 255, nullable: true })
  pushError: string;

  @Column({ comment: '扩展数据（JSON，预留商品卡片等）', type: 'text', nullable: true })
  extra: string;
}
