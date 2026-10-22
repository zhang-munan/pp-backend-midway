import { BaseEntity } from '../../base/entity/base';
import { Column, Entity, Index } from 'typeorm';

/**
 * 植物品种库（内置养护参数，db.json 种子导入；AI 生成的需审核后发布）
 */
@Entity('plant_species')
@Index('idx_plant_species_name', ['name'], { unique: true })
export class PlantSpeciesEntity extends BaseEntity {
  @Column({ comment: '品种名', length: 100 })
  name: string;

  @Column({ comment: '别名', nullable: true, length: 200 })
  alias: string;

  @Column({ comment: '学名', nullable: true, length: 100 })
  scientificName: string;

  @Column({ comment: '浇水周期（天）' })
  waterCycleDays: number;

  @Column({ comment: '季节调整（JSON：夏/冬天数）', nullable: true, length: 100 })
  seasonAdjust: string;

  @Column({ comment: '施肥周期（天，0=不需要）', default: 0 })
  fertilizeCycleDays: number;

  @Column({ comment: '光照需求', dict: ['耐阴', '半阴', '散射光', '喜阳'], default: 2 })
  light: number;

  @Column({ comment: '难度', dict: ['新手友好', '一般', '进阶'], default: 0 })
  difficulty: number;

  @Column({ comment: '养护要点', type: 'text', nullable: true })
  tips: string;

  @Column({ comment: '状态', dict: ['待审核', '已发布', '已驳回'], default: 1 })
  status: number;

  @Column({ comment: '来源', dict: ['内置', '人工', 'AI'], default: 0 })
  source: number;
}
