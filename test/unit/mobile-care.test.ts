// Isolated business tests: no auto-route bootstrap, database, or network.
jest.mock('@cool-midway/core', () => ({
  CoolBaseEntity: class {},
  BaseController: class { ok(data: unknown) { return data; } fail(message: string) { throw new Error(message); } },
  CoolController: () => () => {},
}));
import { PlantCareService } from '../../src/modules/plant/service/care';
import { AppPetInfoController } from '../../src/modules/pet/controller/app/info';
import { AppPlantInfoController } from '../../src/modules/plant/controller/app/info';
import * as moment from 'moment';

function setup() {
  const service = new PlantCareService();
  const plants = { save: jest.fn(async data => ({ id: 17, ...data })), findOneBy: jest.fn() };
  const care = { save: jest.fn(), delete: jest.fn(), findOne: jest.fn() };
  service.plantInfoEntity = plants as any;
  service.plantCareEntity = care as any;
  service.plantSpeciesEntity = { createQueryBuilder: jest.fn() } as any;
  return { service, plants, care };
}

test('new archive without watering never fabricates a watering record', async () => {
  const { service, care } = setup();
  const result = await service.addPlant(8, { name: '大白', waterCycleDays: 6, id: 99, userId: 99 });
  expect(result.lastWaterDate).toBeNull();
  expect(result.nextWaterDate).toBe(moment().format('YYYY-MM-DD'));
  expect(result.userId).toBe(8);
  expect(result.id).toBe(17);
  expect(care.save).not.toHaveBeenCalled();
});

test('explicit cycle and actual last watering date are honored', async () => {
  const { service, care } = setup();
  const result = await service.addPlant(8, { name: '小绿', speciesName: '绿萝', waterCycleDays: 9, lastWaterDate: '2026-01-10' });
  expect(result.waterCycleDays).toBe(9);
  expect(result.nextWaterDate).toBe('2026-01-19');
  expect(care.save).toHaveBeenCalledWith(expect.objectContaining({ occurDate: '2026-01-10', userId: 8 }));
  expect(service.plantSpeciesEntity.createQueryBuilder).not.toHaveBeenCalled();
});

test.each([0, -1, 1.5, 366])('rejects invalid cycle %s before any write', async cycle => {
  const { service, plants } = setup();
  await expect(service.addPlant(8, { name: '小绿', waterCycleDays: cycle })).rejects.toThrow();
  expect(plants.save).not.toHaveBeenCalled();
});

test('repeated same-day watering does not create another record', async () => {
  const { service, plants, care } = setup();
  plants.findOneBy.mockResolvedValue({ id: 17, lastWaterDate: moment().format('YYYY-MM-DD'), nextWaterDate: '2026-12-31' });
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
  const controller = new AppPetInfoController();
  const save = jest.fn(async value => value);
  controller.ctx = { user: { id: 8 }, manager: { getRepository: () => ({ save }) } };
  await controller.addProfile({ id: 90, userId: 90, name: ' 咪咪 ', species: 0 });
  expect(save).toHaveBeenCalledWith(expect.objectContaining({ userId: 8, name: '咪咪' }));
  expect(save.mock.calls[0][0]).not.toHaveProperty('id');
});

test.each([AppPetInfoController, AppPlantInfoController])('profile update cannot write an unowned record', async Controller => {
  const controller = new Controller();
  const save = jest.fn(), findOneBy = jest.fn(async () => null);
  controller.ctx = { user: { id: 8 }, manager: { getRepository: () => ({ save, findOneBy }) } };
  await expect(controller.updateProfile({ id: 90, name: '小伙伴', species: 0, waterCycleDays: 6 })).rejects.toThrow();
  expect(findOneBy).toHaveBeenCalledWith({ id: 90, userId: 8 });
  expect(save).not.toHaveBeenCalled();
});
