import { CoolController, BaseController } from '@cool-midway/core';
import { Body, Get, Inject, Post, Query } from '@midwayjs/core';
import { PetHealthService } from '../../service/health';
import { PetInfoEntity } from '../../entity/info';

/**
 * 宠物档案（App端）
 */
@CoolController({
  api: ['delete', 'info', 'list'],
  entity: PetInfoEntity,
  prefix: '/app/pet/info',
  // 仅操作自己的数据
  pageQueryOp: null,
})
export class AppPetInfoController extends BaseController {
  @Inject()
  ctx;

  @Inject()
  petHealthService: PetHealthService;

  @Post('/add', { summary: '新增自己的宠物档案' })
  async addProfile(@Body() body: any) {
    const data = this.profileFields(body);
    const pet = await this.ctx.manager.getRepository(PetInfoEntity).save({
      ...data, userId: this.ctx.user.id,
    });
    return this.ok(pet);
  }

  @Post('/update', { summary: '更新自己的宠物档案' })
  async updateProfile(@Body() body: any) {
    const repository = this.ctx.manager.getRepository(PetInfoEntity);
    const pet = await repository.findOneBy({ id: Number(body.id), userId: this.ctx.user.id });
    if (!pet) return this.fail('宠物不存在');
    return this.ok(await repository.save({ ...pet, ...this.profileFields(body) }));
  }

  private profileFields(body: any) {
    const species = Number(body.species);
    if (!body.name?.trim() || body.name.trim().length > 50) throw new Error('请填写有效的宠物昵称');
    if (!Number.isInteger(species) || species < 0 || species > 7) throw new Error('物种无效');
    return {
      name: body.name.trim(), species, breed: body.breed || null,
      avatar: body.avatar || null, birthday: body.birthday || null,
      arriveDate: body.arriveDate || null, gender: Number(body.gender) || 0,
      neutered: Number(body.neutered) === 1 ? 1 : 0,
    };
  }

  /**
   * 我的宠物列表
   */
  @Get('/mine', { summary: '我的宠物列表' })
  async mine() {
    const list = await this.ctx.manager.getRepository(PetInfoEntity).find({
      where: { userId: this.ctx.user.id },
      order: { id: 'ASC' },
    });
    return this.ok(list);
  }

  /**
   * 宠物年龄信息（人性化显示）
   */
  @Get('/age', { summary: '宠物年龄换算' })
  async age(@Query('petId') petId: number) {
    const pet = await this.petHealthService.checkOwner(
      petId,
      this.ctx.user.id
    );
    if (!pet) return this.fail('宠物不存在');
    const birth = pet.birthday || pet.arriveDate;
    if (!birth) return this.ok(null);
    const m = require('moment');
    const months = m().diff(m(birth), 'months');
    const years = Math.floor(months / 12);
    const restMonths = months % 12;
    // 猫狗人类年龄粗略换算（第一年=15人类岁，之后每年约4岁）
    const humanAge =
      months <= 12
        ? Math.round(months * 1.25)
        : Math.round(15 + (years - 1) * 4 + (restMonths / 12) * 4);
    return this.ok({
      text: years > 0 ? `${years}岁${restMonths}个月` : `${months}个月`,
      humanAge,
    });
  }
}
