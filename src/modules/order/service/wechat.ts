import { CoolCommException } from '@cool-midway/core';
import {
  createDecipheriv,
  createPrivateKey,
  createPublicKey,
  X509Certificate,
} from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join } from 'node:path';

/**
 * pay-wx 1.0.3 从 publicKey 里的商户证书提取序列号。
 * 插件会删除动态配置的三个文件字段，不能直接传入共享配置。
 */
export async function wechatPayConfig(config: any) {
  const options = { ...config };
  const { publicKey, privateKey } = options;
  if (options.verifyPublicKey === '回调验签如果是公钥模式必填') {
    delete options.verifyPublicKey;
  }
  if (
    options.serial_no ||
    !isAbsolute(publicKey || '') ||
    !isAbsolute(privateKey || '')
  ) {
    return options;
  }

  // 兼容把微信支付公钥填到商户证书栏的旧配置。只认商户私钥同目录的标准证书。
  const pem = await readFile(publicKey, 'utf8');
  const legacy =
    basename(publicKey) === 'pub_key.pem' &&
    pem.trimStart().startsWith('-----BEGIN PUBLIC KEY-----');
  if (legacy) {
    options.publicKey = join(dirname(privateKey), 'apiclient_cert.pem');
    options.verifyPublicKey ||= publicKey;
  }
  const cert = new X509Certificate(
    legacy ? await readFile(options.publicKey) : pem
  );
  const key = createPrivateKey(await readFile(privateKey));
  if (!cert.checkPrivateKey(key)) throw new Error('商户证书与私钥不匹配');
  if (legacy && options.verifyPublicKey === publicKey) {
    const platform = createPublicKey(pem);
    if (
      platform.asymmetricKeyType !== 'rsa' ||
      platform.equals(cert.publicKey)
    ) {
      throw new Error('微信支付公钥配置错误');
    }
  }
  const cn = cert.toLegacyObject().subject.CN;
  if (
    typeof cn === 'string' &&
    /^\d{10}$/.test(cn) &&
    cn !== String(options.mchid)
  ) {
    throw new Error('商户证书与商户号不匹配');
  }
  if (
    Date.now() < Date.parse(cert.validFrom) ||
    Date.now() > Date.parse(cert.validTo)
  ) {
    throw new Error('商户证书不在有效期内');
  }
  return options;
}

export async function wechatPayClient(plugin: any, config?: any) {
  try {
    const options = await wechatPayConfig(config ?? (await plugin.getConfig()));
    return await plugin.getInstance(options);
  } catch (err) {
    // 避免把 SDK 异常、文件路径和密钥材料暴露给小程序。
    throw new CoolCommException('微信支付配置异常，请联系管理员');
  }
}

/** 旧版插件返回解密后的通知，pay-wx 1.0.3 仅返回验签布尔值。 */
export async function wechatNotification(plugin: any, ctx: any, config: any) {
  const raw = ctx.request?.rawBody;
  const body = Buffer.isBuffer(raw) ? raw.toString('utf8') : raw;
  const verified = await plugin.signVerify(
    body ? { headers: ctx.headers, request: { body } } : ctx,
    await wechatPayConfig(config)
  );
  if (!verified) return null;
  if (typeof verified === 'object') return verified;
  if (verified !== true || !body) return null;

  // 只解密已经验签的原文，必须通过 GCM 标签验证后才能入账。
  const { resource } = JSON.parse(body);
  if (resource?.algorithm !== 'AEAD_AES_256_GCM') return null;
  const encrypted = Buffer.from(resource.ciphertext, 'base64');
  if (encrypted.length <= 16) return null;
  const decipher = createDecipheriv(
    'aes-256-gcm',
    Buffer.from(config.key),
    resource.nonce
  );
  decipher.setAuthTag(encrypted.subarray(-16));
  decipher.setAAD(Buffer.from(resource.associated_data || ''));
  const plaintext = Buffer.concat([
    decipher.update(encrypted.subarray(0, -16)),
    decipher.final(),
  ]);
  const data = JSON.parse(plaintext.toString('utf8'));
  if (
    data.mchid !== config.mchid ||
    (data.appid && data.appid !== config.appid)
  ) {
    return null;
  }
  return data;
}
