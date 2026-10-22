import { CoolController, BaseController } from '@cool-midway/core';
import { AiConversationEntity } from '../../entity/conversation';
import { AiMessageEntity } from '../../entity/message';
import { AiUsageEntity } from '../../entity/usage';
import { UserInfoEntity } from '../../../user/entity/info';

const USER_JOIN = [
  {
    entity: UserInfoEntity,
    alias: 'b',
    condition: 'a.userId = b.id',
    type: 'leftJoin' as const,
  },
];

/**
 * AI 咨询会话
 */
@CoolController({
  api: ['delete', 'info', 'list', 'page'],
  entity: AiConversationEntity,
  prefix: '/admin/ai/conversation',
  pageQueryOp: {
    fieldEq: ['a.mode', 'a.kind', 'a.userId'],
    keyWordLikeFields: ['a.title', 'a.summary', 'b.nickName', 'b.phone'],
    select: ['a.*', 'b.nickName as nickName', 'b.phone as phone'],
    join: USER_JOIN,
    addOrderBy: { lastTime: 'DESC' },
  },
})
export class AdminAiConversationController extends BaseController {}

/**
 * AI 消息日志
 */
@CoolController({
  api: ['info', 'list', 'page'],
  entity: AiMessageEntity,
  prefix: '/admin/ai/message',
  listQueryOp: {
    fieldEq: ['a.conversationId'],
    addOrderBy: { id: 'ASC' },
  },
  pageQueryOp: {
    fieldEq: ['a.conversationId', 'a.userId', 'a.role', 'a.secStatus'],
    keyWordLikeFields: ['a.content', 'b.nickName'],
    select: ['a.*', 'b.nickName as nickName'],
    join: USER_JOIN,
    addOrderBy: { id: 'DESC' },
  },
})
export class AdminAiMessageController extends BaseController {}

/**
 * AI 每日用量
 */
@CoolController({
  api: ['list', 'page'],
  entity: AiUsageEntity,
  prefix: '/admin/ai/usage',
  pageQueryOp: {
    fieldEq: ['a.date', 'a.kind', 'a.userId'],
    keyWordLikeFields: ['b.nickName', 'b.phone'],
    select: ['a.*', 'b.nickName as nickName', 'b.phone as phone'],
    join: USER_JOIN,
    addOrderBy: { date: 'DESC', used: 'DESC' },
  },
})
export class AdminAiUsageController extends BaseController {}
