import * as fs from 'fs';
import * as path from 'path';
import { CoolCommException } from '@cool-midway/core';
import { pUploadPath } from './path';

export const PUBLIC_UPLOAD_PREFIX = '/maoyu/uploads';

const MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/**
 * 把用户上传后的图片地址转换成大模型可读取的形式。
 * 本地存储的文件模型服务访问不到，读取后转成 data URL；
 * 云存储地址必须位于 maoyu 目录下，直接交给模型服务拉取，后端不代为请求外部地址。
 */
export function toModelImage(url: string): string {
  if (typeof url !== 'string' || !url) {
    throw new CoolCommException('图片地址无效');
  }
  const localIndex = url.indexOf(`${PUBLIC_UPLOAD_PREFIX}/`);
  if (localIndex >= 0) {
    const relative = decodeURIComponent(
      url.slice(localIndex + PUBLIC_UPLOAD_PREFIX.length + 1).split(/[?#]/)[0]
    );
    const base = path.resolve(pUploadPath());
    const target = path.resolve(base, relative);
    if (!target.startsWith(base + path.sep)) {
      throw new CoolCommException('图片地址无效');
    }
    const mime = MIME[path.extname(target).toLowerCase()];
    if (!mime || !fs.existsSync(target)) {
      throw new CoolCommException('图片不存在或格式不支持');
    }
    if (fs.statSync(target).size > MAX_IMAGE_BYTES) {
      throw new CoolCommException('图片不能超过 5MB');
    }
    return `data:${mime};base64,${fs.readFileSync(target).toString('base64')}`;
  }
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch (e) {
    throw new CoolCommException('图片地址无效');
  }
  if (parsed.protocol !== 'https:' || !parsed.pathname.startsWith('/maoyu/')) {
    throw new CoolCommException('仅支持本小程序上传的图片');
  }
  return parsed.toString();
}
