import { CoolController, BaseController } from '@cool-midway/core';
import { Body, Get, Inject, Post, Query } from '@midwayjs/core';
import { AiChatService } from '../../service/chat';
import { AiQuotaService } from '../../service/quota';
import { toIds } from '../../../../comm/ids';

/**
 * 智慧助手（App端）
 */
@CoolController({
  api: [],
  prefix: '/app/ai/assistant',
})
export class AppAiAssistantController extends BaseController {
  @Inject()
  ctx;

  @Inject()
  aiChatService: AiChatService;

  @Inject()
  aiQuotaService: AiQuotaService;

  @Post('/ask', { summary: '提问（新会话或追问）' })
  async ask(@Body() body: any) {
    return this.ok(await this.aiChatService.ask(this.ctx.user.id, body || {}));
  }

  @Get('/quota', { summary: '今日额度' })
  async quota() {
    return this.ok(await this.aiQuotaService.quota(this.ctx.user.id));
  }

  @Get('/conversations', { summary: '咨询记录' })
  async conversations(
    @Query('kind') kind: number,
    @Query('keyword') keyword: string,
    @Query('page') page: number,
    @Query('size') size: number
  ) {
    return this.ok(
      await this.aiChatService.conversations(this.ctx.user.id, { kind, keyword, page, size })
    );
  }

  @Get('/detail', { summary: '咨询详情' })
  async detail(@Query('id') id: number) {
    return this.ok(await this.aiChatService.detail(this.ctx.user.id, id));
  }

  @Post('/remove', { summary: '删除咨询记录' })
  async remove(@Body('id') id: number, @Body('ids') ids: number[]) {
    return this.ok(await this.aiChatService.remove(this.ctx.user.id, toIds(id, ids)));
  }
}
