import { BaseEntity } from '../../base/entity/base';
import { Column, Entity, Index } from 'typeorm';

/**
 * 宠物档案
 */
@Entity('pet_info')
@Index('idx_pet_info_userid', ['userId'])
export class PetInfoEntity extends BaseEntity {
  @Column({ comment: '用户ID' })
  userId: number;

  @Column({ comment: '宠物昵称', length: 50 })
  name: string;

  @Column({ comment: '物种', dict: ['猫', '狗', '兔', '仓鼠', '鸟', '鱼', '爬宠', '其他'], default: 0 })
  species: number;

  @Column({ comment: '品种', nullable: true, length: 100 })
  breed: string;

  @Column({ comment: '头像', nullable: true })
  avatar: string;

  @Column({ comment: '性别', dict: ['未知', '公', '母'], default: 0 })
  gender: number;

  @Column({ comment: '生日', nullable: true })
  birthday: string;

  @Column({ comment: '到家日', nullable: true })
  arriveDate: string;

  @Column({ comment: '绝育状态', dict: ['未绝育', '已绝育', '未知'], default: 0 })
  neutered: number;

  @Column({ comment: '简介', type: 'text', nullable: true })
  description: string;

  @Column({ comment: '状态', dict: ['正常', '已离世', '已送养'], default: 0 })
  status: number;

  @Column({ comment: '共享给家庭成员', dict: ['否', '是'], default: 0 })
  shared: number;

  @Column({ comment: '数据来源', dict: ['用户录入', 'AI识别', '商城订单', '商家服务'], default: 0 })
  sourceType: number;
}
