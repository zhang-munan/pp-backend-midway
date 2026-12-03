import { randomUUID } from 'node:crypto';
import { open } from 'node:fs/promises';
import { CoolCommException } from '@cool-midway/core';
import { ILogger, Inject, Logger, Provide } from '@midwayjs/core';
import { InjectEntityModel } from '@midwayjs/typeorm';
import { Repository } from 'typeorm';
import { PluginService } from '../../plugin/service/info';
import { UserInfoEntity } from '../entity/info';
import { AppUploadEntity } from '../entity/upload';

const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const PURPOSES = new Set(['avatar', 'pet', 'plant', 'health', 'ai', 'feedback']);
const IMAGE_SIGNATURES = [
  { ext: 'jpg', mime: 'image/jpeg', signature: Buffer.from([0xff, 0xd8, 0xff]) },
  { ext: 'png', mime: 'image/png', signature: Buffer.from('89504e470d0a1a0a', 'hex') },
  { ext: 'gif', mime: 'image/gif', signature: Buffer.from('GIF87a') },
  { ext: 'gif', mime: 'image/gif', signature: Buffer.from('GIF89a') },
  { ext: 'bmp', mime: 'image/bmp', signature: Buffer.from('BM') },
];

function detectImage(header: Buffer) {
  for (const { ext, mime, signature } of IMAGE_SIGNATURES) {
    if (header.subarray(0, signature.length).equals(signature)) return { ext, mime };
  }
  if (header.toString('ascii', 0, 4) === 'RIFF' && header.toString('ascii', 8, 12) === 'WEBP') {
    return { ext: 'webp', mime: 'image/webp' };
  }
  if (header.toString('ascii', 4, 8) === 'ftyp') {
    const brand = header.toString('ascii', 8, 12);
    if (brand === 'avif' || brand === 'avis') return { ext: 'avif', mime: 'image/avif' };
    if (['heic', 'heix', 'hevc', 'hevx'].includes(brand)) return { ext: 'heic', mime: 'image/heic' };
    if (brand === 'mif1' || brand === 'msf1') return { ext: 'heif', mime: 'image/heif' };
  }
  throw new CoolCommException('不支持此图片格式');
}

async function inspectImage(path: string) {
  const file = await open(path, 'r');
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size === 0) throw new CoolCommException('上传文件为空');
    if (stat.size > MAX_IMAGE_BYTES) throw new CoolCommException('单张图片不能超过 20MB');
    const header = Buffer.alloc(16);
    const { bytesRead } = await file.read(header, 0, header.length, 0);
    return { sizeBytes: stat.size, ...detectImage(header.subarray(0, bytesRead)) };
  } finally {
    await file.close();
  }
}

@Provide()
export class AppUploadService {
  @InjectEntityModel(AppUploadEntity)
  uploadEntity: Repository<AppUploadEntity>;

  @Inject()
  pluginService: PluginService;

  @Logger()
  logger: ILogger;

  async upload(userId: number, path: string, selectedPurpose?: unknown) {
    this.requireUser(userId);
    const { ext, mime, sizeBytes } = await inspectImage(path);
    const purpose = typeof selectedPurpose === 'string' && PURPOSES.has(selectedPurpose)
      ? selectedPurpose
      : 'general';
    const storage = await this.pluginService.getInstance('upload');
    if (typeof storage.uploadWithKey !== 'function') {
      throw new CoolCommException('当前存储插件不支持图片上传');
    }
    const mode = await storage.getMode();
    const objectKey = `maoyu/users/${userId}/${randomUUID()}.${ext}`;
    // 与按手机号合并账号共用用户行锁。先写入记录，保留可用于核查的对象键。
    const upload = await this.uploadEntity.manager.transaction(async manager => {
      const user = await manager.findOne(UserInfoEntity, {
        where: { id: userId, status: 1 },
        lock: { mode: 'pessimistic_write' },
      });
      if (!user) throw new CoolCommException('登录失效，请重新登录');
      return manager.save(AppUploadEntity, {
        userId,
        objectKey,
        sizeBytes,
        mimeType: mime,
        purpose,
        storage: mode.type || mode.mode,
        url: null,
      });
    });

    try {
      const storedUrl = await storage.uploadWithKey(path, objectKey);
      if (typeof storedUrl !== 'string' || !/^https?:\/\//i.test(storedUrl) || storedUrl.length > 500) {
        throw new Error('存储插件未返回有效地址');
      }
      // 对象存储的 SDK 可能返回 HTTP 地址，客户端需要 HTTPS 才能预览。
      const url = mode.mode === 'cloud' ? storedUrl.replace(/^http:\/\//i, 'https://') : storedUrl;
      const result = await this.uploadEntity.update(upload.id, { url });
      if (result.affected !== 1) throw new Error('文件记录未更新');
      return url;
    } catch (error) {
      // 云端可能已写入而响应丢失，保留未完成记录供存储核查，成功前不计入用量。
      this.logger.error('[app upload] failed for %s: %s', objectKey, error.message);
      throw new CoolCommException('图片上传失败，请重试');
    }
  }

  async usage(userId: number) {
    this.requireUser(userId);
    const result = await this.uploadEntity.createQueryBuilder('file')
      .select('COUNT(*)', 'fileCount')
      .addSelect('COALESCE(SUM(file.sizeBytes), 0)', 'usedBytes')
      .where('file.userId = :userId', { userId })
      .andWhere('file.url IS NOT NULL')
      .getRawOne<{ fileCount: string; usedBytes: string }>();
    return { fileCount: Number(result.fileCount), usedBytes: Number(result.usedBytes) };
  }

  /** 已通过上传接口入库的头像可以直接引用，无需再上传一份。 */
  async isOwnedUpload(userId: number, url: string) {
    const key = /\/(maoyu\/users\/\d+\/[a-f0-9-]+\.[a-z0-9]+)$/.exec(url)?.[1];
    if (!key) return false;
    const upload = await this.uploadEntity.findOneBy({ objectKey: key, userId, url });
    if (!upload) throw new CoolCommException('不能使用不属于当前账号的上传图片');
    return true;
  }

  private requireUser(userId: number) {
    if (!Number.isSafeInteger(userId) || userId <= 0) {
      throw new CoolCommException('请先登录');
    }
  }
}
