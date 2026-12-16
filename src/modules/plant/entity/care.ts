import { BaseEntity } from '../../base/entity/base';
import { Column, Entity, Index } from 'typeorm';

/**
 * 养护记录（浇水/施肥/换盆/拍照/晒太阳）
 */
@Entity('plant_care')
@Index('idx_plant_care_userid', ['userId'])
@Index('idx_plant_care_plantid', ['plantId'])
export class PlantCareEntity extends BaseEntity {
  @Column({ comment: '用户ID' })
  userId: number;

  @Column({ comment: '植物ID' })
  plantId: number;

  @Column({ comment: '记录类型', dict: ['浇水', '施肥', '换盆', '拍照', '其他', '晒太阳'], default: 0 })
  type: number;

  @Column({ comment: '发生日期' })
  occurDate: string;

  @Column({ type: 'text', nullable: true, comment: '照片和视频地址' })
  attachments: string;

  @Column({ comment: '照片', nullable: true })
  photo: string;

  @Column({ comment: '植株高度（cm）', nullable: true, type: 'decimal', precision: 6, scale: 1 })
  height: number;

  @Column({ comment: '成长里程碑（新叶/开花/长高/换盆）', nullable: true, length: 20 })
  milestone: string;

  @Column({ comment: '备注', nullable: true, length: 500 })
  remark: string;
}
