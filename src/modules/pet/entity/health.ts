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

  @Column({ comment: '提醒已被后续记录接替', dict: ['进行中', '已接替'], default: 0 })
  closed: number;

  @Column({ comment: '用药时间点（JSON 数组，HH:mm）', nullable: true, length: 200 })
  doseTimes: string;

  @Column({ comment: '疗程结束日期（用药）', nullable: true })
  endDate: string;

  @Column({ comment: '发生时间 HH:mm（打卡等）', nullable: true, length: 5 })
  occurTime: string;

  @Column({ comment: '用量/每次剂量（驱虫、用药）', nullable: true, length: 50 })
  dosage: string;

  @Column({ comment: '医院（就医、疫苗）', nullable: true, length: 100 })
  hospital: string;

  @Column({ comment: '诊断/情况（就医）', nullable: true, length: 500 })
  diagnosis: string;

  @Column({ comment: '费用（元）', nullable: true, type: 'decimal', precision: 10, scale: 2 })
  cost: number;

  @Column({ comment: '是否提醒（疫苗/驱虫/用药）', dict: ['关闭', '开启'], default: 1 })
  remind: number;

  @Column({ comment: '备注', nullable: true, length: 500 })
  remark: string;

  @Column({ comment: '附件（照片）', nullable: true, type: 'text' })
  attachments: string;

  @Column({ comment: '数据来源', dict: ['用户录入', 'AI识别', '商城订单', '商家服务'], default: 0 })
  sourceType: number;
}
