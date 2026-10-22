import { CoolController, BaseController } from '@cool-midway/core';
import { Body, Get, Inject, Post, Query } from '@midwayjs/core';
import { PlantCareService } from '../../service/care';
import { PlantInfoEntity } from '../../entity/info';

/**
 * 植物档案（App端）
 */
@CoolController({
  api: ['delete', 'info', 'list'],
  entity: PlantInfoEntity,
  prefix: '/app/plant/info',
})
export class AppPlantInfoController extends BaseController {
  @Inject()
  ctx;

  @Inject()
  plantCareService: PlantCareService;

  @Post('/addPlant', { summary: '添加植物（自动初始化浇水计划）' })
  async addPlant(@Body() body: any) {
    return this.ok(
      await this.plantCareService.addPlant(this.ctx.user.id, body)
    );
  }

  @Post('/update', { summary: '更新自己的植物档案与浇水周期' })
  async updateProfile(@Body() body: any) {
    const repository = this.ctx.manager.getRepository(PlantInfoEntity);
    const plant = await repository.findOneBy({ id: Number(body.id), userId: this.ctx.user.id });
    if (!plant) return this.fail('植物不存在');
    const cycle = Number(body.waterCycleDays);
    if (!body.name?.trim() || body.name.trim().length > 50) return this.fail('请填写有效的植物昵称');
    if (!Number.isInteger(cycle) || cycle < 1 || cycle > 365) return this.fail('浇水周期应为 1–365 天');
    const moment = require('moment');
    // Watering history is only changed by the watering/undo endpoints.
    return this.ok(await repository.save({
      ...plant,
      name: body.name.trim(), speciesName: body.speciesName || null,
      avatar: body.avatar || null, location: Number(body.location) || 0,
      arriveDate: body.arriveDate || null, waterCycleDays: cycle,
      nextWaterDate: plant.lastWaterDate
        ? moment(plant.lastWaterDate).add(cycle, 'days').format('YYYY-MM-DD')
        : plant.nextWaterDate || moment().format('YYYY-MM-DD'),
    }));
  }

  @Get('/mine', { summary: '我的植物列表' })
  async mine() {
    const list = await this.ctx.manager
      .getRepository(PlantInfoEntity)
      .find({
        where: { userId: this.ctx.user.id },
        order: { nextWaterDate: 'ASC' },
      });
    return this.ok(list);
  }
}
