import { CoolController, BaseController } from '@cool-midway/core';
import { FamilyMemberEntity } from '../../entity/member';
import { UserInfoEntity } from '../../../user/entity/info';

/**
 * 家庭成员（管理端，只读）
 */
@CoolController({
  api: ['info', 'list', 'page'],
  entity: FamilyMemberEntity,
  prefix: '/admin/family/member',
  pageQueryOp: {
    fieldEq: ['a.status', 'a.ownerId', 'a.memberUserId'],
    select: ['a.*', 'b.nickName as ownerName', 'c.nickName as memberName'],
    join: [
      { entity: UserInfoEntity, alias: 'b', condition: 'a.ownerId = b.id', type: 'leftJoin' },
      { entity: UserInfoEntity, alias: 'c', condition: 'a.memberUserId = c.id', type: 'leftJoin' },
    ],
  },
})
export class AdminFamilyMemberController extends BaseController {}
