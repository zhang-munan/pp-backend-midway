import { CoolController, BaseController } from '@cool-midway/core';
import { Body, Get, Inject, Post, Query } from '@midwayjs/core';
import { FamilyService } from '../../service/family';

/**
 * 家庭共享（App端）
 */
@CoolController({
  api: [],
  prefix: '/app/family/info',
})
export class AppFamilyInfoController extends BaseController {
  @Inject()
  ctx;

  @Inject()
  familyService: FamilyService;

  @Get('/overview', { summary: '家庭共享首页' })
  async overview() {
    return this.ok(await this.familyService.overview(this.ctx.user.id));
  }

  @Post('/share', { summary: '设置共享范围' })
  async share(@Body() body: any) {
    return this.ok(await this.familyService.share(this.ctx.user.id, body));
  }

  @Post('/invite', { summary: '生成邀请' })
  async invite(@Body() body: any) {
    return this.ok(await this.familyService.invite(this.ctx.user.id, body));
  }

  @Get('/invitation', { summary: '查看邀请' })
  async invitation(@Query('code') code: string) {
    return this.ok(await this.familyService.invitation(this.ctx.user.id, code));
  }

  @Post('/accept', { summary: '接受邀请' })
  async accept(@Body('code') code: string) {
    return this.ok(await this.familyService.accept(this.ctx.user.id, code));
  }

  @Post('/removeMember', { summary: '移除成员或撤销邀请' })
  async removeMember(@Body('id') id: number) {
    return this.ok(await this.familyService.removeMember(this.ctx.user.id, id));
  }

  @Post('/leave', { summary: '退出家庭' })
  async leave(@Body('ownerId') ownerId: number) {
    return this.ok(await this.familyService.leave(this.ctx.user.id, ownerId));
  }

  @Get('/view', { summary: '成员视角的家庭内容' })
  async view(@Query('ownerId') ownerId: number) {
    return this.ok(await this.familyService.view(this.ctx.user.id, ownerId));
  }
}
