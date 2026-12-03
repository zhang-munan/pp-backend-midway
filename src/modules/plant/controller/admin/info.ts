import {
  CoolController,
  BaseController,
  CoolTag,
  CoolUrlTag,
  TagTypes,
} from '@cool-midway/core';
import { InjectEntityModel } from '@midwayjs/typeorm';
import { Body, Get, Inject, Post, Query } from '@midwayjs/core';
import { Repository } from 'typeorm';
import { PlantInfoEntity } from '../../entity/info';
import { PlantCareEntity } from '../../entity/care';
import { PlantSpeciesEntity } from '../../entity/species';
import { PlantGuideEntity } from '../../entity/guide';
import { PlantDiseaseEntity } from '../../entity/disease';
import { PlantGuideService } from '../../service/guide';
import { toIds } from '../../../../comm/ids';
import { UserInfoEntity } from '../../../user/entity/info';

/**
 * 植物管理（Admin端）
 */
@CoolController({
  api: ['add', 'delete', 'update', 'info', 'list', 'page'],
  entity: PlantInfoEntity,
  prefix: '/admin/plant/info',
  pageQueryOp: {
    fieldEq: ['a.userId', 'a.status', 'a.location', 'a.shared'],
    keyWordLikeFields: ['a.name', 'a.speciesName', 'b.nickName', 'b.phone'],
    select: ['a.*', 'b.nickName as nickName', 'b.phone as phone'],
    join: [
      {
        entity: UserInfoEntity,
        alias: 'b',
        condition: 'a.userId = b.id',
        type: 'leftJoin',
      },
    ],
  },
})
export class AdminPlantInfoController extends BaseController {}

/**
 * 品种库（Admin端）：人工维护 + AI 批量生成后审核发布
 */
@CoolController({
  api: ['add', 'delete', 'update', 'info', 'list', 'page'],
  entity: PlantSpeciesEntity,
  prefix: '/admin/plant/species',
  pageQueryOp: {
    keyWordLikeFields: ['a.name', 'a.alias'],
    fieldEq: ['a.difficulty', 'a.light', 'a.status', 'a.source'],
  },
})
export class AdminPlantSpeciesController extends BaseController {
  @Inject()
  plantGuideService: PlantGuideService;

  @Post('/aiGenerate', { summary: 'AI 批量生成品种参数（待审核）' })
  async aiGenerate(@Body('names') names: string[] | string) {
    const list = Array.isArray(names) ? names : String(names || '').split(/[,，、\s]+/);
    return this.ok(await this.plantGuideService.aiGenerateSpecies(list));
  }

  @Post('/review', { summary: '审核品种（0待审核 1发布 2驳回）' })
  async review(@Body('ids') ids: number[], @Body('id') id: number, @Body('status') status: number) {
    return this.ok(await this.plantGuideService.review('species', toIds(id, ids), status));
  }
}

/**
 * 养护攻略（Admin端）
 */
@CoolController({
  api: ['add', 'delete', 'update', 'info', 'list', 'page'],
  entity: PlantGuideEntity,
  prefix: '/admin/plant/guide',
  pageQueryOp: {
    keyWordLikeFields: ['a.title', 'a.speciesName'],
    fieldEq: ['a.speciesId', 'a.section', 'a.status', 'a.source'],
  },
})
export class AdminPlantGuideController extends BaseController {
  @Inject()
  plantGuideService: PlantGuideService;

  @Post('/aiDraft', { summary: 'AI 生成品种攻略草稿' })
  async aiDraft(@Body('speciesId') speciesId: number) {
    return this.ok(await this.plantGuideService.aiDraftGuide(speciesId));
  }

  @Post('/review', { summary: '审核攻略（0草稿 1待审核 2发布）' })
  async review(@Body('ids') ids: number[], @Body('id') id: number, @Body('status') status: number) {
    return this.ok(await this.plantGuideService.review('guide', toIds(id, ids), status));
  }
}

/**
 * 病害急救（Admin端）
 */
@CoolController({
  api: ['add', 'delete', 'update', 'info', 'list', 'page'],
  entity: PlantDiseaseEntity,
  prefix: '/admin/plant/disease',
  pageQueryOp: {
    keyWordLikeFields: ['a.name', 'a.symptom'],
    fieldEq: ['a.status', 'a.source'],
  },
})
export class AdminPlantDiseaseController extends BaseController {
  @Inject()
  plantGuideService: PlantGuideService;

  @Post('/aiDraft', { summary: 'AI 生成病害急救草稿' })
  async aiDraft(@Body('name') name: string) {
    return this.ok(await this.plantGuideService.aiDraftDisease(name));
  }

  @Post('/review', { summary: '审核病害急救（0草稿 1待审核 2发布）' })
  async review(@Body('ids') ids: number[], @Body('id') id: number, @Body('status') status: number) {
    return this.ok(await this.plantGuideService.review('disease', toIds(id, ids), status));
  }
}

/**
 * 品种库 App 端查询（只返回已发布）
 */
@CoolUrlTag()
@CoolController({
  api: [],
  prefix: '/app/plant/species',
})
export class AppPlantSpeciesController extends BaseController {
  @InjectEntityModel(PlantSpeciesEntity)
  plantSpeciesEntity: Repository<PlantSpeciesEntity>;

  @Inject()
  ctx;

  @CoolTag(TagTypes.IGNORE_TOKEN)
  @Get('/search', { summary: '品种搜索' })
  async search(@Query('keyword') keyword: string, @Query('page') page?: string) {
    const qb = this.plantSpeciesEntity
      .createQueryBuilder('s')
      .where('s.status = 1');
    if (keyword) {
      qb.andWhere('(s.name LIKE :kw OR s.alias LIKE :kw)', { kw: `%${keyword}%` });
    }
    if (page === undefined) {
      if (!keyword) qb.orderBy('s.difficulty', 'ASC').addOrderBy('s.id', 'ASC');
      return this.ok(await qb.take(keyword ? 20 : 50).getMany());
    }

    const pageSize = 24;
    const pageNumber = Math.max(1, Math.min(10000, Math.trunc(Number(page)) || 1));
    const [list, total] = await qb
      .orderBy('s.difficulty', 'ASC')
      .addOrderBy('s.id', 'ASC')
      .skip((pageNumber - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return this.ok({ list, total });
  }
}

/**
 * 攻略与急救 App 端查询（只返回已发布）
 */
@CoolUrlTag()
@CoolController({
  api: [],
  prefix: '/app/plant/guide',
})
export class AppPlantGuideController extends BaseController {
  @Inject()
  plantGuideService: PlantGuideService;

  @CoolTag(TagTypes.IGNORE_TOKEN)
  @Get('/species', { summary: '品种养护攻略（分区）' })
  async species(@Query('id') id: number, @Query('name') name: string) {
    return this.ok(await this.plantGuideService.speciesGuide(id, name));
  }

  @CoolTag(TagTypes.IGNORE_TOKEN)
  @Get('/diseases', { summary: '病害急救列表' })
  async diseases() {
    return this.ok(await this.plantGuideService.diseases());
  }
}

/**
 * 养护记录（Admin端）
 */
@CoolController({
  api: ['delete', 'update', 'info', 'list', 'page'],
  entity: PlantCareEntity,
  prefix: '/admin/plant/care',
  listQueryOp: {
    fieldEq: ['a.plantId', 'a.type'],
    addOrderBy: { occurDate: 'DESC', id: 'DESC' },
  },
  pageQueryOp: {
    fieldEq: ['a.userId', 'a.plantId', 'a.type'],
    keyWordLikeFields: ['c.name', 'b.nickName', 'a.milestone'],
    select: ['a.*', 'b.nickName as nickName', 'c.name as plantName'],
    join: [
      {
        entity: UserInfoEntity,
        alias: 'b',
        condition: 'a.userId = b.id',
        type: 'leftJoin',
      },
      {
        entity: PlantInfoEntity,
        alias: 'c',
        condition: 'a.plantId = c.id',
        type: 'leftJoin',
      },
    ],
    addOrderBy: { occurDate: 'DESC' },
  },
})
export class AdminPlantCareController extends BaseController {}
