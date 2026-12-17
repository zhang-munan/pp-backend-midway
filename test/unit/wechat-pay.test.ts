jest.mock('@cool-midway/core', () => ({
  CoolCommException: class extends Error {},
}));
import { execFileSync } from 'node:child_process';
import { createCipheriv, generateKeyPairSync, randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  wechatNotification,
  wechatPayClient,
  wechatPayConfig,
} from '../../src/modules/order/service/wechat';

const dir = mkdtempSync(join(tmpdir(), 'maoyu-pay-'));
const certificate = join(dir, 'apiclient_cert.pem');
const config = {
  mchid: '1234567890',
  appid: 'wx-test',
  privateKey: join(dir, 'apiclient_key.pem'),
  publicKey: join(dir, 'pub_key.pem'),
  verifyPublicKey: '回调验签如果是公钥模式必填',
  key: randomBytes(16).toString('hex'),
};

beforeAll(() => {
  execFileSync(
    'openssl',
    [
      'req',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-x509',
      '-days',
      '1',
      '-subj',
      '/CN=' + config.mchid,
      '-keyout',
      config.privateKey,
      '-out',
      certificate,
    ],
    { stdio: 'ignore' }
  );
  const { publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  writeFileSync(
    config.publicKey,
    publicKey.export({ type: 'spki', format: 'pem' })
  );
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

test('将旧配置中的微信支付公钥与商户证书分开，插件删除字段时不影响下次请求', async () => {
  const plugin = {
    getConfig: async () => config,
    getInstance: async options => {
      expect(options.publicKey).toBe(certificate);
      expect(options.verifyPublicKey).toBe(config.publicKey);
      delete options.privateKey;
      return 'ok';
    },
  };
  await expect(wechatPayClient(plugin)).resolves.toBe('ok');
  expect(config.privateKey).toBe(join(dir, 'apiclient_key.pem'));
  const explicit = {
    ...config,
    publicKey: certificate,
    verifyPublicKey: config.publicKey,
  };
  await expect(wechatPayConfig(explicit)).resolves.toEqual(explicit);
});

test('商户号不一致时不切换收款商户，也不向客户端暴露内部错误', async () => {
  const plugin = { getInstance: jest.fn() };
  await expect(
    wechatPayClient(plugin, { ...config, mchid: '9999999999' })
  ).rejects.toThrow('微信支付配置异常');
  expect(plugin.getInstance).not.toHaveBeenCalled();
  plugin.getInstance.mockRejectedValue(
    new Error('Could not convert certificate from PEM: invalid type')
  );
  await expect(wechatPayClient(plugin, config)).rejects.toThrow(
    '微信支付配置异常'
  );
});

function notification(tampered = false) {
  const nonce = '123456789012';
  const cipher = createCipheriv('aes-256-gcm', config.key, nonce);
  cipher.setAAD(Buffer.from('transaction'));
  const data = {
    mchid: config.mchid,
    appid: config.appid,
    trade_state: 'SUCCESS',
  };
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(data)),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
  if (tampered) encrypted[encrypted.length - 1] ^= 1;
  const resource = {
    algorithm: 'AEAD_AES_256_GCM',
    nonce,
    associated_data: 'transaction',
    ciphertext: encrypted.toString('base64'),
  };
  return {
    request: { rawBody: JSON.stringify({ resource }, null, 2) },
    headers: {},
  };
}

test('对原始通知验签，只有签名和 GCM 标签都通过才返回交易数据', async () => {
  const ctx = notification();
  const plugin = { signVerify: jest.fn().mockResolvedValue(true) };
  await expect(wechatNotification(plugin, ctx, config)).resolves.toMatchObject({
    trade_state: 'SUCCESS',
  });
  expect(plugin.signVerify.mock.calls[0][0].request.body).toBe(
    ctx.request.rawBody
  );
  await expect(
    wechatNotification(plugin, notification(true), config)
  ).rejects.toThrow();
  plugin.signVerify.mockResolvedValue(false);
  await expect(
    wechatNotification(plugin, notification(true), config)
  ).resolves.toBeNull();
});
