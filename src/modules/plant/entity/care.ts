import { BaseEntity } from '../../base/entity/base';
import { Column, Entity, Index } from 'typeorm';

/**
 * 养护记录（浇水/施肥/换盆/拍照）
 */
@Entity('plant_care')
@Index('idx_plant_care_userid', ['userId'])
@Index('idx_plant_care_plantid', ['plantId'])
export class PlantCareEntity extends BaseEntity {
  @Column({ comment: '用户ID' })
  userId: number;

  @Column({ comment: '植物ID' })
  plantId: number;

  @Column({ comment: '记录类型', dict: ['浇水', '施肥', '换盆', '拍照', '其他'], default: 0 })
  type: number;

  @Column({ comment: '发生日期' })
  occurDate: string;

  @Column({ comment: '照片', nullable: true })
  photo: string;

  @Column({ comment: '备注', nullable: true, length: 500 })
  remark: string;
}
