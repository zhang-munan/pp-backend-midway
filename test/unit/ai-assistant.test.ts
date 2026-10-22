// Isolated business tests: no auto-route bootstrap, database, or network.
jest.mock('@cool-midway/core', () => ({
  CoolBaseEntity: class {},
  BaseService: class {},
  BaseException: class extends Error {
    code: number;
    constructor(_name: string, code: number, message: string) {
      super(message);
      this.code = code;
    }
  },
  BaseController: class { ok(data: unknown) { return data; } fail(message: string) { throw new Error(message); } },
  CoolController: () => () => {},
  CoolUrlTag: () => () => {},
  CoolTag: () => () => {},
  TagTypes: { IGNORE_TOKEN: 'ignoreToken' },
  CoolCommException: class extends Error {},
  EVENT: { SOFT_DELETE: 'softDelete' },
  CoolEventManager: class {},
}));
jest.mock('../../src/comm/llm', () => ({ chat: jest.fn(), chatJson: jest.fn() }));
jest.mock('../../src/modules/ai/service/security', () => ({ AiSecurityService: class {} }));
import { AiQuotaService } from '../../src/modules/ai/service/quota';
import { AiChatService } from '../../src/modules/ai/service/chat';
import config from '../../src/modules/ai/config';
import { chat, chatJson } from '../../src/comm/llm';

function quotaService(isPlus = false, affected = 1) {
  const service = new AiQuotaService();
  const qb: any = {
    update: jest.fn(() => qb),
    set: jest.fn(() => qb),
    where: jest.fn(() => qb),
    andWhere: jest.fn(() => qb),
    execute: jest.fn(async () => ({ affected })),
  };
  service.aiUsageEntity = {
    insert: jest.fn(),
    findBy: jest.fn(async () => [{ kind: 0, used: 2 }]),
    createQueryBuilder: jest.fn(() => qb),
  } as any;
  service.memberService = {
    isPlus: jest.fn(async () => isPlus),
    free: { pets: 2, plants: 2, aiAsk: 3, aiIdentify: 2 },
  } as any;
  return { service, qb };
}

test('free users are capped per kind, Plus users are not', async () => {
  const free = quotaService(false, 1);
  await free.service.consume(8, 1);
  expect(free.qb.andWhere).toHaveBeenCalledWith('used < :limit', { limit: 2 });

  const exhausted = quotaService(false, 0);
  await expect(exhausted.service.consume(8, 0)).rejects.toThrow('今天的 3 次免费咨询用完啦');

  const plus = quotaService(true, 1);
  await plus.service.consume(8, 0);
  expect(plus.qb.andWhere).not.toHaveBeenCalled();
});

test('quota reports separate remaining counts', async () => {
  const { service } = quotaService(false);
  const result = await service.quota(8);
  expect(result.ask).toEqual({ used: 2, limit: 3, remaining: 1 });
  expect(result.identify).toEqual({ used: 0, limit: 2, remaining: 2 });
});

function chatService() {
  const service = new AiChatService();
  service.config = config();
  const conversations = {
    findOneBy: jest.fn(async () => null),
    save: jest.fn(async (data: any) => ({ id: 31, ...data })),
    update: jest.fn(),
  };
  const messages = {
    find: jest.fn(async () => []),
    save: jest.fn(async (data: any) => ({ id: Math.floor(Math.random() * 1000), ...data })),
  };
  service.aiConversationEntity = conversations as any;
  service.aiMessageEntity = messages as any;
  service.petInfoEntity = {
    findOneBy: jest.fn(async () => ({ id: 5, name: '咪咪', species: 0, breed: '英短', gender: 2, neutered: 1, birthday: null })),
  } as any;
  service.petHealthEntity = { find: jest.fn(async () => [{ type: 2, value: 4.2, unit: 'kg', occurDate: '2026-09-01' }]) } as any;
  service.plantInfoEntity = { findOneBy: jest.fn() } as any;
  service.plantCareEntity = { find: jest.fn(async () => []) } as any;
  service.plantSpeciesEntity = {
    findOneBy: jest.fn(async ({ name }: any) => (name === '绿萝' ? { id: 3, name: '绿萝', waterCycleDays: 5, fertilizeCycleDays: 30, light: 1, difficulty: 0 } : null)),
    findOne: jest.fn(async () => null),
  } as any;
  service.aiQuotaService = {
    consume: jest.fn(async () => ({ date: '2026-10-22', kind: 0 })),
    refund: jest.fn(),
    quota: jest.fn(async () => ({ isPlus: false })),
  } as any;
  service.aiSecurityService = { check: jest.fn(async () => true) } as any;
  service.logger = { error: jest.fn() } as any;
  return { service, conversations, messages };
}

beforeEach(() => {
  (chat as jest.Mock).mockReset();
  (chatJson as jest.Mock).mockReset();
});

test('first consult turn is structured and carries the pet profile', async () => {
  const { service, conversations, messages } = chatService();
  (chatJson as jest.Mock).mockResolvedValue({
    model: 'm',
    promptTokens: 10,
    completionTokens: 20,
    data: {
      title: '呕吐',
      summary: '偶尔吐毛球多半正常',
      urgency: 7,
      causes: [{ title: '毛球', content: '换毛季常见', icon: 'bogus' }],
      observe: [{ title: '精神食欲', content: '24 小时内是否正常' }],
      steps: [],
    },
  });
  const result: any = await service.ask(8, { mode: 'consult', question: '猫咪吐了怎么办', targetType: 1, targetId: 5 });
  const sent = (chatJson as jest.Mock).mock.calls[0][0];
  expect(sent[0].content).toContain('咪咪');
  expect(sent[0].content).toContain('最近体重 4.2kg');
  expect(result.message.structured).toMatchObject({ urgency: 0, causes: [{ icon: 'leaf' }] });
  expect(conversations.save).toHaveBeenCalledWith(expect.objectContaining({ mode: 1, kind: 1, title: '咪咪 · 呕吐', targetId: 5 }));
  expect(messages.save).toHaveBeenCalledTimes(2);
  expect(service.aiQuotaService.consume).toHaveBeenCalledWith(8, 0);
});

test('follow-up reuses the conversation history as plain chat', async () => {
  const { service, conversations, messages } = chatService();
  conversations.findOneBy.mockResolvedValue({ id: 31, userId: 8, mode: 2, targetType: 0, targetId: null, cover: 'x' } as any);
  messages.find.mockResolvedValue([
    { role: 1, content: '可能是浇水过多' },
    { role: 0, content: '叶子发黄' },
  ] as any);
  (chat as jest.Mock).mockResolvedValue({ content: '先停水一周', model: 'm', promptTokens: 1, completionTokens: 1 });
  const result: any = await service.ask(8, { conversationId: 31, question: '要换土吗' });
  const sent = (chat as jest.Mock).mock.calls[0][0];
  expect(sent.map((m: any) => m.role)).toEqual(['system', 'user', 'assistant', 'user']);
  expect(sent[3].content).toBe('要换土吗');
  expect(result.message.structured).toBeNull();
  expect(conversations.save).not.toHaveBeenCalled();
});

test('identification matches the species library and uses the identify quota', async () => {
  const { service, conversations } = chatService();
  (chatJson as jest.Mock).mockResolvedValue({
    model: 'm',
    promptTokens: 1,
    completionTokens: 1,
    data: { kind: 'plant', name: '绿萝', confidence: 0.92, candidates: [{ name: '绿萝' }, { name: '黄金葛', reason: '斑纹更多' }] },
  });
  const result: any = await service.ask(8, { mode: 'identify', image: 'https://cdn.example.com/maoyu/ai/a.jpg' });
  expect(service.aiQuotaService.consume).toHaveBeenCalledWith(8, 1);
  expect(result.message.structured).toMatchObject({
    confident: true,
    species: { id: 3, waterCycleDays: 5 },
    candidates: [{ name: '黄金葛' }],
  });
  expect(conversations.save).toHaveBeenCalledWith(expect.objectContaining({ kind: 2, title: '绿萝识别' }));
});

test('failed model calls refund the quota and save nothing', async () => {
  const { service, conversations, messages } = chatService();
  (chat as jest.Mock).mockRejectedValue(new Error('timeout'));
  await expect(service.ask(8, { question: '多肉叶子发软' })).rejects.toThrow('问题已保留');
  expect(service.aiQuotaService.refund).toHaveBeenCalledWith(8, 0, '2026-10-22');
  expect(conversations.save).not.toHaveBeenCalled();
  expect(messages.save).not.toHaveBeenCalled();
});

test('risky questions are rejected before using quota, risky answers are replaced', async () => {
  const blocked = chatService();
  blocked.service.aiSecurityService.check = jest.fn(async () => false) as any;
  await expect(blocked.service.ask(8, { question: 'xx' })).rejects.toThrow('不适宜');
  expect(blocked.service.aiQuotaService.consume).not.toHaveBeenCalled();

  const answer = chatService();
  answer.service.aiSecurityService.check = jest.fn(async (_u: number, text: string) => text !== '坏回答') as any;
  (chat as jest.Mock).mockResolvedValue({ content: '坏回答', model: 'm', promptTokens: 1, completionTokens: 1 });
  const result: any = await answer.service.ask(8, { question: '正常问题' });
  expect(result.message.content).not.toBe('坏回答');
  expect(answer.messages.save).toHaveBeenLastCalledWith(expect.objectContaining({ secStatus: 1 }));
});
