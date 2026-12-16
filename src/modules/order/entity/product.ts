import { BaseEntity } from '../../base/entity/base';
import { Column, Entity } from 'typeorm';

/**
 * 会员套餐
 */
@Entity('product_info')
export class ProductInfoEntity extends BaseEntity {
  @Column({ type: 'varchar', length: 100, comment: '套餐名称' })
  name: string;

  @Column({ type: 'varchar', length: 200, comment: '副标题/宣传语', nullable: true })
  subtitle: string;

  @Column({
    comment: '套餐类型',
    dict: ['月卡', '年卡', '终身', '空间扩容'],
    default: 0,
  })
  planType: number;

  @Column({ default: 0, comment: '账号基础容量或扩容包增量 MB' })
  storageMB: number;

  @Column({ comment: '会员天数（终身卡忽略）', default: 30 })
  durationDays: number;

  @Column({ type: 'varchar', length: 30, comment: '角标内容', nullable: true })
  tagContent: string;

  @Column({ type: 'varchar', length: 20, comment: '角标背景色', nullable: true })
  tagBackgroundColor: string;

  @Column({ type: 'text', comment: '套餐描述', nullable: true })
  description: string;

  @Column({ type: 'bigint', unsigned: true, comment: '原价（分）', default: 0 })
  originalPrice: number;

  @Column({ type: 'bigint', unsigned: true, comment: '售价（分）', default: 0 })
  sellPrice: number;

  @Column({
    type: 'bigint',
    unsigned: true,
    comment: '首年优惠价（分，仅年卡、0 表示无优惠）',
    default: 0,
  })
  firstPrice: number;

  @Column({ comment: '状态', default: 1, dict: ['下架', '上架'] })
  status: number;

  @Column({ comment: '排序', default: 0 })
  sortOrder: number;
}
