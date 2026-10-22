import { CoolController, BaseController } from '@cool-midway/core';
import { Get, Inject } from '@midwayjs/core';
import { MemberService } from '../../service/info';
import { BaseSysParamService } from '../../../base/service/sys/param';
import { isTrue } from '../../../../comm/value';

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

  @Inject()
  baseSysParamService: BaseSysParamService;

  @Get('/status', { summary: '会员状态' })
  async status() {
    const [status, iosPayEnabled] = await Promise.all([
      this.memberService.status(this.ctx.user.id),
      this.baseSysParamService.dataByKey('iosPayEnabled'),
    ]);
    return this.ok({ ...status, iosPayEnabled: isTrue(iosPayEnabled) });
  }
}
