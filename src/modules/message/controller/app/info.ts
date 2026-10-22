import { CoolController, BaseController } from '@cool-midway/core';
import { Body, Get, Inject, Post, Query } from '@midwayjs/core';
import { MessageService } from '../../service/info';
import { WxNotifyService } from '../../service/notify';

/**
 * 消息中心、消息设置与订阅授权（App端）
 */
@CoolController({
  api: [],
  prefix: '/app/message/info',
})
export class AppMessageController extends BaseController {
  @Inject()
  ctx;

  @Inject()
  messageService: MessageService;

  @Inject()
  wxNotifyService: WxNotifyService;

  @Get('/messages', { summary: '消息列表' })
  async messages(
    @Query('type') type: number,
    @Query('page') page: number,
    @Query('size') size: number
  ) {
    return this.ok(
      await this.messageService.list(this.ctx.user.id, { type, page, size })
    );
  }

  @Get('/unread', { summary: '未读数' })
  async unread() {
    return this.ok(await this.messageService.unread(this.ctx.user.id));
  }

  @Post('/read', { summary: '标记已读' })
  async read(@Body('ids') ids: number[]) {
    await this.messageService.read(this.ctx.user.id, ids);
    return this.ok();
  }

  @Post('/readAll', { summary: '全部已读' })
  async readAll(@Body('type') type: number) {
    await this.messageService.readAll(this.ctx.user.id, type);
    return this.ok();
  }

  @Get('/setting', { summary: '消息设置' })
  async setting() {
    return this.ok(await this.messageService.setting(this.ctx.user.id));
  }

  @Post('/setting', { summary: '保存消息设置' })
  async saveSetting(@Body() body: any) {
    return this.ok(await this.messageService.saveSetting(this.ctx.user.id, body || {}));
  }

  @Get('/subscribe', { summary: '订阅模板与剩余次数' })
  async subscribe() {
    return this.ok(await this.wxNotifyService.subscribeInfo(this.ctx.user.id));
  }

  @Post('/subscribe/report', { summary: '上报订阅授权结果' })
  async report(@Body('results') results: Record<string, string>) {
    return this.ok(await this.wxNotifyService.report(this.ctx.user.id, results || {}));
  }

  @Post('/snooze', { summary: '延后提醒' })
  async snooze(
    @Body('bizType') bizType: string,
    @Body('bizId') bizId: number,
    @Body('date') date: string,
    @Body('days') days: number
  ) {
    return this.ok(
      await this.messageService.snooze(this.ctx.user.id, bizType, bizId, date, days)
    );
  }
}
