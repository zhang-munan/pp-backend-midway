import { BaseEntity } from '../../base/entity/base';
import { Column, Entity, Index } from 'typeorm';

/**
 * 用户消息设置
 */
@Entity('message_setting')
export class MessageSettingEntity extends BaseEntity {
  @Index({ unique: true })
  @Column({ comment: '用户ID' })
  userId: number;

  @Column({ comment: '通知总开关（关闭后只保留站内消息）', default: 1 })
  enabled: number;

  @Column({ comment: '每日提醒时间 HH:mm', length: 5, default: '09:00' })
  remindTime: string;

  @Column({ comment: '浇水提醒', default: 1 })
  water: number;

  @Column({ comment: '施肥提醒', default: 1 })
  fertilize: number;

  @Column({ comment: '疫苗提醒', default: 1 })
  vaccine: number;

  @Column({ comment: '驱虫提醒', default: 1 })
  deworm: number;

  @Column({ comment: '用药提醒', default: 1 })
  medication: number;

  @Column({ comment: '疫苗/驱虫提前提醒天数（7/3/0）', default: 7 })
  advanceDays: number;
}
