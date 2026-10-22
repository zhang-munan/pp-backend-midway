import { BaseEntity } from '../../base/entity/base';
import { Column, Entity, Index } from 'typeorm';

/**
 * 会员信息
 */
@Entity('member_info')
export class MemberInfoEntity extends BaseEntity {
  @Index({ unique: true })
  @Column({ comment: '用户ID' })
  userId: number;

  @Column({ comment: '到期时间', length: 20, nullable: true })
  expireTime: string;

  @Column({ comment: '终身会员', dict: ['否', '是'], default: 0 })
  isLifetime: number;

  @Column({ comment: '已享首年优惠', dict: ['否', '是'], default: 0 })
  firstYearUsed: number;
}
