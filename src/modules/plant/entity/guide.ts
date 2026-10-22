import { BaseEntity } from '../../base/entity/base';
import { Column, Entity, Index } from 'typeorm';

/**
 * 养护攻略：按品种分区（光照/浇水/施肥/换盆/繁殖/病害）；speciesId 为空时是通用攻略
 */
@Entity('plant_guide')
@Index('idx_plant_guide_species', ['speciesId', 'status'])
export class PlantGuideEntity extends BaseEntity {
  @Column({ comment: '品种ID（空=通用）', nullable: true })
  speciesId: number;

  @Column({ comment: '品种名（冗余展示）', nullable: true, length: 100 })
  speciesName: string;

  @Column({ comment: '分区', dict: ['光照', '浇水', '施肥', '换盆', '繁殖', '病害'], default: 0 })
  section: number;

  @Column({ comment: '一句话要点', length: 50 })
  title: string;

  @Column({ comment: '正文', type: 'text' })
  content: string;

  @Column({ comment: '状态', dict: ['草稿', '待审核', '已发布'], default: 0 })
  status: number;

  @Column({ comment: '来源', dict: ['人工', 'AI'], default: 0 })
  source: number;

  @Column({ comment: '排序', default: 0 })
  sort: number;
}
