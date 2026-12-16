import { BaseService } from '@cool-midway/core';
import { Inject, Provide } from '@midwayjs/core';
import { InjectEntityModel } from '@midwayjs/typeorm';
import { Equal, Repository } from 'typeorm';
import { ProductInfoEntity } from '../entity/product';
import { MemberService, PLAN_TYPE } from '../../member/service/info';

import { BASE_MB, FREE_MB } from '../../member/service/storage';

export function capacity(p: Partial<ProductInfoEntity>) {
  return Number(p.storageMB) || BASE_MB[p.planType] || 0;
}
export function version(p: Partial<ProductInfoEntity>, amount: number) {
  return [
    1,
    p.planType,
    p.durationDays,
    capacity(p),
    amount,
    p.sellPrice,
    p.firstPrice,
  ].join('-');
}

/**
 * 会员套餐
 */
@Provide()
export class ProductInfoService extends BaseService {
  @InjectEntityModel(ProductInfoEntity)
  productInfoEntity: Repository<ProductInfoEntity>;

  @Inject()
  memberService: MemberService;

  /**
   * 计算用户实际支付价格：年卡首年优惠每个用户只享受一次
   */
  quote(product: ProductInfoEntity, firstYearUsed: boolean) {
    const firstPrice = Number(product.firstPrice) || 0;
    const firstYear =
      product.planType === PLAN_TYPE.YEAR && firstPrice > 0 && !firstYearUsed;
    return {
      payAmount: firstYear ? firstPrice : Number(product.sellPrice),
      firstYear,
    };
  }

  /**
   * 上架套餐，附带当前用户的实付价
   */
  async listProducts(userId?: number) {
    const [products, member] = await Promise.all([
      this.productInfoEntity.find({
        where: { status: Equal(1) },
        order: { sortOrder: 'ASC', id: 'ASC' },
      }),
      userId ? this.memberService.status(userId) : null,
    ]);
    // 历史初始化脚本可能已插入多条完全相同的套餐，只展示排在前面的一个。
    const seen = new Set<string>();
    return products.flatMap(product => {
      const price = this.quote(product, !!member?.firstYearUsed);
      const spec = version(product, price.payAmount);
      if (seen.has(spec)) return [];
      seen.add(spec);
      return [
        {
          ...product,
          storageMB: capacity(product),
          freeMB: FREE_MB,
          version: spec,
          ...price,
        },
      ];
    });
  }
}
