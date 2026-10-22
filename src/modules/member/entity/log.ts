import { BaseEntity } from '../../base/entity/base';
import { Column, Entity, Index } from 'typeorm';

/**
 * 会员变更记录
 */
@Entity('member_log')
export class MemberLogEntity extends BaseEntity {
  @Index()
  @Column({ comment: '用户ID' })
  userId: number;

  @Column({
    comment: '类型',
    dict: ['购买', '后台发放', '退款回收', '后台撤销'],
    default: 0,
  })
  type: number;

  @Column({ comment: '变更天数，终身为 -1', default: 0 })
  days: number;

  @Column({ comment: '变更后到期时间', length: 20, nullable: true })
  expireTime: string;

  @Column({ comment: '变更后是否终身', default: 0 })
  isLifetime: number;

  @Index()
  @Column({ comment: '关联订单ID', nullable: true })
  orderId: number;

  @Column({ comment: '操作人（后台管理员ID）', nullable: true })
  operatorId: number;

  @Column({ comment: '备注', length: 200, nullable: true })
  remark: string;
}
