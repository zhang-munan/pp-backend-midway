import { createHmac, timingSafeEqual } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, copyFile, stat } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { pDataPath } from '../../../comm/path';

const object = /^maoyu\/users\/\d+\/[a-f0-9-]{36}\.[a-z0-9]{2,5}(?:\.jpg)?$/;
const prefix = 'album://';
export const privatePath = (key: string) => {
  if (!object.test(key)) throw new Error('无效文件');
  return join(pDataPath(), 'album', key);
};
// 数据库只保存稳定引用，不保存有时效的访问凭证。
export function mediaRef(value: string) {
  if (typeof value !== 'string' || !value.includes('/app/user/album/media?'))
    return value;
  try {
    const u = new URL(value),
      key = u.searchParams.get('key');
    return key && object.test(key) ? prefix + key : value;
  } catch {
    return value;
  }
}
export async function storePrivate(
  storage: any,
  mode: any,
  path: string,
  key: string,
  mime: string
) {
  if (mode.mode === 'local') {
    const target = privatePath(key);
    await mkdir(dirname(target), { recursive: true });
    await copyFile(path, target);
  } else {
    const client = await storage.getMetaFileObj();
    if (!client?.put || !client?.signatureUrl || !client?.delete)
      throw new Error('云插件不支持私有文件');
    await client.put(key, path, {
      mime,
      headers: { 'x-oss-object-acl': 'private' },
    });
  }
  return prefix + key;
}
function sign(userId: number, expires: number, key: string, secret: string) {
  return createHmac('sha256', secret)
    .update(['album', userId, expires, key].join(':'))
    .digest('hex');
}
export function verifyMedia(q: any, secret: string) {
  const { key, mac } = q,
    userId = Number(q.uid),
    end = Number(q.end);
  if (
    typeof key !== 'string' ||
    !object.test(key) ||
    !Number.isSafeInteger(userId) ||
    userId <= 0 ||
    !(end > Date.now()) ||
    typeof mac !== 'string' ||
    !/^[a-f0-9]{64}$/.test(mac)
  )
    return 0;
  return timingSafeEqual(
    Buffer.from(mac),
    Buffer.from(sign(userId, end, key, secret))
  )
    ? userId
    : 0;
}
// 只对有权读取业务接口结果的用户签发，取文件时再次校验当前档案共享状态。
export function presentMedia(
  data: any,
  userId: number,
  secret: string,
  base: string,
  end = Date.now() + 3600000
) {
  if (typeof data === 'string' && data.startsWith(prefix)) {
    const key = data.slice(prefix.length);
    if (object.test(key))
      return (
        base +
        '/app/user/album/media?uid=' +
        userId +
        '&end=' +
        end +
        '&mac=' +
        sign(userId, end, key, secret) +
        '&key=' +
        key
      );
  }
  if (
    !data ||
    typeof data !== 'object' ||
    data instanceof Date ||
    Buffer.isBuffer(data)
  )
    return data;
  if (Array.isArray(data))
    return data.map(d => presentMedia(d, userId, secret, base, end));
  const out = { ...data };
  for (const field of Object.keys(out)) {
    if (
      field === 'attachments' &&
      typeof out[field] === 'string' &&
      out[field].includes(prefix)
    ) {
      try {
        out[field] = JSON.stringify(
          presentMedia(JSON.parse(out[field]), userId, secret, base, end)
        );
      } catch {
        /* 保留旧数据 */
      }
    } else out[field] = presentMedia(out[field], userId, secret, base, end);
  }
  return out;
}
export async function streamLocal(ctx: any, key: string, mime: string) {
  const path = privatePath(key);
  const { size } = await stat(path);
  const range = ctx.get('Range');
  let start = 0,
    end = size - 1;
  ctx.set('Accept-Ranges', 'bytes');
  ctx.set('X-Content-Type-Options', 'nosniff');
  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!m || (!m[1] && !m[2])) {
      ctx.status = 416;
      return;
    }
    start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
    if (m[1] && m[2]) end = Math.min(end, Number(m[2]));
    if (start > end) {
      ctx.status = 416;
      ctx.set('Content-Range', 'bytes */' + size);
      return;
    }
    ctx.status = 206;
    ctx.set('Content-Range', 'bytes ' + start + '-' + end + '/' + size);
  }
  ctx.type = mime;
  ctx.length = end - start + 1;
  ctx.body = createReadStream(path, { start, end });
}
