import { CoolController, BaseController } from '@cool-midway/core';
import { Body, Get, Inject, Post, Query } from '@midwayjs/core';
import { PlantCareService } from '../../service/care';
import { PlantInfoService } from '../../service/info';
import { toIds } from '../../../../comm/ids';

/**
 * 植物档案（App端），所有接口只操作当前用户自己的数据
 */
@CoolController({
  api: [],
  prefix: '/app/plant/info',
})
export class AppPlantInfoController extends BaseController {
  @Inject()
  ctx;

  @Inject()
  plantCareService: PlantCareService;

  @Inject()
  plantInfoService: PlantInfoService;

  @Post('/addPlant', { summary: '添加植物（自动初始化浇水计划）' })
  async addPlant(@Body() body: any) {
    return this.ok(
      await this.plantCareService.addPlant(this.ctx.user.id, body)
    );
  }

  @Post('/update', { summary: '更新自己的植物档案与养护周期' })
  async updateProfile(@Body() body: any) {
    return this.ok(await this.plantInfoService.update(this.ctx.user.id, body));
  }

  @Post('/status', { summary: '修改状态（正常/已枯萎/已送人）' })
  async status(@Body('id') id: number, @Body('status') status: number) {
    return this.ok(
      await this.plantInfoService.setStatus(this.ctx.user.id, id, status)
    );
  }

  @Post('/remove', { summary: '删除植物（含养护记录）' })
  async remove(@Body('id') id: number, @Body('ids') ids: number[]) {
    return this.ok(
      await this.plantInfoService.remove(this.ctx.user.id, toIds(id, ids))
    );
  }

  @Get('/detail', { summary: '植物详情' })
  async detail(@Query('id') id: number) {
    return this.ok(await this.plantInfoService.detail(this.ctx.user.id, id));
  }

  @Get('/mine', { summary: '我的植物列表' })
  async mine() {
    return this.ok(await this.plantInfoService.mine(this.ctx.user.id));
  }
}
