import { CoolController, BaseController } from '@cool-midway/core';
import { Inject, Post } from '@midwayjs/core';
import { MessageSubscribeEntity } from '../../entity/subscribe';
import { WxNotifyService } from '../../service/notify';
import { UserInfoEntity } from '../../../user/entity/info';

/**
 * 订阅消息次数
 */
@CoolController({
  api: ['info', 'list', 'page'],
  entity: MessageSubscribeEntity,
  pageQueryOp: {
    fieldEq: ['a.templateKey', 'a.userId'],
    keyWordLikeFields: ['b.nickName', 'b.phone'],
    select: ['a.*', 'b.nickName as nickName', 'b.phone as phone'],
    join: [
      {
        entity: UserInfoEntity,
        alias: 'b',
        condition: 'a.userId = b.id',
        type: 'leftJoin',
      },
    ],
    addOrderBy: { updateTime: 'DESC' },
  },
})
export class AdminMessageSubscribeController extends BaseController {
  @Inject()
  wxNotifyService: WxNotifyService;

  @Post('/syncFollowers', { summary: '同步服务号关注者' })
  async syncFollowers() {
    return this.ok({ synced: await this.wxNotifyService.syncOfficialFollowers() });
  }
}
