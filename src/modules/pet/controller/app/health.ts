import { CoolController, BaseController } from '@cool-midway/core';
import { Body, Get, Inject, Post, Query } from '@midwayjs/core';
import { PetHealthService } from '../../service/health';
import { toIds } from '../../../../comm/ids';

/**
 * 宠物健康记录（App端），所有接口按归属校验
 */
@CoolController({
  api: [],
  prefix: '/app/pet/health',
})
export class AppPetHealthController extends BaseController {
  @Inject()
  ctx;

  @Inject()
  petHealthService: PetHealthService;

  @Get('/presets', { summary: '疫苗/驱虫/打卡/用药预设' })
  async presets(@Query('species') species: number) {
    return this.ok(this.petHealthService.presets(species));
  }

  @Post('/addRecord', { summary: '新增记录（自动算下次日期）' })
  async addRecord(@Body() body: any) {
    return this.ok(
      await this.petHealthService.addRecord(this.ctx.user.id, body)
    );
  }

  @Post('/updateRecord', { summary: '修改记录' })
  async updateRecord(@Body() body: any) {
    return this.ok(
      await this.petHealthService.updateRecord(this.ctx.user.id, body)
    );
  }

  @Post('/removeRecord', { summary: '删除记录' })
  async removeRecord(@Body('id') id: number, @Body('ids') ids: number[]) {
    return this.ok(
      await this.petHealthService.removeRecord(this.ctx.user.id, toIds(id, ids))
    );
  }

  @Get('/detail', { summary: '记录详情' })
  async detail(@Query('id') id: number) {
    return this.ok(await this.petHealthService.detail(this.ctx.user.id, id));
  }

  @Get('/listByPet', { summary: '按宠物查记录' })
  async listByPet(
    @Query('petId') petId: number,
    // 保留空参数，避免框架按 Number 把 type= 转成疫苗类型 0。
    @Query('type') type: string
  ) {
    return this.ok(
      await this.petHealthService.listByPet(this.ctx.user.id, petId, type)
    );
  }

  @Get('/weightCurve', { summary: '体重曲线' })
  async weightCurve(@Query('petId') petId: number) {
    return this.ok(
      await this.petHealthService.weightCurve(this.ctx.user.id, petId)
    );
  }

  @Get('/weightRange', { summary: '体重参考区间与偏离提示' })
  async weightRange(@Query('petId') petId: number) {
    return this.ok(
      await this.petHealthService.weightRange(this.ctx.user.id, petId)
    );
  }

  @Get('/weightAnalysis', { summary: '体重趋势与健康报告（Plus）' })
  async weightAnalysis(@Query('petId') petId: number) {
    return this.ok(
      await this.petHealthService.weightAnalysis(this.ctx.user.id, petId)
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

  @Post('/checkin', { summary: '日常一键打卡' })
  async checkin(@Body() body: any) {
    return this.ok(await this.petHealthService.checkin(this.ctx.user.id, body));
  }

  @Get('/todayCheckin', { summary: '今日已打卡事项' })
  async todayCheckin(@Query('petId') petId: number) {
    return this.ok(
      await this.petHealthService.todayCheckin(this.ctx.user.id, petId)
    );
  }

  @Get('/medications', { summary: '某天用药计划与历史疗程' })
  async medications(@Query('petId') petId: number, @Query('date') date: string) {
    return this.ok(
      await this.petHealthService.medications(this.ctx.user.id, petId, date)
    );
  }

  @Post('/dose', { summary: '标记一顿已服用/取消' })
  async dose(@Body() body: any) {
    return this.ok(await this.petHealthService.takeDose(this.ctx.user.id, body));
  }

  @Get('/vaccineBook', { summary: '疫苗本导出数据（Plus）' })
  async vaccineBook(@Query('petId') petId: number) {
    return this.ok(
      await this.petHealthService.vaccineBook(this.ctx.user.id, petId)
    );
  }
}
