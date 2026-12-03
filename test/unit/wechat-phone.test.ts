jest.mock('@cool-midway/core', () => ({
  BaseService: class {},
  BaseController: class { ok(data: unknown) { return data; } },
  CoolBaseEntity: class {},
  CoolCommException: class extends Error {},
  CoolController: () => () => {},
  CoolUrlTag: () => () => {},
  CoolTag: () => () => {},
  TagTypes: { IGNORE_TOKEN: 'ignoreToken' },
}));
jest.mock('../../src/modules/plugin/service/info', () => ({ PluginService: class {} }));
jest.mock('../../src/modules/base/service/sys/login', () => ({ BaseSysLoginService: class {} }));
jest.mock('../../src/comm/utils', () => ({ Utils: class {} }));

import * as jwt from 'jsonwebtoken';
import { UserAccountService } from '../../src/modules/user/service/account';
import { UserLoginService } from '../../src/modules/user/service/login';
import { UserWxService } from '../../src/modules/user/service/wx';
import { UserMiddleware } from '../../src/modules/user/middleware/app';
import { AppUserLoginController } from '../../src/modules/user/controller/app/login';
import { addDaysTime, nowTime } from '../../src/comm/date';
import { UserInfoEntity } from '../../src/modules/user/entity/info';
import { UserWxEntity } from '../../src/modules/user/entity/wx';
import { UserAddressEntity } from '../../src/modules/user/entity/address';
import { AppUploadEntity } from '../../src/modules/user/entity/upload';
import { PetInfoEntity } from '../../src/modules/pet/entity/info';
import { PetHealthEntity } from '../../src/modules/pet/entity/health';
import { PetDoseLogEntity } from '../../src/modules/pet/entity/dose';
import { PlantInfoEntity } from '../../src/modules/plant/entity/info';
import { PlantCareEntity } from '../../src/modules/plant/entity/care';
import { AiConversationEntity } from '../../src/modules/ai/entity/conversation';
import { AiMessageEntity } from '../../src/modules/ai/entity/message';
import { AiUsageEntity } from '../../src/modules/ai/entity/usage';
import { MessageInfoEntity } from '../../src/modules/message/entity/info';
import { MessageSnoozeEntity } from '../../src/modules/message/entity/snooze';
import { MessageSettingEntity } from '../../src/modules/message/entity/setting';
import { MessageSubscribeEntity } from '../../src/modules/message/entity/subscribe';
import { MemberInfoEntity } from '../../src/modules/member/entity/info';
import { MemberLogEntity } from '../../src/modules/member/entity/log';
import { OrderInfoEntity } from '../../src/modules/order/entity/info';
import { MallOrderEntity } from '../../src/modules/mall/entity/order';
import { FeedbackInfoEntity } from '../../src/modules/feedback/entity/info';
import { FamilyMemberEntity } from '../../src/modules/family/entity/member';

const phone = '13800000000';
const identity = { phone, openid: 'mini-openid', unionid: 'wx-unionid' };
const clone = <T>(data: T): T => JSON.parse(JSON.stringify(data));

/** 内存事务保留数据库的唯一约束与回滚语义，不连接开发/生产数据库。 */
function setup(users: any[] = []) {
  const tables = new Map<any, any[]>();
  const rows = (entity: any) => {
    if (!tables.has(entity)) tables.set(entity, []);
    return tables.get(entity);
  };
  const seed = (entity: any, values: any[]) => tables.set(entity, clone(values));
  seed(UserInfoEntity, users.map(user => ({ status: 1, ...user })));
  const matches = (row: any, where: any) => typeof where === 'number'
    ? row.id === where
    : Object.entries(where).every(([key, value]: any) => row[key] === (value?._value ?? value));
  const unique = (entity: any, values: any[]) => {
    const constraints = entity === UserInfoEntity ? [['unionid'], ['phone']]
      : entity === MemberInfoEntity || entity === MessageSettingEntity ? [['userId']]
      : entity === MessageSubscribeEntity ? [['userId', 'templateKey']]
      : entity === AiUsageEntity ? [['userId', 'date', 'kind']] : [];
    for (const keys of constraints) {
      const seen = new Set();
      for (const row of values) {
        if (keys.some(key => row[key] == null)) continue;
        const key = JSON.stringify(keys.map(k => row[k]));
        if (seen.has(key)) throw new Error(`duplicate ${entity.name}:${keys}`);
        seen.add(key);
      }
    }
  };
  const manager: any = {
    findOneBy: async (entity: any, where: any) => clone(rows(entity).find(row => matches(row, where)) || null),
    findOne: async (entity: any, options: any) => manager.findOneBy(entity, options.where),
    find: async (entity: any, options: any) => clone(rows(entity).filter(row => matches(row, options.where))),
    update: jest.fn(async (entity: any, where: any, changes: any) => {
      const updated = rows(entity).map(row => matches(row, where) ? { ...row, ...changes } : row);
      unique(entity, updated);
      tables.set(entity, updated);
    }),
    delete: async (entity: any, where: any) => tables.set(entity, rows(entity).filter(row => !matches(row, where))),
    save: async (entity: any, data: any) => {
      const existing = rows(entity).find(row => data.id != null && row.id === data.id);
      const value = { ...(entity === UserInfoEntity ? { status: 1 } : {}), ...existing, ...data,
        id: existing?.id ?? Math.max(0, ...rows(entity).map(row => row.id)) + 1 };
      const updated = [...rows(entity).filter(row => row.id !== value.id), value];
      unique(entity, updated);
      tables.set(entity, updated);
      return clone(value);
    },
    transaction: async (run: any) => {
      const backup = new Map([...tables].map(([entity, data]) => [entity, clone(data)]));
      try { return await run(manager); } catch (error) {
        tables.clear();
        for (const [entity, data] of backup) tables.set(entity, data);
        throw error;
      }
    },
  };
  const repository: any = {
    manager,
    findOneBy: (where: any) => manager.findOneBy(UserInfoEntity, where),
    save: (data: any) => manager.save(UserInfoEntity, data),
  };
  const account = new UserAccountService();
  account.userInfoEntity = repository;
  const login = new UserLoginService();
  login.userInfoEntity = repository;
  login.userAccountService = account;
  login.userWxEntity = {
    findOneBy: (where: any) => manager.findOneBy(UserWxEntity, where),
    save: (data: any) => manager.save(UserWxEntity, data),
  } as any;
  login.userWxService = { miniPhone: jest.fn(async () => identity), miniSession: jest.fn(async () => identity) } as any;
  login.jwtConfig = { secret: 'unit-test-only', expire: 3600, refreshExpire: 7200 };
  const tokenId = (token: any) => (jwt.verify(token.token, login.jwtConfig.secret) as any).id;
  return { account, login, rows, seed, manager, tokenId, repository };
}

test('H5 验证码账号先存在时，小程序授权使用同一个 userId', async () => {
  const state = setup([{ id: 7, phone, unionid: phone, nickName: '已有昵称' }]);
  state.seed(PetInfoEntity, [{ id: 1, userId: 7, name: '原有宠物' }]);
  const token = await state.login.miniPhone('login-code', undefined, undefined, undefined, 'phone-code');
  expect(state.tokenId(token)).toBe(7);
  expect(state.login.userWxService.miniPhone).toHaveBeenCalledWith('login-code', undefined, undefined, 'phone-code');
  expect(state.rows(UserInfoEntity)).toHaveLength(1);
  expect(state.rows(UserInfoEntity)[0]).toMatchObject({ id: 7, phone, unionid: identity.unionid, nickName: '已有昵称' });
  expect(state.rows(PetInfoEntity)[0].userId).toBe(7);
});

test('小程序先登录，再使用 H5 手机验证码时仍返回同一个账号', async () => {
  const state = setup();
  const mini = await state.login.miniPhone('login-code', undefined, undefined, undefined, 'phone-code');
  state.login.userSmsService = { checkCode: jest.fn(async () => true) } as any;
  const h5 = await state.login.phoneVerifyCode(phone, '123456');
  expect(state.tokenId(h5)).toBe(state.tokenId(mini));
  expect(state.rows(UserInfoEntity)).toHaveLength(1);
});

const businessEntities = [PetInfoEntity, PetHealthEntity, PetDoseLogEntity, PlantInfoEntity,
  PlantCareEntity, AiConversationEntity, AiMessageEntity, MessageInfoEntity, MessageSnoozeEntity,
  MemberLogEntity, OrderInfoEntity, MallOrderEntity, FeedbackInfoEntity, UserAddressEntity];

test('旧静默账号与 H5 账号合并后，两端档案、订单、消息和会话完整归入手机号账号', async () => {
  const state = setup([
    { id: 7, phone, unionid: phone, nickName: 'H5昵称' },
    { id: 9, unionid: identity.unionid, nickName: '小程序昵称', avatarUrl: 'mini.png' },
  ]);
  for (const entity of businessEntities) state.seed(entity, [{ id: 1, userId: 7 }, { id: 2, userId: 9 }]);
  const upload = { id: 1, userId: 9, objectKey: 'maoyu/users/9/avatar.png', url: 'https://files.example/maoyu/users/9/avatar.png' };
  state.seed(AppUploadEntity, [upload]);
  state.seed(UserWxEntity, [{ id: 1, openid: identity.openid, unionid: identity.unionid }]);
  state.seed(FamilyMemberEntity, [{ id: 1, ownerId: 9, memberUserId: 20 }, { id: 2, ownerId: 21, memberUserId: 9 }]);
  const result = await state.account.loginMiniPhone(identity);
  expect(result).toMatchObject({ id: 7, phone, unionid: identity.unionid, nickName: 'H5昵称', avatarUrl: 'mini.png' });
  for (const entity of businessEntities) expect(state.rows(entity).map(row => row.userId)).toEqual([7, 7]);
  expect(state.rows(AppUploadEntity)).toEqual([{ ...upload, userId: 7 }]);
  expect(state.rows(FamilyMemberEntity)).toEqual([{ id: 1, ownerId: 7, memberUserId: 20 }, { id: 2, ownerId: 21, memberUserId: 7 }]);
  expect(state.rows(UserInfoEntity).find(row => row.id === 9)).toMatchObject({ phone: null, unionid: null, status: 2 });
  expect((await state.account.loginMiniPhone(identity)).id).toBe(7);
});

test('已有小程序账号且无 H5 账号时绑定手机号，不创建重复账号', async () => {
  const state = setup([{ id: 9, unionid: identity.unionid, nickName: '我的昵称' }]);
  const user = await state.account.loginMiniPhone(identity);
  expect(user).toMatchObject({ id: 9, phone, nickName: '我的昵称' });
  expect(state.rows(UserInfoEntity)).toHaveLength(1);
});

test('会员剩余时长、终身权益、订阅次数和 AI 用量合并，处理组合唯一索引', async () => {
  const state = setup([{ id: 7, phone, unionid: phone }, { id: 9, unionid: identity.unionid }]);
  const now = nowTime();
  state.seed(MemberInfoEntity, [
    { id: 1, userId: 7, expireTime: addDaysTime(now, 10), isLifetime: 0, firstYearUsed: 0 },
    { id: 2, userId: 9, expireTime: addDaysTime(now, 20), isLifetime: 1, firstYearUsed: 1 },
  ]);
  state.seed(MessageSubscribeEntity, [
    { id: 1, userId: 7, templateKey: 'care', remainCount: 2 },
    { id: 2, userId: 9, templateKey: 'care', remainCount: 3 },
    { id: 3, userId: 9, templateKey: 'medication', remainCount: 1 },
  ]);
  state.seed(AiUsageEntity, [
    { id: 1, userId: 7, date: '2026-11-10', kind: 0, used: 2 },
    { id: 2, userId: 9, date: '2026-11-10', kind: 0, used: 3 },
  ]);
  state.seed(MessageSettingEntity, [{ id: 1, userId: 7, enabled: 0 }, { id: 2, userId: 9, enabled: 1 }]);
  await state.account.loginMiniPhone(identity);
  expect(state.rows(MemberInfoEntity)).toHaveLength(1);
  expect(state.rows(MemberInfoEntity)[0]).toMatchObject({ userId: 7, isLifetime: 1, firstYearUsed: 1 });
  expect(state.rows(MemberInfoEntity)[0].expireTime >= addDaysTime(now, 29)).toBe(true);
  expect(state.rows(MessageSubscribeEntity)).toEqual([
    { id: 1, userId: 7, templateKey: 'care', remainCount: 5 },
    { id: 3, userId: 7, templateKey: 'medication', remainCount: 1 },
  ]);
  expect(state.rows(AiUsageEntity)).toEqual([{ id: 1, userId: 7, date: '2026-11-10', kind: 0, used: 5 }]);
  expect(state.rows(MessageSettingEntity)).toEqual([{ id: 1, userId: 7, enabled: 0 }]);
});

test('多个微信身份归到同一个已验证手机号，后续微信及公众号登录保持主账号映射', async () => {
  const state = setup([{ id: 7, phone, unionid: 'canonical-wx' }, { id: 9, unionid: identity.unionid }]);
  state.seed(UserWxEntity, [
    { id: 1, openid: identity.openid, unionid: identity.unionid },
    { id: 2, openid: 'mp-openid', unionid: identity.unionid, type: 1 },
  ]);
  await state.account.loginMiniPhone(identity);
  expect(state.rows(UserWxEntity).every(row => row.unionid === 'canonical-wx')).toBe(true);
  expect(state.tokenId(await state.login.miniCode('next-code'))).toBe(7);
  const saved = await state.login.saveWxInfo({ openid: 'mp-openid', unionid: identity.unionid }, 1);
  expect(state.tokenId(await state.login.wxLoginToken(saved))).toBe(7);
  expect(state.rows(UserInfoEntity).filter(row => row.status === 1)).toHaveLength(1);
});

test('短信绑定手机号复用同一套合并逻辑', async () => {
  const state = setup([{ id: 7, phone, unionid: phone }, { id: 9, unionid: identity.unionid }]);
  state.login.userSmsService = { checkCode: jest.fn(async () => true) } as any;
  state.seed(PetInfoEntity, [{ id: 1, userId: 9 }]);
  expect(state.tokenId(await state.login.bindPhone(9, phone, '123456'))).toBe(7);
  expect(state.rows(PetInfoEntity)[0].userId).toBe(7);
});

test('合并中任意写入失败时，完整回滚账号身份和业务数据', async () => {
  const state = setup([{ id: 7, phone, unionid: phone }, { id: 9, unionid: identity.unionid }]);
  state.seed(PetInfoEntity, [{ id: 1, userId: 9 }]);
  const update = state.manager.update.getMockImplementation();
  state.manager.update.mockImplementation(async (entity: any, where: any, changes: any) => {
    if (entity === UserInfoEntity && where === 7) throw new Error('database unavailable');
    return update(entity, where, changes);
  });
  await expect(state.account.loginMiniPhone(identity)).rejects.toThrow('database unavailable');
  expect(state.rows(PetInfoEntity)).toEqual([{ id: 1, userId: 9 }]);
  expect(state.rows(UserInfoEntity)).toEqual([
    { status: 1, id: 7, phone, unionid: phone }, { status: 1, id: 9, unionid: identity.unionid },
  ]);
});

test.each([0, 2])('禁用/注销账号不能被手机号合并绕过（status=%s）', async status => {
  const state = setup([{ id: 7, phone, unionid: phone, status }]);
  await expect(state.account.loginMiniPhone(identity)).rejects.toThrow('账号已被禁用或注销');
});

test('无手机号的账号无法通过旧静默登录接口绕过授权', async () => {
  const state = setup([{ id: 9, unionid: identity.unionid }]);
  await expect(state.login.miniCode('code')).rejects.toThrow('请先授权微信手机号后登录');
  expect(state.rows(UserInfoEntity)).toHaveLength(1);
});

test('已合并账号的旧访问 token 和 refreshToken 均失效', async () => {
  const state = setup([{ id: 9, unionid: identity.unionid, status: 2 }]);
  const token = jwt.sign({ id: 9 }, state.login.jwtConfig.secret);
  const refresh = jwt.sign({ id: 9, isRefresh: true }, state.login.jwtConfig.secret);
  await expect(state.login.refreshToken(refresh)).rejects.toThrow('刷新token失败');
  const middleware = new UserMiddleware();
  middleware.prefix = '';
  middleware.jwtConfig = state.login.jwtConfig;
  middleware.userInfoEntity = state.repository;
  const ctx: any = { url: '/app/user/info/person', get: () => token };
  const next = jest.fn();
  await expect(middleware.resolve()(ctx, next)).rejects.toThrow('登录失效');
  expect(ctx.status).toBe(401);
  expect(next).not.toHaveBeenCalled();
});

test('控制器将独立的 phoneCode 传给登录与换绑服务', async () => {
  const controller = new AppUserLoginController();
  controller.ctx = { user: { id: 7 } };
  controller.userLoginService = { miniPhone: jest.fn(), bindMiniPhone: jest.fn() } as any;
  await controller.miniPhone({ code: 'login-code', phoneCode: 'phone-code' });
  expect(controller.userLoginService.miniPhone).toHaveBeenCalledWith('login-code', undefined, undefined, undefined, 'phone-code');
  await controller.bindMiniPhone({ code: 'login-code', phoneCode: 'phone-code' });
  expect(controller.userLoginService.bindMiniPhone).toHaveBeenCalledWith(7, 'login-code', undefined, undefined, undefined, 'phone-code');
});

function wechat(body: any) {
  const service = new UserWxService();
  const postJson = jest.fn(async () => ({ toObject: () => body }));
  service.getMiniApp = jest.fn(async () => ({ getClient: () => ({ postJson }) }));
  service.miniSession = jest.fn(async () => ({ openid: identity.openid, unionid: identity.unionid }));
  return { service, postJson };
}

test('用手机号授权 code 请求微信服务端，使用无区号手机号与 H5 匹配', async () => {
  const { service, postJson } = wechat({ errcode: 0, phone_info: { purePhoneNumber: phone, phoneNumber: `+86${phone}`, countryCode: '86' } });
  await expect(service.miniPhone('login-code', undefined, undefined, 'phone-code')).resolves.toEqual(identity);
  expect(service.miniSession).toHaveBeenCalledWith('login-code');
  expect(postJson).toHaveBeenCalledWith('/wxa/business/getuserphonenumber', { code: 'phone-code' });
});

test.each([
  [{ errcode: 40029, errmsg: 'invalid code' }, 'invalid code'],
  [{ errcode: 0, errmsg: 'ok' }, '手机号授权已失效'],
  [{ phone_info: { purePhoneNumber: '123', countryCode: 86 } }, '未获取到有效手机号'],
  [{ phone_info: { purePhoneNumber: '13800000000', countryCode: 1 } }, '请使用中国大陆手机号'],
])('微信凭证无效或手机号无效时停止登录', async (body, message) => {
  const { service } = wechat(body);
  await expect(service.miniPhone('login-code', undefined, undefined, 'phone-code')).rejects.toThrow(message);
});

test('缺失手机号授权时不调用微信接口；登录 code 无效时不消耗手机号 code', async () => {
  const { service, postJson } = wechat({});
  await expect(service.miniPhone('login-code')).rejects.toThrow('请先授权微信手机号');
  expect(service.miniSession).not.toHaveBeenCalled();
  service.miniSession = jest.fn(async () => ({ errcode: 40029 }));
  await expect(service.miniPhone('bad-login', undefined, undefined, 'phone-code')).rejects.toThrow('获取手机号失败');
  expect(postJson).not.toHaveBeenCalled();
});
