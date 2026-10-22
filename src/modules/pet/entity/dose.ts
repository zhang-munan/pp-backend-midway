import { BaseEntity } from '../../base/entity/base';
import { Column, Entity, Index } from 'typeorm';

/**
 * 用药服用记录：每个疗程、每天、每个时间点一条
 */
@Entity('pet_dose_log')
@Index('uk_pet_dose', ['healthId', 'doseDate', 'doseTime'], { unique: true })
@Index('idx_pet_dose_user', ['userId'])
export class PetDoseLogEntity extends BaseEntity {
  @Column({ comment: '用户ID' })
  userId: number;

  @Column({ comment: '宠物ID' })
  petId: number;

  @Column({ comment: '用药记录ID' })
  healthId: number;

  @Column({ comment: '服用日期', length: 10 })
  doseDate: string;

  @Column({ comment: '计划时间点 HH:mm', length: 5 })
  doseTime: string;
}
