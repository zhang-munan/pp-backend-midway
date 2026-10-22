import { CoolController, BaseController } from '@cool-midway/core';
import { Body, Get, Inject, Post, Query } from '@midwayjs/core';
import { CareService } from '../../service/care';
import { CareDataService } from '../../service/data';
import { CareExportService } from '../../service/export';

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

  @Inject()
  careDataService: CareDataService;

  @Inject()
  careExportService: CareExportService;

  @Get('/today', { summary: '今日待办聚合' })
  async today() {
    return this.ok(await this.careService.today(this.ctx.user.id));
  }

  @Get('/stats', { summary: '我的页统计' })
  async stats() {
    return this.ok(await this.careService.stats(this.ctx.user.id));
  }

  @Get('/annualReport', { summary: '年度报告（Plus 完整版）' })
  async annualReport(@Query('year') year: number) {
    return this.ok(await this.careService.annualReport(this.ctx.user.id, year));
  }

  @Get('/badges', { summary: '徽章进度' })
  async badges() {
    return this.ok(await this.careService.badges(this.ctx.user.id));
  }

  @Post('/export', { summary: '导出 xlsx' })
  async exportData(@Body() body: any) {
    return this.ok(await this.careExportService.exportXlsx(this.ctx.user.id, body));
  }

  @Post('/purge', { summary: '删除我的全部档案与记录（保留账号）' })
  async purge() {
    return this.ok(await this.careDataService.purge(this.ctx.user.id));
  }

  @Get('/timeline', { summary: '宠物统一时间线（健康记录+照片）' })
  async timeline(
    @Query('petId') petId: number,
    @Query('kind') kind: string,
    @Query('page') page: number,
    @Query('size') size: number
  ) {
    return this.ok(
      await this.careService.petHealthService.timeline(this.ctx.user.id, {
        petId,
        kind,
        page,
        size,
      })
    );
  }

  @Get('/memories', { summary: '一年前的今天' })
  async memories(@Query('petId') petId: number) {
    return this.ok(
      await this.careService.petHealthService.memories(this.ctx.user.id, petId)
    );
  }
}
