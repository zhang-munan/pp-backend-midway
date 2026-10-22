import { BaseEntity } from '../../base/entity/base';
import { Column, Entity, Index } from 'typeorm';

/**
 * 植物档案
 */
@Entity('plant_info')
@Index('idx_plant_info_userid', ['userId'])
export class PlantInfoEntity extends BaseEntity {
  @Column({ comment: '用户ID' })
  userId: number;

  @Column({ comment: '植物昵称', length: 50 })
  name: string;

  @Column({ comment: '品种名称', nullable: true, length: 100 })
  speciesName: string;

  @Column({ comment: '照片', nullable: true })
  avatar: string;

  @Column({ comment: '摆放位置', dict: ['客厅', '阳台', '卧室', '书房', '办公桌', '厨房', '户外', '其他'], default: 0 })
  location: number;

  @Column({ comment: '到家日', nullable: true })
  arriveDate: string;

  @Column({ comment: '浇水周期（天）', default: 5 })
  waterCycleDays: number;

  @Column({ comment: '上次浇水日期', nullable: true })
  lastWaterDate: string;

  @Column({ comment: '下次浇水日期（自动计算）', nullable: true })
  nextWaterDate: string;

  @Column({ comment: '施肥周期（天，0=不提醒）', default: 0 })
  fertilizeCycleDays: number;

  @Column({ comment: '上次施肥日期', nullable: true })
  lastFertilizeDate: string;

  @Column({ comment: '状态', dict: ['正常', '已枯萎', '已送人'], default: 0 })
  status: number;

  @Column({ comment: '备注', type: 'text', nullable: true })
  description: string;
}
