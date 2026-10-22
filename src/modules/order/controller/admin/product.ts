import { CoolController, BaseController } from '@cool-midway/core';
import { ProductInfoEntity } from '../../entity/product';

/**
 * 会员套餐管理
 */
@CoolController({
  api: ['add', 'delete', 'update', 'info', 'list', 'page'],
  entity: ProductInfoEntity,
  pageQueryOp: {
    fieldEq: ['a.status', 'a.planType'],
    keyWordLikeFields: ['a.name', 'a.subtitle'],
    addOrderBy: { sortOrder: 'ASC', createTime: 'DESC' },
  },
})
export class AdminProductController extends BaseController {}
