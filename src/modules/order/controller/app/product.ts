import {
  CoolController,
  BaseController,
  CoolTag,
  CoolUrlTag,
  TagTypes,
} from '@cool-midway/core';
import { Get, Inject } from '@midwayjs/core';
import { ProductInfoService } from '../../service/product';

/**
 * 会员套餐-App端
 */
@CoolUrlTag()
@CoolController({
  api: [],
  prefix: '/app/order/product',
})
export class AppProductController extends BaseController {
  @Inject()
  ctx;

  @Inject()
  productInfoService: ProductInfoService;

  /** 未登录也可浏览；登录后按是否已享首年优惠返回实付价 */
  @CoolTag(TagTypes.IGNORE_TOKEN)
  @Get('/list', { summary: '套餐列表' })
  async list() {
    return this.ok(await this.productInfoService.listProducts(this.ctx.user?.id));
  }
}
