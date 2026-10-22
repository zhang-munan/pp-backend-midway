import { BaseEntity } from '../../base/entity/base';
import { Column, Entity, Index } from 'typeorm';

/**
 * 延后提醒：在 untilDate 之前不再生成该对象的提醒
 */
@Entity('message_snooze')
@Index('uk_message_snooze', ['bizType', 'bizId'], { unique: true })
export class MessageSnoozeEntity extends BaseEntity {
  @Column({ comment: '用户ID' })
  userId: number;

  @Column({ comment: '业务类型（plant/pet_health）', length: 30 })
  bizType: string;

  @Column({ comment: '业务ID' })
  bizId: number;

  @Column({ comment: '延后到（含当天恢复提醒）', length: 10 })
  untilDate: string;
}
