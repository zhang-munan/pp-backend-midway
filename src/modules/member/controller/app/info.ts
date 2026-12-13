import { CoolController, BaseController } from '@cool-midway/core';
import { Get, Inject } from '@midwayjs/core';
import { MemberService } from '../../service/info';

/**
 * 会员-App端
 */
@CoolController({
  api: [],
  prefix: '/app/member/info',
})
export class AppMemberInfoController extends BaseController {
  @Inject()
  ctx;

  @Inject()
  memberService: MemberService;

  @Get('/status', { summary: '会员状态' })
  async status() {
    const status = await this.memberService.status(this.ctx.user.id);
    // 兼容仍依赖此字段展示购买按钮的旧版小程序。
    return this.ok({ ...status, iosPayEnabled: true });
  }
}
