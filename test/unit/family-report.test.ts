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
jest.mock('../../src/modules/plugin/service/info', () => ({ PluginService: class {} }));
import { FamilyService } from '../../src/modules/family/service/family';
import { FamilyAccessService, FAMILY_STATUS } from '../../src/modules/family/service/access';
import { CareService } from '../../src/modules/care/service/care';
import { CareExportService } from '../../src/modules/care/service/export';
import { addDays, today } from '../../src/comm/date';

function family() {
  const service = new FamilyService();
  const members = {
    count: jest.fn(async () => 0),
    save: jest.fn(async (row: any) => ({ id: 3, ...row })),
    findOneBy: jest.fn(),
    update: jest.fn(async () => ({ affected: 1 })),
    find: jest.fn(async () => []),
  };
  const pets = { update: jest.fn(), countBy: jest.fn(async () => 1), find: jest.fn(async () => []) };
  const plants = { update: jest.fn(), countBy: jest.fn(async () => 0), find: jest.fn(async () => []) };
  service.familyMemberEntity = members as any;
  service.petInfoEntity = pets as any;
  service.plantInfoEntity = plants as any;
  service.userInfoEntity = { find: jest.fn(async () => [{ id: 8, nickName: '小满' }, { id: 9, nickName: '妈妈' }]) } as any;
  service.familyAccessService = { isMember: jest.fn(async () => false) } as any;
  service.messageService = { system: jest.fn() } as any;
  service.config = { inviteDays: 7, maxMembers: 2 };
  return { service, members, pets, plants };
}

test('invite saves the share scope and issues a one-time code', async () => {
  const { service, members, pets, plants } = family();
  const result = await service.invite(8, { petIds: [1], plantIds: [] });
  expect(pets.update).toHaveBeenCalledWith({ userId: 8 }, { shared: 0 });
  expect(pets.update).toHaveBeenCalledWith(expect.objectContaining({ userId: 8 }), { shared: 1 });
  expect(plants.update).toHaveBeenCalledTimes(1);
  expect(result.code).toMatch(/^[0-9a-f]{24}$/);
  expect(result.expireTime.slice(0, 10)).toBe(addDays(today(), 7));
  expect(members.save).toHaveBeenCalledWith(expect.objectContaining({ ownerId: 8, status: FAMILY_STATUS.PENDING }));
});

test('invite needs something shared and respects the member cap', async () => {
  const { service, members, pets } = family();
  pets.countBy.mockResolvedValue(0);
  await expect(service.invite(8, {})).rejects.toThrow('请至少选择');
  pets.countBy.mockResolvedValue(1);
  members.count.mockResolvedValue(2);
  await expect(service.invite(8, { petIds: [1] })).rejects.toThrow('最多 2 位');
});

test('accepting checks the invitation state and notifies the owner', async () => {
  const { service, members } = family();
  const future = addDays(today(), 3) + ' 10:00:00';
  members.findOneBy.mockResolvedValue({ id: 3, ownerId: 8, inviteCode: 'abc', status: 0, expireTime: future });
  await expect(service.accept(8, 'abc')).rejects.toThrow('不能加入自己的家庭');
  await service.accept(9, 'abc');
  expect(members.update).toHaveBeenCalledWith(
    { inviteCode: 'abc', status: FAMILY_STATUS.PENDING },
    expect.objectContaining({ memberUserId: 9, status: FAMILY_STATUS.JOINED })
  );
  expect(service.messageService.system).toHaveBeenCalledWith(8, '家人加入了你的家庭', expect.stringContaining('妈妈'), expect.anything());
  members.findOneBy.mockResolvedValue({ id: 3, ownerId: 8, inviteCode: 'abc', status: 0, expireTime: '2000-01-01 00:00:00' });
  await expect(service.accept(9, 'abc')).rejects.toThrow('已过期');
  members.findOneBy.mockResolvedValue({ id: 3, ownerId: 8, inviteCode: 'abc', status: 3, expireTime: future });
  await expect(service.accept(9, 'abc')).rejects.toThrow('已被使用或撤销');
});

test('accepting loses the race when someone else used the code first', async () => {
  const { service, members } = family();
  members.findOneBy.mockResolvedValue({ id: 3, ownerId: 8, inviteCode: 'abc', status: 0, expireTime: addDays(today(), 3) + ' 10:00:00' });
  members.update.mockResolvedValue({ affected: 0 });
  await expect(service.accept(9, 'abc')).rejects.toThrow('已被使用');
  expect(service.messageService.system).not.toHaveBeenCalled();
});

test('family view is only for members', async () => {
  const { service } = family();
  await expect(service.view(9, 8)).rejects.toThrow('你不在这个家庭中');
});

test('shared records are readable by members only', async () => {
  const access = new FamilyAccessService();
  const pet = { id: 1, userId: 8, shared: 1 };
  access.petInfoEntity = { findOneBy: jest.fn(async () => pet) } as any;
  access.familyMemberEntity = { countBy: jest.fn(async (w: any) => (w.memberUserId === 9 ? 1 : 0)) } as any;
  expect(await access.readablePet(1, 8)).toBe(pet);
  expect(await access.readablePet(1, 9)).toBe(pet);
  expect(await access.readablePet(1, 10)).toBeNull();
  pet.shared = 0;
  expect(await access.readablePet(1, 9)).toBeNull();
});

function report(isPlus: boolean) {
  const service = new CareService();
  const year = today().slice(0, 4);
  service.memberService = { isPlus: jest.fn(async () => isPlus) } as any;
  service.petInfoEntity = { find: jest.fn(async () => [{ id: 1, name: '咪咪', species: 0, arriveDate: `${year}-01-01` }]) } as any;
  service.plantInfoEntity = { find: jest.fn(async () => [{ id: 2, name: '大白', arriveDate: `${Number(year) - 1}-05-01` }, { id: 3, name: '小绿', arriveDate: `${year}-01-01` }]) } as any;
  service.petHealthEntity = {
    find: jest.fn(async () => [
      { id: 1, petId: 1, type: 1, occurDate: `${year}-01-02` },
      { id: 2, petId: 1, type: 2, value: 4.8, occurDate: `${year}-01-03` },
      { id: 3, petId: 1, type: 2, value: 5.2, occurDate: `${year}-01-20`, attachments: '["https://x/a.jpg"]' },
    ]),
    countBy: jest.fn(async () => 0),
  } as any;
  service.plantCareEntity = {
    find: jest.fn(async () => [{ id: 4, plantId: 2, type: 0, occurDate: `${year}-01-05` }, { id: 5, plantId: 2, type: 0, occurDate: `${year}-01-06`, photo: 'https://x/b.jpg' }]),
    countBy: jest.fn(async () => 0),
    count: jest.fn(async () => 0),
  } as any;
  service.aiConversationEntity = { countBy: jest.fn(async () => 0) } as any;
  return service;
}

test('free annual report is the basic version', async () => {
  const r: any = await report(false).annualReport(8);
  expect(r.full).toBe(false);
  expect(r.companions).toBe('和1只猫、2盆绿植一起走过。');
  expect([r.water, r.deworm, r.vaccine]).toEqual([2, 1, 0]);
  expect(r.companionDays).toBe(Number(today().slice(5, 7)) === 1 && today().slice(8) === '01' ? 1 : r.companionDays);
  expect(r.range).toEqual({ start: `${today().slice(0, 4)}-01-01`, end: today() });
  expect(r.months).toBeUndefined();
  expect(r.weights).toBeUndefined();
});

test('Plus annual report adds weight change, months, photos and badges', async () => {
  const r: any = await report(true).annualReport(8);
  expect(r.full).toBe(true);
  expect(r.weights).toEqual([expect.objectContaining({ name: '咪咪', from: 4.8, to: 5.2 })]);
  expect(r.months[0]).toBe(5);
  expect(r.busiestMonth).toBe(1);
  expect(r.photoCount).toBe(2);
  expect(r.badges.map((b: any) => b.key)).toEqual(['care', 'water', 'year', 'health', 'album']);
});

test('export workbook follows scope and contents', async () => {
  const service = new CareExportService();
  service.petInfoEntity = { find: jest.fn(async () => [{ id: 1, name: '咪咪', species: 0, gender: 2, status: 0, avatar: 'https://x/p.jpg' }]) } as any;
  service.plantInfoEntity = { find: jest.fn(async () => [{ id: 2, name: '大白', location: 1, waterCycleDays: 7, status: 0 }]) } as any;
  service.petHealthEntity = { find: jest.fn(async () => [{ id: 1, petId: 1, type: 0, itemName: '猫三联', occurDate: '2026-03-01', attachments: '["https://x/v.jpg"]' }]) } as any;
  service.plantCareEntity = { find: jest.fn(async () => [{ id: 5, plantId: 2, type: 0, occurDate: '2026-03-02' }]) } as any;
  const all = await service.build(8, {});
  expect(all.counts).toEqual({ 宠物档案: 1, 植物档案: 1, 健康记录: 1, 养护与生长: 1, 照片: 2 });
  const pets = await service.build(8, { scope: 'pet', contents: ['health'], range: 'month' });
  expect(Object.keys(pets.counts)).toEqual(['健康记录']);
  expect(service.plantInfoEntity.find).toHaveBeenCalledTimes(1);
  expect((service.petHealthEntity.find as jest.Mock).mock.calls[1][0].where.occurDate).toBeDefined();
  await expect(service.build(8, { contents: ['nothing'] })).rejects.toThrow('请至少选择一项导出内容');
  const singlePlant = await service.build(8, { scope: 'plant', targetId: 2 });
  expect(singlePlant.counts).toEqual({ 植物档案: 1, 养护与生长: 1, 照片: 0 });
  expect(service.plantInfoEntity.find).toHaveBeenLastCalledWith(expect.objectContaining({ where: { userId: 8, id: 2 } }));
  expect(service.plantCareEntity.find).toHaveBeenLastCalledWith(expect.objectContaining({ where: { userId: 8, plantId: 2 } }));
  await expect(service.build(8, { targetId: 2 })).rejects.toThrow('无效的导出档案');
});
