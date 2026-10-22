import { CoolController, BaseController } from '@cool-midway/core';
import { Body, Get, Inject, Post, Query } from '@midwayjs/core';
import { PlantCareService } from '../../service/care';

/**
 * 植物养护（App端）
 */
@CoolController({
  api: [],
  prefix: '/app/plant/care',
})
export class AppPlantCareController extends BaseController {
  @Inject()
  ctx;

  @Inject()
  plantCareService: PlantCareService;

  @Post('/water', { summary: '浇水打卡' })
  async water(@Body('plantId') plantId: number, @Body('date') date: string) {
    return this.ok(
      await this.plantCareService.water(this.ctx.user.id, plantId, date)
    );
  }

  @Post('/undoWater', { summary: '撤销今日浇水' })
  async undoWater(@Body('plantId') plantId: number) {
    return this.ok(
      await this.plantCareService.undoWater(this.ctx.user.id, plantId)
    );
  }

  @Get('/waterReminders', { summary: '待浇水列表' })
  async waterReminders() {
    return this.ok(
      await this.plantCareService.waterReminders(this.ctx.user.id)
    );
  }

  @Get('/timeline', { summary: '养护时间线' })
  async timeline(@Query('plantId') plantId: number) {
    return this.ok(
      await this.plantCareService.timeline(this.ctx.user.id, plantId)
    );
  }
}
