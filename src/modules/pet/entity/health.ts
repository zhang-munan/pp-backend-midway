import { BaseEntity } from '../../base/entity/base';
import { Column, Entity, Index } from 'typeorm';

/**
 * 健康记录（疫苗/驱虫/用药/就医/日常 统一表，type 区分）
 */
@Entity('pet_health')
@Index('idx_pet_health_userid', ['userId'])
@Index('idx_pet_health_petid', ['petId'])
export class PetHealthEntity extends BaseEntity {
  @Column({ comment: '用户ID' })
  userId: number;

  @Column({ comment: '宠物ID' })
  petId: number;

  @Column({ comment: '记录类型', dict: ['疫苗', '驱虫', '体重', '用药', '就医', '日常'], default: 0 })
  type: number;

  @Column({ comment: '项目名称（疫苗名/驱虫药名/医院等）', length: 100 })
  itemName: string;

  @Column({ comment: '分类细分', nullable: true, length: 50 })
  subType: string;

  @Column({ comment: '发生日期' })
  occurDate: string;

  @Column({ comment: '数值（体重kg/剂量等）', nullable: true, type: 'decimal', precision: 6, scale: 2 })
  value: number;

  @Column({ comment: '单位', nullable: true, length: 20 })
  unit: string;

  @Column({ comment: '周期天数（0=不循环，疫苗/驱虫用）', default: 0 })
  cycleDays: number;

  @Column({ comment: '下次日期（自动计算）', nullable: true })
  nextDate: string;

  @Column({ comment: '备注', nullable: true, length: 500 })
  remark: string;

  @Column({ comment: '附件（照片）', nullable: true, type: 'text' })
  attachments: string;
}
