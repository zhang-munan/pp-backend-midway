jest.mock('@cool-midway/core', () => ({
  CoolBaseEntity: class {},
  BaseService: class {},
  CoolCommException: class extends Error {},
}));
jest.mock('../../src/modules/plugin/service/info', () => ({ PluginService: class {} }));
jest.mock('../../src/modules/user/service/wx', () => ({ UserWxService: class {} }));
import * as moment from 'moment';
import { ReminderService } from '../../src/modules/message/service/reminder';
import { WxNotifyService } from '../../src/modules/message/service/notify';
import { PUSH_CHANNEL, PUSH_STATUS } from '../../src/modules/message/service/info';
import { addDays } from '../../src/comm/date';

const DATE = '2026-10-22';

function queryBuilder(rows: any[]) {
  const qb: any = {};
  for (const method of ['innerJoin', 'select', 'where', 'andWhere']) qb[method] = () => qb;
  qb.getRawMany = async () => rows;
  qb.getMany = async () => rows;
  return qb;
}

function setting(patch: any = {}) {
  return {
    enabled: 1,
    remindTime: '09:00',
    water: 1,
    fertilize: 1,
    vaccine: 1,
    deworm: 1,
    medication: 1,
    advanceDays: 7,
    ...patch,
  } as any;
}

function reminder({ health = [], plants = [], taken = [], settings = new Map(), snoozed = new Set<number>(), existing = new Set<string>() }: any) {
  const service = new ReminderService();
  const created: any[] = [];
  const pushes: any[] = [];
  let nextId = 1;
  service.petHealthEntity = { createQueryBuilder: () => queryBuilder(health) } as any;
  service.plantInfoEntity = { createQueryBuilder: () => queryBuilder(plants) } as any;
  service.petDoseLogEntity = { find: async () => taken } as any;
  service.logger = { warn: jest.fn() } as any;
  service.messageService = {
    settingsMap: async () => settings,
    defaultSetting: () => setting(),
    snoozedIds: async () => snoozed,
    create: async (draft: any) => {
      if (existing.has(draft.dedupeKey)) return null;
      existing.add(draft.dedupeKey);
      const message = { id: nextId++, ...draft };
      created.push(message);
      return message;
    },
    updatePush: jest.fn(),
  } as any;
  service.wxNotifyService = {
    push: jest.fn(async (userId: number, payload: any) => {
      pushes.push({ userId, ...payload });
      return { status: PUSH_STATUS.SENT, channel: PUSH_CHANNEL.MINI };
    }),
  } as any;
  return { service, created, pushes };
}

const at = (time: string) => moment(`${DATE} ${time}`, 'YYYY-MM-DD HH:mm');

test('vaccine reminders fire on the advance day, the due day and weekly when overdue', async () => {
  const pick = () => setting();
  const row = (id: number, nextDate: string) => ({ id, userId: 1, petId: 5, type: 0, itemName: '猫三联', nextDate, petName: '咪咪' });
  const { service } = reminder({
    health: [row(1, addDays(DATE, 7)), row(2, DATE), row(3, addDays(DATE, -7)), row(4, addDays(DATE, 5)), row(5, addDays(DATE, -3))],
  });
  const items = await service.healthItems(DATE, pick);
  expect(items.map(i => i.draft.bizId)).toEqual([1, 2, 3]);
  expect(items[0].draft.title).toBe('咪咪疫苗还有7天');
  expect(items[1].draft.title).toBe('今天该给咪咪打疫苗啦');
  expect(items[2].draft.title).toBe('咪咪疫苗已逾期7天');
});

test('disabled categories and snoozed records are skipped', async () => {
  const { service } = reminder({
    health: [
      { id: 1, userId: 1, petId: 5, type: 1, itemName: '体内驱虫', nextDate: DATE, petName: '咪咪' },
      { id: 2, userId: 2, petId: 6, type: 1, itemName: '体内驱虫', nextDate: DATE, petName: '旺财' },
    ],
    snoozed: new Set([2]),
  });
  const items = await service.healthItems(DATE, userId => setting(userId === 1 ? { deworm: 0 } : {}));
  expect(items).toEqual([]);
});

test('watering repeats daily when overdue; fertilizing repeats every 7 days', async () => {
  const plants = [
    { id: 1, userId: 1, name: '大白', nextWaterDate: addDays(DATE, -2), fertilizeCycleDays: 0, status: 0 },
    { id: 2, userId: 1, name: '小绿', nextWaterDate: addDays(DATE, 3), fertilizeCycleDays: 30, lastFertilizeDate: addDays(DATE, -37), status: 0 },
    { id: 3, userId: 1, name: '阿福', nextWaterDate: addDays(DATE, 3), fertilizeCycleDays: 30, lastFertilizeDate: addDays(DATE, -33), status: 0 },
  ];
  const { service } = reminder({ plants });
  const items = await service.plantItems(DATE, () => setting());
  expect(items.map(i => `${i.draft.category}:${i.draft.bizId}`)).toEqual(['water:1', 'fertilize:2']);
  expect(items[0].draft.title).toBe('大白已经2天没浇水了');
});

test('daily run waits for each user remind time and pushes one summary per user', async () => {
  const plants = [
    { id: 1, userId: 1, name: '大白', nextWaterDate: DATE, fertilizeCycleDays: 0, status: 0 },
    { id: 2, userId: 1, name: '小绿', nextWaterDate: DATE, fertilizeCycleDays: 0, status: 0 },
    { id: 3, userId: 2, name: '阿福', nextWaterDate: DATE, fertilizeCycleDays: 0, status: 0 },
  ];
  const settings = new Map([[2, setting({ remindTime: '20:00' })]]);
  const { service, created, pushes } = reminder({ plants, settings });
  expect(await service.runDaily(at('09:15'))).toBe(2);
  expect(created.map(m => m.userId)).toEqual([1, 1]);
  expect(pushes).toHaveLength(1);
  expect(pushes[0]).toMatchObject({ userId: 1, title: '今天有2项照顾待办', content: '大白、小绿', page: '/package-user/notifications' });
});

test('plant-specific times override account defaults and overdue reminders can be disabled', async () => {
  const plants = [
    { id: 1, userId: 1, name: '大白', nextWaterDate: DATE, waterRemindTime: '14:30', waterOverdueRemind: 0 },
    { id: 2, userId: 1, name: '小绿', nextWaterDate: addDays(DATE, -1), waterOverdueRemind: 0 },
    { id: 3, userId: 1, name: '阿福', nextWaterDate: DATE },
  ];
  const { service, created } = reminder({ plants });
  expect(await service.runDaily(at('09:00'))).toBe(1);
  expect(created.map(m => m.bizId)).toEqual([3]);
  expect(await service.runDaily(at('14:30'))).toBe(1);
  expect(created.map(m => m.bizId)).toEqual([3, 1]);
});

test('re-running the daily job does not remind twice', async () => {
  const plants = [{ id: 1, userId: 1, name: '大白', nextWaterDate: DATE, fertilizeCycleDays: 0, status: 0 }];
  const existing = new Set<string>();
  const first = reminder({ plants, existing });
  await first.service.runDaily(at('09:00'));
  const second = reminder({ plants, existing });
  expect(await second.service.runDaily(at('09:15'))).toBe(0);
  expect(second.pushes).toHaveLength(0);
});

test('medication reminders fire per dose inside the catch-up window', async () => {
  const health = [{ id: 9, userId: 1, petId: 5, itemName: '阿莫西林', value: 0.5, unit: '片', doseTimes: '["08:00","12:30","20:00"]', petName: '咪咪' }];
  const { service, created, pushes } = reminder({ health });
  expect(await service.runMedication(at('12:45'))).toBe(1);
  expect(created[0]).toMatchObject({ dedupeKey: `med:9:${DATE}:12:30`, content: '阿莫西林 0.5片 · 12:30' });
  expect(pushes[0]).toMatchObject({ templateKey: 'medication', time: `${DATE} 12:30` });
});

test('a dose already marked as taken is not reminded', async () => {
  const health = [{ id: 9, userId: 1, petId: 5, itemName: '处方药 A', dosage: '半片', doseTimes: '["08:00","12:30"]', petName: '咪咪' }];
  const { service, created } = reminder({ health, taken: [{ healthId: 9, doseTime: '12:30' }] });
  expect(await service.runMedication(at('12:40'))).toBe(0);
  expect(created).toHaveLength(0);
  const other = reminder({ health });
  await other.service.runMedication(at('12:40'));
  expect(other.created[0].content).toBe('处方药 A 半片 · 12:30');
});

function notifier({ officialOpenid = null as string | null, remain = 0, sendMini = jest.fn(), sendOfficial = jest.fn() } = {}) {
  const service = new WxNotifyService();
  let count = remain;
  service.config = {
    templates: {
      mini: { care: { id: 'MINI', fields: { thing1: 'title', date2: 'date' } } },
      official: { care: { id: 'MP', fields: { thing1: 'title' } } },
    },
  };
  service.messageSettingEntity = { findOneBy: async () => null } as any;
  service.messageSubscribeEntity = {
    createQueryBuilder: () => {
      const qb: any = { update: () => qb, set: () => qb, where: () => qb };
      qb.execute = async () => (count > 0 ? (count--, { affected: 1 }) : { affected: 0 });
      return qb;
    },
    update: jest.fn(),
  } as any;
  service.officialOpenid = async () => officialOpenid;
  service.userWxService = { getOpenid: async () => 'mini-openid' } as any;
  service.sendMini = sendMini as any;
  service.sendOfficial = sendOfficial as any;
  return { service, remaining: () => count };
}

test('the service account is preferred and does not consume subscriptions', async () => {
  const { service, remaining } = notifier({ officialOpenid: 'oa', remain: 1 });
  expect(await service.push(1, { templateKey: 'care', title: '该浇水啦' })).toEqual({ status: PUSH_STATUS.SENT, channel: PUSH_CHANNEL.OFFICIAL });
  expect(remaining()).toBe(1);
});

test('without subscriptions the push is recorded as unauthorized', async () => {
  const sendMini = jest.fn();
  const { service } = notifier({ sendMini });
  expect(await service.push(1, { templateKey: 'care', title: '该浇水啦' })).toMatchObject({ status: PUSH_STATUS.NO_AUTH });
  expect(sendMini).not.toHaveBeenCalled();
});

test('a failed service account push falls back to a subscription message', async () => {
  const sendOfficial = jest.fn(async () => { throw new Error('43004: require subscribe'); });
  const sendMini = jest.fn();
  const { service, remaining } = notifier({ officialOpenid: 'oa', remain: 2, sendOfficial, sendMini });
  expect(await service.push(1, { templateKey: 'care', title: '该浇水啦' })).toEqual({ status: PUSH_STATUS.SENT, channel: PUSH_CHANNEL.MINI });
  expect(remaining()).toBe(1);
});

test('template values respect WeChat length and date formats', () => {
  const service = new WxNotifyService();
  const data = service.buildData(
    { thing1: 'title', date2: 'date', time3: 'time', phrase4: 'name' },
    { templateKey: 'care', title: '这是一个超过二十个字的非常非常长的提醒标题内容', date: '2026-10-22', time: '2026-10-22 08:30', name: '大白小可爱呀' }
  );
  expect(Array.from(data.thing1.value)).toHaveLength(20);
  expect(data.date2.value).toBe('2026年10月22日');
  expect(data.time3.value).toBe('2026年10月22日 08:30');
  expect(Array.from(data.phrase4.value)).toHaveLength(5);
});
