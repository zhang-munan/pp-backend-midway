import { CoolController, BaseController } from '@cool-midway/core';
import { Get, Inject, Query } from '@midwayjs/core';
import { CareDashboardService } from '../../service/dashboard';

/**
 * 数据看板（管理端）
 */
@CoolController({
  api: [],
  prefix: '/admin/care/dashboard',
})
export class AdminCareDashboardController extends BaseController {
  @Inject()
  careDashboardService: CareDashboardService;

  @Get('/overview', { summary: '看板总览' })
  async overview(@Query('days') days: number) {
    return this.ok(await this.careDashboardService.overview(days));
  }
}
