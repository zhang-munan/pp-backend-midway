import { BaseEntity } from '../../base/entity/base';
import { Column, Entity, Index } from 'typeorm';

/**
 * 病害急救：症状 → 可能原因 → 抢救步骤
 */
@Entity('plant_disease')
@Index('idx_plant_disease_status', ['status'])
export class PlantDiseaseEntity extends BaseEntity {
  @Column({ comment: '症状名（如黄叶）', length: 30 })
  name: string;

  @Column({ comment: '症状描述', length: 500 })
  symptom: string;

  @Column({ comment: '可能原因', type: 'text' })
  causes: string;

  @Column({ comment: '抢救步骤（JSON 数组：[{title, content}]）', type: 'text' })
  steps: string;

  @Column({ comment: '配图', nullable: true })
  image: string;

  @Column({ comment: '状态', dict: ['草稿', '待审核', '已发布'], default: 0 })
  status: number;

  @Column({ comment: '来源', dict: ['人工', 'AI'], default: 0 })
  source: number;

  @Column({ comment: '排序', default: 0 })
  sort: number;
}
