import { CoolController, BaseController } from '@cool-midway/core';
import { MemberLogEntity } from '../../entity/log';
import { UserInfoEntity } from '../../../user/entity/info';

/**
 * 会员变更记录
 */
@CoolController({
  api: ['info', 'list', 'page'],
  entity: MemberLogEntity,
  pageQueryOp: {
    fieldEq: ['a.type', 'a.userId', 'a.orderId'],
    keyWordLikeFields: ['b.nickName', 'b.phone', 'a.remark'],
    select: ['a.*', 'b.nickName as nickName', 'b.phone as phone'],
    join: [
      {
        entity: UserInfoEntity,
        alias: 'b',
        condition: 'a.userId = b.id',
        type: 'leftJoin',
      },
    ],
    addOrderBy: { createTime: 'DESC' },
  },
})
export class AdminMemberLogController extends BaseController {}
