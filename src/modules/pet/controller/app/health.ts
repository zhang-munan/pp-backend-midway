import { CoolController, BaseController } from '@cool-midway/core';
import { Body, Get, Inject, Post, Query } from '@midwayjs/core';
import { PetHealthService } from '../../service/health';
import { PetHealthEntity } from '../../entity/health';

/**
 * 宠物健康记录（App端）
 */
@CoolController({
  api: ['add', 'delete', 'update', 'info', 'list'],
  entity: PetHealthEntity,
  prefix: '/app/pet/health',
})
export class AppPetHealthController extends BaseController {
  @Inject()
  ctx;

  @Inject()
  petHealthService: PetHealthService;

  @Post('/addRecord', { summary: '新增记录（自动算下次日期）' })
  async addRecord(@Body() body: any) {
    return this.ok(
      await this.petHealthService.addRecord(this.ctx.user.id, body)
    );
  }

  @Get('/listByPet', { summary: '按宠物查记录' })
  async listByPet(
    @Query('petId') petId: number,
    @Query('type') type: number
  ) {
    return this.ok(
      await this.petHealthService.listByPet(
        this.ctx.user.id,
        petId,
        type
      )
    );
  }

  @Get('/weightCurve', { summary: '体重曲线' })
  async weightCurve(@Query('petId') petId: number) {
    return this.ok(
      await this.petHealthService.weightCurve(this.ctx.user.id, petId)
    );
  }

  @Get('/reminders', { summary: '健康提醒（疫苗/驱虫到期）' })
  async reminders(@Query('days') days: number) {
    return this.ok(
      await this.petHealthService.reminders(this.ctx.user.id, days || 7)
    );
  }

  @Post('/doneCycle', { summary: '完成循环提醒打卡' })
  async doneCycle(@Body('id') id: number, @Body('occurDate') occurDate: string) {
    return this.ok(
      await this.petHealthService.doneCycle(this.ctx.user.id, id, occurDate)
    );
  }
}
