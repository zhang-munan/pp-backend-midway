import { BaseEntity } from '../../base/entity/base';
import { Column, Entity, Index } from 'typeorm';

/**
 * 商品 SKU（二期预留）
 * remindCategory 与 message_info.category 对应，用于在提醒消息中推荐商品卡片
 */
@Entity('mall_product_sku')
@Index('idx_mall_sku_merchant', ['merchantId'])
@Index('idx_mall_sku_remind', ['remindCategory', 'status'])
export class MallProductSkuEntity extends BaseEntity {
  @Column({ comment: '商家ID' })
  merchantId: number;

  @Column({ comment: '商品名称', length: 100 })
  title: string;

  @Column({ comment: '规格名称', length: 100, nullable: true })
  specName: string;

  @Column({ comment: '适用对象', dict: ['通用', '宠物', '植物'], default: 0 })
  target: number;

  @Column({ comment: '适用物种（JSON 数组，对应 pet_info.species）', nullable: true })
  species: string;

  @Column({
    comment: '关联提醒分类（water/fertilize/vaccine/deworm/medication）',
    length: 20,
    nullable: true,
  })
  remindCategory: string;

  @Column({ comment: '主图', nullable: true })
  image: string;

  @Column({ comment: '详情图（JSON 数组）', type: 'text', nullable: true })
  images: string;

  @Column({ type: 'bigint', unsigned: true, comment: '售价（分）', default: 0 })
  price: number;

  @Column({ type: 'bigint', unsigned: true, comment: '划线价（分）', default: 0 })
  originalPrice: number;

  @Column({ comment: '库存', default: 0 })
  stock: number;

  @Column({ comment: '销量', default: 0 })
  sales: number;

  @Column({ comment: '状态', dict: ['下架', '上架'], default: 0 })
  status: number;

  @Column({ comment: '排序', default: 0 })
  sort: number;
}
