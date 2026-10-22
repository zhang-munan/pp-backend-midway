import { CoolController, BaseController } from '@cool-midway/core';
import { Body, Get, Inject, Post } from '@midwayjs/core';
import { CareService } from '../../service/care';

/**
 * 陪伴中心（App端）
 */
@CoolController({
  api: [],
  prefix: '/app/care',
})
export class AppCareController extends BaseController {
  @Inject()
  ctx;

  @Inject()
  careService: CareService;

  @Get('/today', { summary: '今日待办聚合' })
  async today() {
    return this.ok(await this.careService.today(this.ctx.user.id));
  }

  @Post('/ask', { summary: 'AI养护问答' })
  async ask(
    @Body('question') question: string,
    @Body('imageBase64') imageBase64: string
  ) {
    if (!question && !imageBase64) {
      return this.fail('请输入问题');
    }
    return this.ok(
      await this.careService.ask(this.ctx.user.id, question, imageBase64)
    );
  }

  @Get('/aiQuota', { summary: 'AI剩余次数' })
  async aiQuota() {
    const used = await this.careService.getUsedCount(this.ctx.user.id);
    return this.ok({
      used,
      limit: this.careService.freeDailyLimit,
      remaining: Math.max(0, this.careService.freeDailyLimit - used),
    });
  }
}
