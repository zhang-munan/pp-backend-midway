import {
  CoolController,
  BaseController,
  CoolCommException,
} from '@cool-midway/core';
import { Body, Inject, Post } from '@midwayjs/core';
import { InjectEntityModel } from '@midwayjs/typeorm';
import { Equal, Repository } from 'typeorm';
import { MemberInfoEntity } from '../../entity/info';
import { MEMBER_LOG_TYPE, MemberService } from '../../service/info';
import { quota } from '../../service/storage';
import { UserInfoEntity } from '../../../user/entity/info';

/**
 * 会员管理
 */
@CoolController({
  api: ['info', 'list', 'page'],
  entity: MemberInfoEntity,
  pageQueryOp: {
    fieldEq: ['a.isLifetime', 'a.userId'],
    keyWordLikeFields: ['b.nickName', 'b.phone'],
    select: [
      'a.*',
      'b.nickName as nickName',
      'b.phone as phone',
      'b.avatarUrl as avatarUrl',
    ],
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
export class AdminMemberInfoController extends BaseController {
  @Inject()
  ctx;

  @Inject()
  memberService: MemberService;

  @InjectEntityModel(UserInfoEntity)
  userInfoEntity: Repository<UserInfoEntity>;

  @Post('/storage', { summary: '查看账号用量和有效扩容订单' })
  async storage(@Body('userId') userId: number) {
    await this.checkUser(userId);
    return this.ok(await quota(this.userInfoEntity.manager, Number(userId)));
  }

  @Post('/grant', { summary: '手动发放会员' })
  async grant(
    @Body('userId') userId: number,
    @Body('days') days: number,
    @Body('lifetime') lifetime: boolean,
    @Body('planType') planType: number,
    @Body('remark') remark: string
  ) {
    await this.checkUser(userId);
    return this.ok(
      await this.memberService.grant(userId, {
        type: MEMBER_LOG_TYPE.ADMIN_GRANT,
        days,
        lifetime: !!lifetime,
        planType: lifetime ? 2 : Number(planType) === 0 ? 0 : 1,
        operatorId: this.ctx.admin.userId,
        remark,
      })
    );
  }

  @Post('/revoke', { summary: '撤销会员' })
  async revoke(@Body('userId') userId: number, @Body('remark') remark: string) {
    await this.checkUser(userId);
    if (!remark?.trim()) throw new CoolCommException('请填写撤销原因');
    return this.ok(
      await this.memberService.revoke(userId, {
        type: MEMBER_LOG_TYPE.ADMIN_REVOKE,
        all: true,
        operatorId: this.ctx.admin.userId,
        remark,
      })
    );
  }

  private async checkUser(userId: number) {
    if (!(await this.userInfoEntity.countBy({ id: Equal(userId) }))) {
      throw new CoolCommException('用户不存在');
    }
  }
}
