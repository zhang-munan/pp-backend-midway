// Isolated business tests: no auto-route bootstrap, database, or network.
jest.mock('@cool-midway/core', () => ({
  CoolBaseEntity: class {},
  BaseService: class {},
  BaseException: class extends Error {},
  BaseController: class { ok(data: unknown) { return data; } },
  CoolController: () => () => {},
  CoolUrlTag: () => () => {},
  CoolTag: () => () => {},
  TagTypes: { IGNORE_TOKEN: 'ignoreToken' },
  CoolCommException: class extends Error {},
  EVENT: { SOFT_DELETE: 'softDelete' },
  CoolEventManager: class {},
}));
jest.mock('../../src/modules/user/service/wx', () => ({ UserWxService: class {} }));
jest.mock('../../src/modules/user/service/sms', () => ({ UserSmsService: class {} }));
jest.mock('../../src/modules/plugin/service/info', () => ({ PluginService: class {} }));
import { CareService } from '../../src/modules/care/service/care';
import { CareDataService, BUSINESS_ENTITIES, ACCOUNT_ENTITIES } from '../../src/modules/care/service/data';
import { PetHealthService } from '../../src/modules/pet/service/health';
import { PlantCareService } from '../../src/modules/plant/service/care';
import { FeedbackInfoService } from '../../src/modules/feedback/service/info';
import { UserInfoService } from '../../src/modules/user/service/info';
import { PetInfoEntity } from '../../src/modules/pet/entity/info';
import { MemberInfoEntity } from '../../src/modules/member/entity/info';
import { FamilyMemberEntity } from '../../src/modules/family/entity/member';
import { addDays, today } from '../../src/comm/date';

test('today counts every kind of pending to-do once', async () => {
  const service = new CareService();
  service.plantCareService = {
    waterReminders: jest.fn(async () => [{ id: 1 }, { id: 2 }]),
    fertilizeReminders: jest.fn(async () => [{ id: 3 }]),
  } as any;
  service.petHealthService = {
    reminders: jest.fn(async () => [{ id: 4, daysLeft: 0 }, { id: 5, daysLeft: 3 }]),
    todayDoses: jest.fn(async () => [{ healthId: 6, taken: false }, { healthId: 6, taken: true }]),
    checkinTodo: jest.fn(async () => [{ petId: 7 }]),
  } as any;
  const result = await service.today(8);
  expect(result.date).toBe(today());
  expect(result.fertilize).toHaveLength(1);
  expect(result.medication).toHaveLength(2);
  expect(result.total).toBe(6);
});

test('fertilize reminders only include living plants with a due cycle', async () => {
  const service = new PlantCareService();
  const now = today();
  service.plantInfoEntity = {
    find: jest.fn(async () => [
      { id: 1, name: '大白', fertilizeCycleDays: 30, nextFertilizeDate: addDays(now, -2) },
      { id: 2, name: '不施肥', fertilizeCycleDays: 0, nextFertilizeDate: addDays(now, -5) },
      { id: 3, name: '还早', fertilizeCycleDays: 30, nextFertilizeDate: addDays(now, 4) },
      { id: 4, name: '今天', fertilizeCycleDays: 15, nextFertilizeDate: now },
    ]),
  } as any;
  const list = await service.fertilizeReminders(8);
  expect(service.plantInfoEntity.find).toHaveBeenCalledWith({ where: { userId: 8, status: 0 } });
  expect(list.map(p => [p.id, p.overdueDays])).toEqual([[1, 2], [4, 0]]);
});

test('today doses expand active courses per time and mark taken ones', async () => {
  const service = new PetHealthService();
  const now = today();
  service.petInfoEntity = { find: jest.fn(async () => [{ id: 1, name: '咪咪', avatar: 'a.jpg' }]) } as any;
  service.petHealthEntity = {
    find: jest.fn(async () => [
      { id: 10, petId: 1, type: 3, itemName: '阿莫西林', dosage: '半片', occurDate: addDays(now, -1), endDate: addDays(now, 2), doseTimes: '["20:00","08:00"]' },
      { id: 11, petId: 1, type: 3, itemName: '已结束', occurDate: addDays(now, -9), endDate: addDays(now, -2), doseTimes: '["09:00"]' },
    ]),
  } as any;
  service.petDoseLogEntity = { find: jest.fn(async () => [{ healthId: 10, doseDate: now, doseTime: '08:00' }]) } as any;
  const doses = await service.todayDoses(8);
  expect(doses.map(d => [d.healthId, d.time, d.taken, d.petName])).toEqual([
    [10, '08:00', true, '咪咪'],
    [10, '20:00', false, '咪咪'],
  ]);
});

test('check-in todo lists pets without a check-in today', async () => {
  const service = new PetHealthService();
  service.petInfoEntity = { find: jest.fn(async () => [{ id: 1, name: '咪咪' }, { id: 2, name: '旺财' }]) } as any;
  service.petHealthEntity = { find: jest.fn(async () => [{ petId: 1 }]) } as any;
  expect((await service.checkinTodo(8)).map(p => p.petName)).toEqual(['旺财']);
});

test('stats aggregate counts and companion days from the earliest arrival', async () => {
  const service = new CareService();
  const now = today();
  service.petInfoEntity = { find: jest.fn(async () => [{ id: 1, status: 0, arriveDate: addDays(now, -9) }, { id: 2, status: 1, arriveDate: null, createTime: `${now} 08:00:00` }]) } as any;
  service.plantInfoEntity = { find: jest.fn(async () => [{ id: 3, status: 0, arriveDate: addDays(now, -3) }]) } as any;
  service.petHealthEntity = { countBy: jest.fn(async (w: any) => (w.type === 5 ? 4 : 12)) } as any;
  service.plantCareEntity = { countBy: jest.fn(async (w: any) => (w.type === 0 ? 6 : 20)) } as any;
  service.aiConversationEntity = { countBy: jest.fn(async () => 2) } as any;
  expect(await service.stats(8)).toEqual({
    companionDays: 10,
    petCount: 1,
    plantCount: 1,
    totalPets: 2,
    totalPlants: 1,
    recordCount: 32,
    checkinCount: 10,
    aiCount: 2,
  });
});

function feedback() {
  const service = new FeedbackInfoService();
  const repo = {
    countBy: jest.fn(async () => 0),
    create: jest.fn((data: any) => data),
    save: jest.fn(),
    findOneBy: jest.fn(async () => ({ id: 5, userId: 8 })),
    update: jest.fn(),
  };
  service.feedbackInfoEntity = repo as any;
  service.messageService = { system: jest.fn() } as any;
  service.dailyLimit = 2;
  return { service, repo };
}

test('feedback validates content, images and the daily limit', async () => {
  const { service, repo } = feedback();
  await expect(service.submit(8, { content: '  ' })).rejects.toThrow('反馈内容不能为空');
  await expect(service.submit(8, { content: '好', images: ['a', 'b', 'c', 'd'] })).rejects.toThrow('最多上传 3 张图片');
  await expect(service.submit(8, { content: '好', type: 9 })).rejects.toThrow('反馈类型无效');
  const saved = await service.submit(8, { content: ' 希望支持多只宠物同屏 ', type: 0, images: [' https://x/a.jpg '], contact: '' });
  expect(saved).toEqual(expect.objectContaining({ userId: 8, content: '希望支持多只宠物同屏', images: ['https://x/a.jpg'], contact: null, status: 0 }));
  repo.countBy.mockResolvedValue(2);
  await expect(service.submit(8, { content: '再来一条' })).rejects.toThrow('明天再来');
});

test('replying to feedback notifies the user with a deep link', async () => {
  const { service, repo } = feedback();
  await service.replyFeedback(5, '已经在排期啦');
  expect(repo.update).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ reply: '已经在排期啦', status: 1 }));
  expect(service.messageService.system).toHaveBeenCalledWith(8, '你的反馈有回复啦', '已经在排期啦', expect.objectContaining({ bizId: 5, page: '/package-user/help?tab=mine' }));
});

function purgeSetup() {
  const service = new CareDataService();
  const manager = { delete: jest.fn(), update: jest.fn() };
  service.petInfoEntity = { manager: { transaction: jest.fn(async (fn: any) => fn(manager)) } } as any;
  return { service, manager };
}

test('delete-my-data keeps account level rows, logoff removes them too', async () => {
  const { service, manager } = purgeSetup();
  await service.purge(8);
  expect(manager.delete).toHaveBeenCalledTimes(BUSINESS_ENTITIES.length);
  expect(manager.delete).toHaveBeenCalledWith(PetInfoEntity, { userId: 8 });
  expect(manager.delete).not.toHaveBeenCalledWith(MemberInfoEntity, expect.anything());
  manager.delete.mockClear();
  await service.purge(8, { account: true });
  expect(manager.delete).toHaveBeenCalledTimes(BUSINESS_ENTITIES.length + ACCOUNT_ENTITIES.length + 2);
  expect(manager.delete).toHaveBeenCalledWith(MemberInfoEntity, { userId: 8 });
  expect(manager.delete).toHaveBeenCalledWith(FamilyMemberEntity, { ownerId: 8 });
  expect(manager.delete).toHaveBeenCalledWith(FamilyMemberEntity, { memberUserId: 8 });
});

test('logoff purges data before anonymizing the account', async () => {
  const user = new UserInfoService();
  const calls: string[] = [];
  user.careDataService = { purge: jest.fn(async () => calls.push('purge')) } as any;
  user.userInfoEntity = { update: jest.fn(async () => calls.push('update')) } as any;
  await user.logoff(8);
  expect(user.careDataService.purge).toHaveBeenCalledWith(8, { account: true });
  expect(user.userInfoEntity.update).toHaveBeenCalledWith({ id: 8 }, expect.objectContaining({ status: 2, phone: null, nickName: '已注销-008' }));
  expect(calls).toEqual(['purge', 'update']);
});
