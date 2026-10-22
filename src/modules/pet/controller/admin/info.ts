import { CoolController, BaseController } from '@cool-midway/core';
import { InjectEntityModel } from '@midwayjs/typeorm';
import { Repository } from 'typeorm';
import { PetInfoEntity } from '../../entity/info';
import { PetHealthEntity } from '../../entity/health';

/**
 * 宠物管理（Admin端）
 */
@CoolController({
  api: ['add', 'delete', 'update', 'info', 'list', 'page'],
  entity: PetInfoEntity,
  prefix: '/admin/pet/info',
  pageQueryOp: {
    fieldEq: ['a.userId', 'a.species', 'a.status'],
    keyWordLikeFields: ['a.name', 'a.breed'],
  },
})
export class AdminPetInfoController extends BaseController {
  @InjectEntityModel(PetHealthEntity)
  petHealthEntity: Repository<PetHealthEntity>;
}

/**
 * 宠物健康记录（Admin端）
 */
@CoolController({
  api: ['add', 'delete', 'update', 'info', 'list', 'page'],
  entity: PetHealthEntity,
  prefix: '/admin/pet/health',
  pageQueryOp: {
    fieldEq: ['a.userId', 'a.petId', 'a.type'],
    keyWordLikeFields: ['a.itemName'],
  },
})
export class AdminPetHealthController extends BaseController {}
