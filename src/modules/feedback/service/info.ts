import { BaseService, CoolCommException } from '@cool-midway/core';
import { Config, Inject, Provide } from '@midwayjs/core';
import { InjectEntityModel } from '@midwayjs/typeorm';
import { Equal, MoreThanOrEqual, Repository } from 'typeorm';
import { FeedbackInfoEntity } from '../entity/info';
import { MessageService } from '../../message/service/info';
import { nowTime, today } from '../../../comm/date';

export const FEEDBACK_STATUS = { PENDING: 0, REPLIED: 1, CLOSED: 2 };

/**
 * 意见反馈
 */
@Provide()
export class FeedbackInfoService extends BaseService {
  @InjectEntityModel(FeedbackInfoEntity)
  feedbackInfoEntity: Repository<FeedbackInfoEntity>;

  @Inject()
  messageService: MessageService;

  @Config('module.feedback.dailyLimit')
  dailyLimit: number;

  /**
   * 用户提交反馈
   */
  async submit(userId: number, body: any) {
    const content = String(body?.content || '').trim();
    if (!content) throw new CoolCommException('反馈内容不能为空');
    if (content.length > 500) throw new CoolCommException('反馈内容不能超过500字');
    const type = Number(body?.type ?? 0);
    if (![0, 1, 2, 3].includes(type)) throw new CoolCommException('反馈类型无效');
    const images = (Array.isArray(body?.images) ? body.images : [])
      .filter((i: any) => typeof i === 'string' && i.trim())
      .map((i: string) => i.trim().slice(0, 500));
    if (images.length > 3) throw new CoolCommException('最多上传 3 张图片');
    const count = await this.feedbackInfoEntity.countBy({
      userId: Equal(userId),
      createTime: MoreThanOrEqual(`${today()} 00:00:00`) as any,
    });
    if (count >= (Number(this.dailyLimit) || 10)) {
      throw new CoolCommException('今天提交的反馈有点多了，明天再来吧');
    }
    const entity = this.feedbackInfoEntity.create({
      userId,
      type,
      content,
      images,
      contact: String(body?.contact || '').trim().slice(0, 100) || null,
      status: FEEDBACK_STATUS.PENDING,
    });
    await this.feedbackInfoEntity.save(entity);
    return entity;
  }

  /**
   * 获取用户自己的反馈列表
   */
  async myList(userId: number) {
    return this.feedbackInfoEntity.find({
      where: { userId: Equal(userId) },
      order: { createTime: 'DESC' },
      take: 50,
    });
  }

  /**
   * 管理员回复反馈，并给用户发一条系统消息
   */
  async replyFeedback(id: number, reply: string) {
    const text = String(reply || '').trim();
    if (!text) throw new CoolCommException('回复内容不能为空');
    const feedback = await this.feedbackInfoEntity.findOneBy({ id: Equal(Number(id)) });
    if (!feedback) throw new CoolCommException('反馈不存在');
    await this.feedbackInfoEntity.update(
      { id: Equal(feedback.id) },
      { reply: text.slice(0, 1000), replyTime: nowTime(), status: FEEDBACK_STATUS.REPLIED }
    );
    await this.messageService.system(feedback.userId, '你的反馈有回复啦', text.slice(0, 200), {
      category: 'feedback',
      bizType: 'feedback',
      bizId: feedback.id,
      page: '/package-user/help?tab=mine',
    });
  }

  /**
   * 管理员更新状态
   */
  async updateStatus(id: number, status: number) {
    if (!Object.values(FEEDBACK_STATUS).includes(Number(status))) {
      throw new CoolCommException('状态无效');
    }
    await this.feedbackInfoEntity.update({ id: Equal(Number(id)) }, { status: Number(status) });
  }
}
