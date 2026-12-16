// Isolated business tests: no auto-route bootstrap, database, or network.
jest.mock('@cool-midway/core', () => ({
  CoolBaseEntity: class {},
  BaseService: class {},
  BaseException: class extends Error {},
  BaseController: class { ok(data: unknown) { return data; } fail(message: string) { throw new Error(message); } },
  CoolController: () => () => {},
  CoolUrlTag: () => () => {},
  CoolTag: () => () => {},
  TagTypes: { IGNORE_TOKEN: 'ignoreToken' },
  CoolCommException: class extends Error {},
  EVENT: { SOFT_DELETE: 'softDelete' },
  CoolEventManager: class {},
}));
import { PlantCareService } from '../../src/modules/plant/service/care';
import { PlantInfoService } from '../../src/modules/plant/service/info';
import { PlantGuideService } from '../../src/modules/plant/service/guide';
import { PetInfoService, humanAge } from '../../src/modules/pet/service/info';
import { PetHealthService } from '../../src/modules/pet/service/health';
import petConfig from '../../src/modules/pet/config';
import { AppPetHealthController } from '../../src/modules/pet/controller/app/health';
import { transformRequestObjectByType } from '@midwayjs/core';
import { addDays, today } from '../../src/comm/date';

test('daily presets offer active play for cats and walks for dogs', () => {
  const service = new PetHealthService();
  service.petConfig = petConfig();
  const common = ['喂食', '洗澡', '美容', '剪指甲', '陪伴'];
  expect(service.presets(0).daily).toEqual([...common, '逗猫']);
  expect(service.presets(1).daily).toEqual([...common, '遛狗']);
  expect(service.presets(2).daily).toEqual(common);
});

function setup() {
  const service = new PlantCareService();
  const plants = { save: jest.fn(async data => ({ id: 17, ...data })), findOneBy: jest.fn() };
  const care = {
    save: jest.fn(),
    delete: jest.fn(),
    findOne: jest.fn(),
    manager: { transaction: (fn: any) => fn({ delete: jest.fn(), findBy: async () => [] }) },
  };
  service.plantInfoEntity = plants as any;
  service.plantCareEntity = care as any;
  service.plantSpeciesEntity = { findOne: jest.fn(async () => null), find: jest.fn(async () => []) } as any;
  service.memberService = { assertBenefit: jest.fn() } as any;
  service.messageService = { readBiz: jest.fn() } as any;
  return { service, plants, care };
}

test('plant creation stops when the free quota is used up', async () => {
  const { service, plants } = setup();
  service.memberService.assertBenefit = jest.fn(async () => { throw new Error('plus'); }) as any;
  await expect(service.addPlant(8, { name: '小绿', waterCycleDays: 6 })).rejects.toThrow('plus');
  expect(plants.save).not.toHaveBeenCalled();
});

test('new archive without watering never fabricates a watering record', async () => {
  const { service, care } = setup();
  const result = await service.addPlant(8, { name: '大白', waterCycleDays: 6, id: 99, userId: 99 });
  expect(result.lastWaterDate).toBeNull();
  expect(result.nextWaterDate).toBe(today());
  expect(result.userId).toBe(8);
  expect(result.id).toBe(17);
  expect(care.save).not.toHaveBeenCalled();
});

test('explicit cycle and actual last watering date are honored', async () => {
  const { service, care } = setup();
  (service.plantSpeciesEntity.findOne as jest.Mock).mockResolvedValue({ id: 3, name: '绿萝', waterCycleDays: 4, fertilizeCycleDays: 30 });
  const result = await service.addPlant(8, { name: '小绿', speciesName: '绿萝', waterCycleDays: 9, lastWaterDate: '2026-04-10' });
  expect(result.waterCycleDays).toBe(9);
  expect(result.speciesId).toBe(3);
  expect(result.fertilizeCycleDays).toBe(30);
  expect(result.nextWaterDate).toBe('2026-04-19');
  expect(care.save).toHaveBeenCalledWith(expect.objectContaining({ occurDate: '2026-04-10', userId: 8 }));
});

test('watering cycle adapts to the season unless switched off', () => {
  const { service } = setup();
  const species = { waterCycleDays: 4, seasonAdjust: '{"summer":3,"winter":8}' };
  expect(service.effectiveCycle({ waterCycleDays: 6 }, '2026-04-10', species)).toBe(6);
  expect(service.effectiveCycle({ waterCycleDays: 6 }, '2026-07-10', species)).toBe(5);
  expect(service.effectiveCycle({ waterCycleDays: 6 }, '2026-01-10', species)).toBe(12);
  expect(service.effectiveCycle({ waterCycleDays: 6 }, '2026-12-10', null)).toBe(9);
  expect(service.effectiveCycle({ waterCycleDays: 6, autoSeason: 0 }, '2026-01-10', species)).toBe(6);
});

test('calendar projects future watering and fertilizing, overdue lands on today', async () => {
  const { service, plants, care } = setup();
  const now = today();
  const month = now.slice(0, 7);
  (plants as any).find = jest.fn(async () => [
    { id: 1, name: '大白', status: 0, autoSeason: 0, waterCycleDays: 10, nextWaterDate: addDays(now, -2), fertilizeCycleDays: 30, nextFertilizeDate: addDays(now, 3) },
    { id: 2, name: '已送人', status: 2, waterCycleDays: 3, nextWaterDate: now },
  ]);
  (care as any).find = jest.fn(async () => [{ id: 9, plantId: 1, type: 0, occurDate: `${month}-01` }]);
  const result: any = await service.calendar(8, month);
  const water = result.plans.filter((p: any) => p.type === 0 && p.plantId === 1);
  expect(water[0]).toMatchObject({ date: now, overdueDays: 2 });
  water.slice(1).forEach((p: any, i: number) => expect(p.date).toBe(addDays(now, 10 * (i + 1))));
  expect(result.plans.some((p: any) => p.plantId === 2)).toBe(false);
  expect(result.days[`${month}-01`].done).toEqual([0]);
  expect(result.days[now].todo).toContain(0);
});

test('growth summary reports days at home, height gain and new leaves', async () => {
  const { service, plants, care } = setup();
  plants.findOneBy.mockResolvedValue({ id: 1, name: '大白', arriveDate: addDays(today(), -90) });
  (care as any).find = jest.fn(async () => [
    { id: 1, type: 3, occurDate: addDays(today(), -90), photo: 'a.jpg', height: 30 },
    { id: 2, type: 0, occurDate: addDays(today(), -60) },
    { id: 3, type: 3, occurDate: addDays(today(), -20), photo: 'b.jpg', milestone: '新叶' },
    { id: 4, type: 3, occurDate: today(), photo: 'c.jpg', height: 45 },
    { id: 5, type: 3, occurDate: today(), remark: '新叶颜色变深了' },
  ]);
  const result: any = await service.growth(8, 1);
  expect(result.summary).toBe('到家 90 天，长高了 15cm，新长了 1 片叶');
  expect(result.photos.map((r: any) => r.id)).toEqual([4, 3, 1]);
  expect(result.records.map((r: any) => r.id)).toEqual([5, 4, 3, 1]);
});

test('growth records accept a text-only entry and reject empty entries or invalid heights', async () => {
  const { service, plants, care } = setup();
  plants.findOneBy.mockResolvedValue({ id: 1 });
  await service.addCare(8, { plantId: 1, type: 3, remark: '新叶颜色变深了' });
  expect(care.save).toHaveBeenCalledWith(expect.objectContaining({ type: 3, photo: null, remark: '新叶颜色变深了' }));
  await expect(service.addCare(8, { plantId: 1, type: 3 })).rejects.toThrow();
  await expect(service.addCare(8, { plantId: 1, type: 3, photo: 'a.jpg', height: -2 })).rejects.toThrow();
  await expect(service.addCare(8, { plantId: 1, type: 9 })).rejects.toThrow();
});

test('species guide prefers published sections, then species params, then general tips', async () => {
  const service = new PlantGuideService();
  service.plantSpeciesEntity = { findOneBy: jest.fn(async () => ({ id: 3, name: '龟背竹', light: 2, waterCycleDays: 7, seasonAdjust: '{"summer":5,"winter":12}', fertilizeCycleDays: 30 })), findOne: jest.fn() } as any;
  service.plantGuideEntity = {
    find: jest.fn(async ({ where }) =>
      where.speciesId === 3
        ? [{ section: 1, title: '先看土壤', content: '表土干了再浇', source: 1 }]
        : [{ section: 3, title: '1-2 年一次', content: '通用换盆', source: 0 }]
    ),
  } as any;
  const result: any = await service.speciesGuide(3);
  const byName = Object.fromEntries(result.sections.map((s: any) => [s.sectionName, s]));
  expect(byName['浇水'].title).toBe('先看土壤');
  expect(byName['光照'].title).toBe('散射光');
  expect(byName['施肥'].title).toBe('约 30 天一次');
  expect(byName['换盆'].content).toBe('通用换盆');
  expect(result.aiReviewed).toBe(true);
});

test('AI species generation clamps values and only creates requested new names', async () => {
  const llm = require('../../src/comm/llm');
  const spy = jest.spyOn(llm, 'chatJson').mockResolvedValue({
    data: { items: [
      { name: '琴叶喜林芋', waterCycleDays: 99, summer: 0, winter: 10, light: 7, difficulty: 1, fertilizeCycleDays: 20, tips: '好养' },
      { name: '没要的', waterCycleDays: 5 },
    ] },
  } as any);
  const service = new PlantGuideService();
  const save = jest.fn();
  service.plantSpeciesEntity = { find: jest.fn(async () => [{ name: '绿萝' }]), save } as any;
  const result = await service.aiGenerateSpecies(['绿萝', '琴叶喜林芋']);
  expect(result).toEqual({ created: 1, skipped: 1 });
  expect(save.mock.calls[0][0][0]).toMatchObject({ name: '琴叶喜林芋', waterCycleDays: 60, light: 3, status: 0, source: 2, seasonAdjust: '{"summer":1,"winter":10}' });
  spy.mockRestore();
});

test.each([0, -1, 1.5, 366])('rejects invalid cycle %s before any write', async cycle => {
  const { service, plants } = setup();
  await expect(service.addPlant(8, { name: '小绿', waterCycleDays: cycle })).rejects.toThrow();
  expect(plants.save).not.toHaveBeenCalled();
});

test('repeated same-day watering does not create another record', async () => {
  const { service, plants, care } = setup();
  plants.findOneBy.mockResolvedValue({ id: 17, lastWaterDate: today(), nextWaterDate: '2026-12-31' });
  await service.water(8, 17);
  expect(care.save).not.toHaveBeenCalled();
  expect(plants.save).not.toHaveBeenCalled();
});

test('undo of first watering restores the original due date', async () => {
  const { service, plants, care } = setup();
  plants.findOneBy.mockResolvedValue({ id: 17, createTime: '2026-01-02 12:00:00', waterCycleDays: 6 });
  care.findOne.mockResolvedValue(null);
  await service.undoWater(8, 17);
  expect(plants.save).toHaveBeenCalledWith(expect.objectContaining({ lastWaterDate: null, nextWaterDate: '2026-01-02' }));
});

test('pet create derives ownership from authentication and ignores submitted identifiers', async () => {
  const service = new PetInfoService();
  const save = jest.fn(async value => value);
  service.petInfoEntity = { save } as any;
  service.memberService = { assertBenefit: jest.fn() } as any;
  await service.add(8, { id: 90, userId: 90, name: ' 咪咪 ', species: 0 });
  expect(service.memberService.assertBenefit).toHaveBeenCalledWith(8, 'petCount');
  expect(save).toHaveBeenCalledWith(expect.objectContaining({ userId: 8, name: '咪咪' }));
  expect(save.mock.calls[0][0]).not.toHaveProperty('id');
});

test.each([0, 1, 2])('pet profile preserves neutering state %s on create and update', async neutered => {
  const service = new PetInfoService();
  const save = jest.fn(async value => value);
  service.petInfoEntity = { save, findOneBy: jest.fn(async () => ({ id: 5, userId: 8 })) } as any;
  service.memberService = { assertBenefit: jest.fn() } as any;
  const profile = { name: '咪咪', species: 0, neutered };
  expect(await service.add(8, profile)).toMatchObject({ neutered });
  expect(await service.update(8, { ...profile, id: 5 })).toMatchObject({ neutered });
});

test('omitting optional neutering state saves unknown', async () => {
  const service = new PetInfoService();
  service.petInfoEntity = { save: jest.fn(async value => value) } as any;
  service.memberService = { assertBenefit: jest.fn() } as any;
  expect(await service.add(8, { name: '咪咪', species: 0 })).toMatchObject({ neutered: 2 });
});

test('pet update cannot write an unowned record', async () => {
  const service = new PetInfoService();
  const save = jest.fn(), findOneBy = jest.fn(async () => null);
  service.petInfoEntity = { save, findOneBy } as any;
  await expect(service.update(8, { id: 90, name: '小伙伴', species: 0 })).rejects.toThrow();
  expect(findOneBy).toHaveBeenCalledWith({ id: 90, userId: 8 });
  expect(save).not.toHaveBeenCalled();
});

test('plant update cannot write an unowned record', async () => {
  const service = new PlantInfoService();
  const save = jest.fn(), findOneBy = jest.fn(async () => null);
  service.plantInfoEntity = { save, findOneBy } as any;
  await expect(service.update(8, { id: 90, name: '小伙伴', waterCycleDays: 6 })).rejects.toThrow();
  expect(findOneBy).toHaveBeenCalledWith({ id: 90, userId: 8 });
  expect(save).not.toHaveBeenCalled();
});

test('removing pets only touches records owned by the caller', async () => {
  const service = new PetInfoService();
  service.petInfoEntity = { find: jest.fn(async () => []) } as any;
  service.recycleHelper = { remove: jest.fn() } as any;
  await expect(service.remove(8, [90])).rejects.toThrow();
  expect(service.recycleHelper.remove).not.toHaveBeenCalled();
});

test('health record of another user is rejected', async () => {
  const service = new PetHealthService();
  service.petInfoEntity = { findOneBy: jest.fn(async () => null) } as any;
  service.petHealthEntity = { save: jest.fn() } as any;
  await expect(service.addRecord(8, { petId: 5, type: 0, itemName: '猫三联', occurDate: '2026-01-01' })).rejects.toThrow();
  expect(service.petHealthEntity.save).not.toHaveBeenCalled();
});

test.each([undefined, '', ' ', '0', '2'])('health list query preserves optional type %s through HTTP conversion', async rawType => {
  const service = new PetHealthService();
  const rows = [{ id: 1, type: 0 }, { id: 2, type: 2 }];
  service.petInfoEntity = { findOneBy: jest.fn(async () => ({ id: 5, userId: 8 })) } as any;
  service.petHealthEntity = {
    find: jest.fn(async ({ where }) => rows.filter(r => where.type === undefined || r.type === where.type)),
  } as any;
  const controller = new AppPetHealthController();
  controller.ctx = { user: { id: 8 } };
  controller.petHealthService = service;
  const queryType = Reflect.getMetadata('design:paramtypes', AppPetHealthController.prototype, 'listByPet')[1];
  const type = transformRequestObjectByType(rawType, queryType);
  const result: any = await controller.listByPet(5, type);
  expect(result.map(r => r.id)).toEqual(rawType === '0' ? [1] : rawType === '2' ? [2] : [1, 2]);
});

test('a newer vaccine record closes the previous reminder of the same chain', async () => {
  const service = new PetHealthService();
  const update = jest.fn();
  const saved = { id: 3, userId: 8, petId: 5, type: 0, itemName: '猫三联', occurDate: '2026-02-01', nextDate: '2027-02-01', closed: 0 };
  service.petInfoEntity = { findOneBy: jest.fn(async () => ({ id: 5, userId: 8 })) } as any;
  service.petHealthEntity = {
    save: jest.fn(async () => saved),
    find: jest.fn(async () => [
      saved,
      { id: 2, petId: 5, type: 0, itemName: '狂犬', occurDate: '2026-01-15', nextDate: '2027-01-15', closed: 0 },
      { id: 1, petId: 5, type: 0, itemName: '猫三联', occurDate: '2026-01-01', nextDate: '2026-01-22', closed: 0 },
    ]),
    update,
  } as any;
  service.messageService = { readBiz: jest.fn() } as any;
  await service.addRecord(8, { petId: 5, type: 0, itemName: '猫三联', occurDate: '2026-02-01', cycleDays: 365 });
  expect(update).toHaveBeenCalledWith([1], { closed: 1 });
  expect(update).toHaveBeenCalledTimes(1);
  expect(service.messageService.readBiz).toHaveBeenCalledWith(8, 'pet_health', 1);
});

test('medication plans validate dose times and course dates', () => {
  const service = new PetHealthService();
  const base = { type: 3, itemName: '处方药 A', occurDate: '2026-01-10' };
  const fields = service.recordFields({ ...base, doseTimes: ['21:00', '09:00', '09:00', '25:00'], endDate: '2026-01-16', dosage: '半片' });
  expect(fields.doseTimes).toBe('["09:00","21:00"]');
  expect(fields.dosage).toBe('半片');
  expect(fields.remind).toBe(1);
  expect(() => service.recordFields({ ...base, endDate: '2026-01-09' })).toThrow();
  expect(service.inCourse(fields as any, '2026-01-16')).toBe(true);
  expect(service.inCourse(fields as any, '2026-01-17')).toBe(false);
  expect(service.courseDays(fields as any)).toBe(7);
});

test('vet visits keep hospital, diagnosis and cost; name falls back to hospital', () => {
  const service = new PetHealthService();
  const fields = service.recordFields({ type: 4, occurDate: '2026-01-10', hospital: '城南动物医院', diagnosis: '年度体检', cost: '280.456', attachments: ['https://x/a.jpg'] });
  expect(fields).toMatchObject({ itemName: '城南动物医院', hospital: '城南动物医院', diagnosis: '年度体检', cost: 280.46, attachments: '["https://x/a.jpg"]' });
  expect(() => service.recordFields({ type: 4, cost: -1 })).toThrow();
});

test('weight range follows breed and skips growing pets', () => {
  const service = new PetHealthService();
  service.petConfig = require('../../src/modules/pet/config').default();
  const adult = { species: 0, breed: '布偶猫', birthday: '2020-01-01' } as any;
  expect(service.assessWeight(adult, 6)).toMatchObject({ status: 'normal', range: { min: 4.5, max: 9 } });
  expect(service.assessWeight(adult, 11).status).toBe('high');
  expect(service.assessWeight({ species: 0, breed: '', birthday: addDays(today(), -60) } as any, 1).range).toBeNull();
  expect(service.assessWeight({ species: 1, breed: '' } as any, 10).range).toBeNull();
});

test('weight analysis needs Plus and fits a linear trend', async () => {
  const service = new PetHealthService();
  service.memberService = { assertBenefit: jest.fn() } as any;
  service.petConfig = require('../../src/modules/pet/config').default();
  service.petInfoEntity = { findOneBy: jest.fn(async () => ({ id: 5, userId: 8, species: 0, breed: '英短', birthday: '2020-01-01' })) } as any;
  const d = (n: number) => addDays(today(), -n);
  service.petHealthEntity = {
    find: jest.fn(async () => [
      { occurDate: d(60), value: 5 },
      { occurDate: d(30), value: 5.3 },
      { occurDate: d(0), value: 5.6 },
    ]),
  } as any;
  const result: any = await service.weightAnalysis(8, 5);
  expect(service.memberService.assertBenefit).toHaveBeenCalledWith(8, 'weightAdvanced');
  expect(result.trend).toBe('up');
  expect(result.change30).toBeCloseTo(0.3, 2);
  expect(result.predicted).toBeCloseTo(5.9, 2);
});

test('deworming chain is keyed by internal/external rather than brand', () => {
  const service = new PetHealthService();
  expect(service.chainKey({ type: 1, itemName: '大宠爱', subType: '体外' }))
    .toBe(service.chainKey({ type: 1, itemName: '福来恩', subType: '体外' }));
});

test('future record dates are rejected', () => {
  const service = new PetHealthService();
  expect(() => service.recordFields({ type: 2, value: 4, occurDate: '2999-01-01' })).toThrow();
});

test('human age differs by species and is unavailable for fish', () => {
  expect(humanAge(0, 12)).toBe(15);
  expect(humanAge(0, 24)).toBe(24);
  expect(humanAge(1, 48, 30)).toBeGreaterThan(humanAge(1, 48, 5));
  expect(humanAge(5, 24)).toBeNull();
});
