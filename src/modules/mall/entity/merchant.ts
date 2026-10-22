import { BaseEntity } from '../../base/entity/base';
import { Column, Entity, Index } from 'typeorm';

/**
 * 商家（二期预留）
 */
@Entity('mall_merchant')
@Index('idx_mall_merchant_status', ['status'])
export class MallMerchantEntity extends BaseEntity {
  @Column({ comment: '商家名称', length: 100 })
  name: string;

  @Column({ comment: 'Logo', nullable: true })
  logo: string;

  @Column({ comment: '经营类目', dict: ['宠物用品', '宠物医疗', '园艺绿植', '综合'], default: 0 })
  category: number;

  @Column({ comment: '联系人', length: 50, nullable: true })
  contactName: string;

  @Column({ comment: '联系电话', length: 20, nullable: true })
  contactPhone: string;

  @Column({ comment: '营业执照/资质（JSON 数组）', type: 'text', nullable: true })
  licenses: string;

  @Column({ comment: '平台抽佣（千分比）', default: 0 })
  commissionRate: number;

  @Column({ comment: '绑定的小程序用户ID（商家管理员）', nullable: true })
  ownerUserId: number;

  @Column({ comment: '状态', dict: ['待审核', '营业中', '已停用', '已驳回'], default: 0 })
  status: number;

  @Column({ comment: '备注', length: 500, nullable: true })
  remark: string;
}
