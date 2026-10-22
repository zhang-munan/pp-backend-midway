import { BaseEntity } from '../../base/entity/base';
import { Column, Entity, Index } from 'typeorm';

/**
 * 家庭成员：主人发出邀请，被邀请人接受后可只读查看主人共享的档案
 */
@Entity('family_member')
@Index('idx_family_owner', ['ownerId'])
@Index('idx_family_member', ['memberUserId'])
export class FamilyMemberEntity extends BaseEntity {
  @Column({ comment: '主人用户ID' })
  ownerId: number;

  @Column({ comment: '成员用户ID（接受邀请后写入）', nullable: true })
  memberUserId: number;

  @Index('uk_family_invite_code', { unique: true })
  @Column({ comment: '邀请码', length: 32 })
  inviteCode: string;

  @Column({ comment: '状态', dict: ['待接受', '已加入', '已移除', '已撤销'], default: 0 })
  status: number;

  @Column({ comment: '邀请过期时间', type: 'varchar', length: 19 })
  expireTime: string;

  @Column({ comment: '加入时间', type: 'varchar', length: 19, nullable: true })
  joinTime: string;
}
