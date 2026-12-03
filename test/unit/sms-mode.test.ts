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
jest.mock('../../src/modules/user/middleware/app', () => ({ UserMiddleware: class {} }));
jest.mock('../../src/modules/user/service/wx', () => ({ UserWxService: class {} }));
jest.mock('../../src/modules/base/service/sys/login', () => ({ BaseSysLoginService: class {} }));
jest.mock('../../src/modules/plugin/service/info', () => ({ PluginService: class {} }));

import userConfig from '../../src/modules/user/config';
import { UserSmsService } from '../../src/modules/user/service/sms';
import { UserLoginService } from '../../src/modules/user/service/login';
import { AppUserLoginController } from '../../src/modules/user/controller/app/login';

const phone = '13800000000';
const originalMode = process.env.SMS_USE_REAL_CODE;
afterEach(() => {
  if (originalMode === undefined) delete process.env.SMS_USE_REAL_CODE;
  else process.env.SMS_USE_REAL_CODE = originalMode;
});

function createSms(useRealCode: boolean) {
  const service = new UserSmsService();
  service.config = { useRealCode };
  service.midwayCache = {
    get: jest.fn(async () => undefined),
    set: jest.fn(async () => {}),
    del: jest.fn(async () => {}),
  } as any;
  service.logger = { info: jest.fn() } as any;
  return service;
}

function createLogin(sms: UserSmsService) {
  const service = new UserLoginService();
  service.userSmsService = sms;
  service.baseSysLoginService = { captchaCheck: jest.fn(async () => true) } as any;
  service.phone = jest.fn(async () => ({ token: 'test-token' })) as any;
  return service;
}

test.each([
  ['False', false], ['false', false], [' FALSE ', false],
  ['True', true], ['true', true], [undefined, true], ['', true], ['invalid', true],
])('SMS_USE_REAL_CODE=%s selects useRealCode=%s', (value, expected) => {
  if (value === undefined) delete process.env.SMS_USE_REAL_CODE;
  else process.env.SMS_USE_REAL_CODE = value;
  expect((userConfig() as any).sms.useRealCode).toBe(expected);
});

test('fixed mode accepts exactly 9999 without reading or consuming a cached code', async () => {
  const service = createSms(false);
  await expect(service.checkCode(phone, '9999')).resolves.toBe(true);
  await expect(service.checkCode(phone, '9999')).resolves.toBe(true);
  expect(service.midwayCache.get).not.toHaveBeenCalled();
  expect(service.midwayCache.del).not.toHaveBeenCalled();
  for (const code of ['', '1234', '123456', '99999']) {
    await expect(service.checkCode(phone, code)).rejects.toThrow('验证码错误');
  }
  await expect(service.checkCode('invalid', '9999')).rejects.toThrow('手机号格式不正确');
});

test('fixed mode skips SMS generation, rate limits, cache writes and logs', async () => {
  const sms = createSms(false);
  await sms.sendSms(phone);
  expect(sms.midwayCache.get).not.toHaveBeenCalled();
  expect(sms.midwayCache.set).not.toHaveBeenCalled();
  expect(sms.logger.info).not.toHaveBeenCalled();
  await expect(sms.sendSms('invalid')).rejects.toThrow('手机号格式不正确');
});

test('fixed mode bypasses the sending endpoint before image captcha and SMS calls', async () => {
  const sms = createSms(false);
  const send = jest.spyOn(sms, 'sendSms');
  const login = createLogin(sms);
  await login.smsCode(phone, undefined, undefined);
  expect(login.baseSysLoginService.captchaCheck).not.toHaveBeenCalled();
  expect(send).not.toHaveBeenCalled();
  await expect(login.smsCode('invalid', undefined, undefined)).rejects.toThrow('请输入正确的手机号');
});

test('fixed mode logs in with 9999 through the normal account/token flow', async () => {
  const login = createLogin(createSms(false));
  await expect(login.phoneVerifyCode(phone, '9999')).resolves.toEqual({ token: 'test-token' });
  expect(login.phone).toHaveBeenCalledWith(phone, undefined);
  await expect(login.phoneVerifyCode(phone, '1234')).rejects.toThrow('验证码错误');
  expect(login.phone).toHaveBeenCalledTimes(1);
});

test('real mode rejects fixed, missing, wrong and already consumed codes', async () => {
  const sms = createSms(true);
  await expect(sms.checkCode(phone, '9999')).rejects.toThrow('验证码错误或已过期');
  (sms.midwayCache.get as jest.Mock).mockResolvedValueOnce('123456');
  await expect(sms.checkCode(phone, '654321')).rejects.toThrow('验证码错误或已过期');
  expect(sms.midwayCache.del).not.toHaveBeenCalled();
  (sms.midwayCache.get as jest.Mock).mockResolvedValueOnce('123456');
  await expect(sms.checkCode(phone, '123456')).resolves.toBe(true);
  expect(sms.midwayCache.del).toHaveBeenCalledWith(`sms:code:${phone}`);
  await expect(sms.checkCode(phone, '123456')).rejects.toThrow('验证码错误或已过期');
});

test('changing to real mode immediately stops accepting the fixed code', async () => {
  const sms = createSms(false);
  const login = createLogin(sms);
  await login.phoneVerifyCode(phone, '9999');
  sms.config.useRealCode = true;
  await expect(login.phoneVerifyCode(phone, '9999')).rejects.toThrow('验证码错误或已过期');
  expect(login.phone).toHaveBeenCalledTimes(1);
});

test('real mode preserves image captcha validation before generating an SMS code', async () => {
  const sms = createSms(true);
  const login = createLogin(sms);
  (login.baseSysLoginService.captchaCheck as jest.Mock).mockResolvedValueOnce(false);
  await expect(login.smsCode(phone, 'test-image', 'wrong')).rejects.toThrow('图片验证码错误');
  expect(sms.midwayCache.set).not.toHaveBeenCalled();
  await login.smsCode(phone, 'test-image', 'right');
  expect(sms.midwayCache.set).toHaveBeenCalledWith(`sms:code:${phone}`, expect.stringMatching(/^\d{6}$/), expect.any(Number));
});

test.each([false, true])('public config exposes only the server mode (%s)', async useRealCode => {
  const controller = new AppUserLoginController();
  controller.userSmsService = createSms(useRealCode);
  expect(await controller.smsConfig()).toEqual({ useRealCode });
});
