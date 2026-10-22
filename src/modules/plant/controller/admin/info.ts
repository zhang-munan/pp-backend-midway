import {
  CoolController,
  BaseController,
  CoolTag,
  TagTypes,
} from '@cool-midway/core';
import { InjectEntityModel } from '@midwayjs/typeorm';
import { Get, Inject, Query } from '@midwayjs/core';
import { Repository } from 'typeorm';
import { PlantInfoEntity } from '../../entity/info';
import { PlantCareEntity } from '../../entity/care';
import { PlantSpeciesEntity } from '../../entity/species';

/**
 * 植物管理（Admin端）
 */
@CoolController({
  api: ['add', 'delete', 'update', 'info', 'list', 'page'],
  entity: PlantInfoEntity,
  prefix: '/admin/plant/info',
  pageQueryOp: {
    fieldEq: ['a.userId', 'a.status', 'a.location'],
    keyWordLikeFields: ['a.name', 'a.speciesName'],
  },
})
export class AdminPlantInfoController extends BaseController {}

/**
 * 品种库（App+Admin 共用查询）
 */
@CoolController({
  api: ['add', 'delete', 'update', 'info', 'list', 'page'],
  entity: PlantSpeciesEntity,
  prefix: '/admin/plant/species',
  pageQueryOp: {
    keyWordLikeFields: ['a.name', 'a.alias'],
    fieldEq: ['a.difficulty', 'a.light'],
  },
})
export class AdminPlantSpeciesController extends BaseController {}

/**
 * 品种库 App 端查询
 */
@CoolController({
  api: ['list'],
  entity: PlantSpeciesEntity,
  prefix: '/app/plant/species',
})
export class AppPlantSpeciesController extends BaseController {
  @InjectEntityModel(PlantSpeciesEntity)
  plantSpeciesEntity: Repository<PlantSpeciesEntity>;

  @Inject()
  ctx;

  @CoolTag(TagTypes.IGNORE_TOKEN)
  @Get('/search', { summary: '品种搜索' })
  async search(@Query('keyword') keyword: string) {
    if (keyword) {
      // 关键词搜索品种
      return this.ok(
        await this.plantSpeciesEntity
          .createQueryBuilder('s')
          .where('s.name LIKE :kw OR s.alias LIKE :kw', {
            kw: `%${keyword}%`,
          })
          .take(20)
          .getMany()
      );
    }
    return this.ok(await this.plantSpeciesEntity.find({ take: 50 }));
  }
}

/**
 * 养护记录（Admin端）
 */
@CoolController({
  api: ['delete', 'update', 'info', 'list', 'page'],
  entity: PlantCareEntity,
  prefix: '/admin/plant/care',
  pageQueryOp: {
    fieldEq: ['a.userId', 'a.plantId', 'a.type'],
  },
})
export class AdminPlantCareController extends BaseController {}
