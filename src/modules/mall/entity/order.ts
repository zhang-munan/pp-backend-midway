import { BaseEntity } from '../../base/entity/base';
import { Column, Entity, Index } from 'typeorm';

/**
 * 商城订单（二期预留）
 */
@Entity('mall_order')
@Index('idx_mall_order_user', ['userId'])
@Index('idx_mall_order_merchant', ['merchantId', 'status'])
export class MallOrderEntity extends BaseEntity {
  @Index('uk_mall_order_no', { unique: true })
  @Column({ comment: '订单号', length: 64 })
  orderNo: string;

  @Column({ comment: '用户ID' })
  userId: number;

  @Column({ comment: '商家ID' })
  merchantId: number;

  @Column({ comment: 'SKU ID' })
  skuId: number;

  @Column({ comment: '商品快照（标题/规格/图片）', type: 'text', nullable: true })
  snapshot: string;

  @Column({ comment: '数量', default: 1 })
  quantity: number;

  @Column({ type: 'bigint', unsigned: true, comment: '实付金额（分）', default: 0 })
  payAmount: number;

  @Column({
    comment: '状态',
    dict: ['待支付', '待发货', '已发货', '已完成', '已关闭', '已退款'],
    default: 0,
  })
  status: number;

  @Column({ comment: '收货信息快照（JSON）', type: 'text', nullable: true })
  address: string;

  @Column({ comment: '物流单号', length: 64, nullable: true })
  logisticsNo: string;

  @Column({ comment: '第三方支付流水号', length: 64, nullable: true })
  tradeNo: string;

  @Column({ comment: '支付时间', type: 'varchar', length: 19, nullable: true })
  payTime: string;

  @Column({ comment: '来源提醒消息ID（从商品卡片下单）', nullable: true })
  sourceMessageId: number;

  @Column({ comment: '关联档案类型', dict: ['无', '宠物', '植物'], default: 0 })
  targetType: number;

  @Column({ comment: '关联档案ID', nullable: true })
  targetId: number;
}
