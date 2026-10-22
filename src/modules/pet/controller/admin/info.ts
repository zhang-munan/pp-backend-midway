import { CoolController, BaseController } from '@cool-midway/core';
import { PetInfoEntity } from '../../entity/info';
import { PetHealthEntity } from '../../entity/health';
import { UserInfoEntity } from '../../../user/entity/info';

/**
 * 宠物管理（Admin端）
 */
@CoolController({
  api: ['add', 'delete', 'update', 'info', 'list', 'page'],
  entity: PetInfoEntity,
  prefix: '/admin/pet/info',
  pageQueryOp: {
    fieldEq: ['a.userId', 'a.species', 'a.status', 'a.shared'],
    keyWordLikeFields: ['a.name', 'a.breed', 'b.nickName', 'b.phone'],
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
export class AdminPetInfoController extends BaseController {}

/**
 * 宠物健康记录（Admin端）
 */
@CoolController({
  api: ['add', 'delete', 'update', 'info', 'list', 'page'],
  entity: PetHealthEntity,
  prefix: '/admin/pet/health',
  listQueryOp: {
    fieldEq: ['a.petId', 'a.type'],
    addOrderBy: { occurDate: 'DESC', id: 'DESC' },
  },
  pageQueryOp: {
    fieldEq: ['a.userId', 'a.petId', 'a.type'],
    keyWordLikeFields: ['a.itemName', 'c.name', 'b.nickName'],
    select: ['a.*', 'b.nickName as nickName', 'c.name as petName'],
    join: [
      {
        entity: UserInfoEntity,
        alias: 'b',
        condition: 'a.userId = b.id',
        type: 'leftJoin',
      },
      {
        entity: PetInfoEntity,
        alias: 'c',
        condition: 'a.petId = c.id',
        type: 'leftJoin',
      },
    ],
    addOrderBy: { occurDate: 'DESC' },
  },
})
export class AdminPetHealthController extends BaseController {}
