import { CoolController, BaseController } from '@cool-midway/core';
import { Body, Get, Inject, Post, Query } from '@midwayjs/core';
import { PetInfoService } from '../../service/info';
import { toIds } from '../../../../comm/ids';

/**
 * 宠物档案（App端），所有接口只操作当前用户自己的数据
 */
@CoolController({
  api: [],
  prefix: '/app/pet/info',
})
export class AppPetInfoController extends BaseController {
  @Inject()
  ctx;

  @Inject()
  petInfoService: PetInfoService;

  @Post('/add', { summary: '新增自己的宠物档案' })
  async addProfile(@Body() body: any) {
    return this.ok(await this.petInfoService.add(this.ctx.user.id, body));
  }

  @Post('/update', { summary: '更新自己的宠物档案' })
  async updateProfile(@Body() body: any) {
    return this.ok(await this.petInfoService.update(this.ctx.user.id, body));
  }

  @Post('/status', { summary: '修改状态（在养/已离世/已送养）' })
  async status(@Body('id') id: number, @Body('status') status: number) {
    return this.ok(
      await this.petInfoService.setStatus(this.ctx.user.id, id, status)
    );
  }

  @Post('/remove', { summary: '删除宠物（含健康记录）' })
  async remove(@Body('id') id: number, @Body('ids') ids: number[]) {
    return this.ok(
      await this.petInfoService.remove(this.ctx.user.id, toIds(id, ids))
    );
  }

  @Get('/detail', { summary: '宠物详情' })
  async detail(@Query('id') id: number) {
    return this.ok(await this.petInfoService.detail(this.ctx.user.id, id));
  }

  @Get('/mine', { summary: '我的宠物列表' })
  async mine() {
    return this.ok(await this.petInfoService.mine(this.ctx.user.id));
  }

  @Get('/age', { summary: '宠物年龄换算' })
  async age(@Query('petId') petId: number) {
    return this.ok(await this.petInfoService.age(this.ctx.user.id, petId));
  }
}