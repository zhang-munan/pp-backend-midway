import {
  CoolController,
  BaseController,
  CoolCommException,
} from '@cool-midway/core';
import { Body, Inject, Post } from '@midwayjs/core';
import { InjectEntityModel } from '@midwayjs/typeorm';
import { In, Repository } from 'typeorm';
import { MessageInfoEntity } from '../../entity/info';
import { MessageService } from '../../service/info';
import { ReminderService } from '../../service/reminder';
import { UserInfoEntity } from '../../../user/entity/info';
import { toIds } from '../../../../comm/ids';

/**
 * 消息记录
 */
@CoolController({
  api: ['delete', 'info', 'list', 'page'],
  entity: MessageInfoEntity,
  pageQueryOp: {
    fieldEq: ['a.type', 'a.category', 'a.readFlag', 'a.pushStatus', 'a.pushChannel', 'a.userId'],
    keyWordLikeFields: ['a.title', 'b.nickName', 'b.phone'],
    select: ['a.*', 'b.nickName as nickName', 'b.phone as phone'],
    join: [
      {
        entity: UserInfoEntity,
        alias: 'b',
        condition: 'a.userId = b.id',
        type: 'leftJoin',
      },
    ],
    addOrderBy: { id: 'DESC' },
  },
})
export class AdminMessageInfoController extends BaseController {
  @Inject()
  messageService: MessageService;

  @Inject()
  reminderService: ReminderService;

  @InjectEntityModel(UserInfoEntity)
  userInfoEntity: Repository<UserInfoEntity>;

  @Post('/send', { summary: '发送系统消息' })
  async send(
    @Body('userIds') userIds: number[],
    @Body('all') all: boolean,
    @Body('title') title: string,
    @Body('content') content: string
  ) {
    title = String(title || '').trim();
    content = String(content || '').trim();
    if (!title || title.length > 50) throw new CoolCommException('标题需填写 1-50 个字');
    if (content.length > 500) throw new CoolCommException('内容不能超过 500 个字');
    let ids: number[];
    if (all) {
      const users = await this.userInfoEntity.find({ where: { status: 1 }, select: ['id'] });
      ids = users.map(u => u.id);
    } else {
      const wanted = toIds(undefined, userIds);
      if (!wanted.length) throw new CoolCommException('请选择用户');
      const users = await this.userInfoEntity.find({ where: { id: In(wanted) }, select: ['id'] });
      ids = users.map(u => u.id);
    }
    return this.ok({ count: await this.messageService.broadcast(ids, title, content) });
  }

  @Post('/runReminder', { summary: '立即执行一次提醒任务' })
  async runReminder() {
    const daily = await this.reminderService.runDaily();
    const medication = await this.reminderService.runMedication();
    return this.ok({ daily, medication });
  }
}
