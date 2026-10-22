// Isolated business tests: no auto-route bootstrap, database, or network.
jest.mock('@cool-midway/core', () => ({
  CoolBaseEntity: class {},
  BaseService: class {},
  CoolCommException: class extends Error {},
}));
import { CareDashboardService } from '../../src/modules/care/service/dashboard';
import { addDays, today } from '../../src/comm/date';

type Chain = { clauses: string[] };
type Handler = (chain: Chain, terminal: 'getCount' | 'getRawOne' | 'getRawMany') => any;

/** 记录查询条件的链式 QueryBuilder，终结方法交给 handler 按条件返回数据 */
function repo(handler: Handler, extra: Record<string, any> = {}) {
  return {
    createQueryBuilder: () => {
      const chain: Chain = { clauses: [] };
      const qb: any = {};
      for (const m of ['select', 'addSelect', 'where', 'andWhere', 'groupBy', 'addGroupBy']) {
        qb[m] = (clause: string) => {
          chain.clauses.push(String(clause));
          return qb;
        };
      }
      for (const t of ['getCount', 'getRawOne', 'getRawMany'] as const) {
        qb[t] = async () => handler(chain, t);
      }
      return qb;
    },
    ...extra,
  } as any;
}

const has = (chain: Chain, text: string) => chain.clauses.some(c => c.includes(text));

function build() {
  const now = today();
  const yesterday = addDays(now, -1);
  const service = new CareDashboardService();

  service.userInfoEntity = repo((chain, t) => {
    if (t === 'getRawMany') return [{ day: now, count: '2' }, { day: new Date(`${yesterday}T08:00:00`), count: 1 }];
    if (has(chain, 'EXISTS')) return 4;
    if (has(chain, 'createTime >=')) return 2;
    return 10;
  });
  service.petInfoEntity = repo(() => [{ day: now, count: 1 }], {
    count: async () => 5,
    metadata: { tableName: 'pet_info' },
  });
  service.plantInfoEntity = repo(() => [{ day: now, count: 2 }], {
    count: async () => 7,
    metadata: { tableName: 'plant_info' },
  });
  service.petHealthEntity = repo(() => [
    { day: now, userId: 1 },
    { day: now, userId: 2 },
  ]);
  service.plantCareEntity = repo(() => [
    { day: now, userId: 2 },
    { day: now, userId: 3 },
  ]);
  service.aiMessageEntity = repo(chain => {
    expect(chain.clauses).toContain('a.role = 0');
    return [
      { day: now, userId: '3' },
      { day: yesterday, userId: 1 },
    ];
  });
  service.orderInfoEntity = repo(
    (chain, t) => {
      if (t === 'getRawMany') {
        return has(chain, 'SUM')
          ? [{ day: now, amount: '1500' }]
          : [{ day: now, count: '1' }];
      }
      if (has(chain, 'DISTINCT')) return { count: '2' };
      if (has(chain, 'payTime >=')) return { amount: '1500', count: '1' };
      return { amount: '9800', count: '4' };
    },
    { countBy: async () => 1 }
  );
  service.memberInfoEntity = repo(() => 3);
  service.feedbackInfoEntity = { countBy: async () => 2 } as any;
  service.plantSpeciesEntity = { countBy: async () => 3 } as any;
  service.plantGuideEntity = { countBy: async () => 6 } as any;
  service.plantDiseaseEntity = { countBy: async () => 1 } as any;
  return { service, now, yesterday };
}

test('dashboard merges active users across records and AI questions per day', async () => {
  const { service, now, yesterday } = build();
  const res = await service.overview(7);

  expect(res.range).toEqual({ start: addDays(now, -6), end: now, days: 7 });
  expect(res.trend).toHaveLength(7);
  const todayRow = res.trend[6];
  const yesterdayRow = res.trend[5];
  expect(todayRow).toMatchObject({ date: now, newUsers: 2, active: 3, archives: 3, orders: 1, revenue: 1500 });
  expect(yesterdayRow).toMatchObject({ date: yesterday, newUsers: 1, active: 1, revenue: 0 });
  expect(res.users).toEqual({ total: 10, today: 2, active: 3 });
});

test('dashboard reports archive rate, revenue, member conversion and pending work', async () => {
  const { service } = build();
  const res = await service.overview(7);

  expect(res.archive).toEqual({ users: 4, rate: 40, pets: 5, plants: 7 });
  expect(res.revenue.total).toEqual({ amount: 9800, count: 4 });
  expect(res.revenue.today).toEqual({ amount: 1500, count: 1 });
  expect(res.member).toEqual({ active: 3, paidUsers: 2, rate: 20, activeRate: 30 });
  expect(res.pending).toEqual({ refund: 1, feedback: 2, review: 10 });
});

test('dashboard range is clamped between 7 and 90 days', async () => {
  const { service } = build();
  expect((await service.overview(3)).trend).toHaveLength(7);
  expect((await service.overview(500)).range.days).toBe(90);
  expect((await service.overview(undefined as any)).range.days).toBe(7);
});
