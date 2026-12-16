import { BaseEntity, transformerTextJson } from '../../base/entity/base';
import { Column, Entity, Index } from 'typeorm';

/**
 * 订单信息
 */
@Entity('order_info')
export class OrderInfoEntity extends BaseEntity {
  @Index()
  @Column({ type: 'bigint', comment: '用户ID' })
  userId: number;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 32, comment: '订单编号' })
  orderNo: string;

  @Column({
    comment: '订单类型',
    dict: ['会员', '商城', '空间扩容'],
    default: 0,
  })
  orderType: number;

  @Column({ type: 'bigint', comment: '商品ID', nullable: true })
  productId: number;

  @Column({ type: 'varchar', length: 100, comment: '商品名称', nullable: true })
  productName: string;

  @Column({ type: 'int', comment: '数量', default: 1 })
  quantity: number;

  @Column({ type: 'bigint', unsigned: true, comment: '商品原价（分）', default: 0 })
  originalPrice: number;

  @Column({ type: 'bigint', unsigned: true, comment: '优惠金额（分）', default: 0 })
  discountAmount: number;

  @Column({ type: 'bigint', unsigned: true, comment: '实付金额（分）', default: 0 })
  payAmount: number;

  @Column({
    type: 'tinyint',
    comment: '支付方式',
    nullable: true,
    dict: ['', '微信支付', '模拟支付'],
  })
  payMethod: number;

  @Index()
  @Column({
    type: 'tinyint',
    comment: '订单状态',
    default: 0,
    dict: ['待支付', '已支付', '已退款', '已关闭'],
  })
  status: number;

  @Column({ type: 'datetime', comment: '支付时间', nullable: true })
  payTime: Date;

  @Column({ type: 'varchar', length: 64, comment: '第三方支付流水号', nullable: true })
  tradeNo: string;

  @Column({
    type: 'text',
    comment: '下单快照（套餐类型、天数、是否首年优惠）',
    nullable: true,
    transformer: transformerTextJson,
  })
  payParams: any;

  @Column({ type: 'bigint', unsigned: true, comment: '退款金额（分）', default: 0 })
  refundAmount: number;

  @Column({ type: 'datetime', comment: '退款时间', nullable: true })
  refundTime: Date;

  @Column({ type: 'varchar', length: 200, comment: '退款原因', nullable: true })
  refundReason: string;

  @Index()
  @Column({
    type: 'tinyint',
    comment: '退款状态',
    default: 0,
    dict: ['未申请', '待审批', '已退款', '已拒绝', '退款处理中', '退款失败'],
  })
  refundStatus: number;

  @Column({ type: 'datetime', comment: '退款申请时间', nullable: true })
  refundApplyTime: Date;

  @Column({ type: 'datetime', comment: '退款审批时间', nullable: true })
  refundAuditTime: Date;

  @Column({ type: 'bigint', comment: '退款审批人ID', nullable: true })
  refundAuditUserId: number;

  @Column({ type: 'varchar', length: 200, comment: '退款拒绝或失败原因', nullable: true })
  refundRejectReason: string;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 64, comment: '商户退款单号', nullable: true })
  refundNo: string;

  @Column({ type: 'varchar', length: 20, comment: '下单平台', nullable: true })
  platform: string;

  @Column({ type: 'varchar', length: 45, comment: '客户端IP', nullable: true })
  clientIp: string;

  @Column({ type: 'varchar', length: 200, comment: '备注', nullable: true })
  remark: string;
}
