import { Job, IJob } from '@midwayjs/cron';
import { ILogger, Inject } from '@midwayjs/core';
import { InjectEntityModel } from '@midwayjs/typeorm';
import { Between, Repository } from 'typeorm';
import { unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { privatePath } from '../service/private_media';
import { pUploadPath } from '../../../comm/path';
import { MemberInfoEntity } from '../../member/entity/info';
import { OrderInfoEntity } from '../../order/entity/info';
import { MessageService } from '../../message/service/info';
import { PluginService } from '../../plugin/service/info';
import {
  DAY,
  MB,
  PACK_ORDER,
  pack,
  entitlement,
  baseAt,
  epoch,
  localTime,
} from '../../member/service/storage';
import { AppUploadEntity } from '../entity/upload';

@Job({ cronTime: '10 */15 * * * *', start: true })
export class StorageJob implements IJob {
  @InjectEntityModel(AppUploadEntity) files: Repository<AppUploadEntity>;
  @Inject() pluginService: PluginService;
  @Inject() messageService: MessageService;
  @Inject() logger: ILogger;
  async onTick() {
    try {
      await this.sweep();
    } catch (e) {
      this.logger.warn('回收上传暂存文件失败 ' + e.message);
    }
    try {
      await this.remind();
    } catch (e) {
      this.logger.warn('空间到期提醒失败 ' + e.message);
    }
  }
  async sweep() {
    const files = await this.files.find({
      where: { expiresAt: Between(1, Date.now()) },
      take: 200,
      order: { id: 'ASC' },
    });
    for (const f of files) {
      try {
        if (f.storage !== 'pending') {
          if (!/^maoyu\/users\/\d+\/[a-f0-9-]+\.[a-z0-9]+$/.test(f.objectKey))
            continue;
          const keys = f.duration
            ? [f.objectKey, f.objectKey + '.jpg']
            : [f.objectKey];
          const storage = await this.pluginService.getInstance('upload');
          const mode = await storage.getMode();
          if ((mode.type || mode.mode) !== f.storage) continue;
          for (const key of keys) {
            if (mode.mode === 'local')
              await unlink(
                f.purpose === 'album'
                  ? privatePath(key)
                  : join(pUploadPath(), key)
              ).catch(e => {
                if (e.code !== 'ENOENT') throw e;
              });
            else {
              const client = await storage.getMetaFileObj();
              if (typeof client?.delete !== 'function')
                throw new Error('存储插件不支持对象删除');
              await client.delete(key);
            }
          }
        }
        await this.files.delete({ id: f.id, expiresAt: f.expiresAt });
      } catch (e) {
        this.logger.warn('回收上传文件 ' + f.id + ' 失败 ' + e.message);
      }
    }
  }
  async remind() {
    const now = Date.now(),
      manager = this.files.manager;
    const members = await manager.find(MemberInfoEntity, {
      where: {
        isLifetime: 0,
        expireTime: Between(localTime(now - DAY), localTime(now + 7 * DAY)),
      },
      select: ['userId', 'expireTime', 'storageTerms'],
    });
    for (const member of members) {
      const end = epoch(member.expireTime),
        days = Math.ceil((end - now) / DAY);
      if (![0, 1, 7].includes(days)) continue;
      const next = await entitlement(
        manager,
        member.userId,
        Math.max(now, end)
      );
      const when = days ? '将在 ' + days + ' 天内到期' : '已到期';
      const amount = baseAt(member, end - 1).mb;
      await this.messageService.system(
        member.userId,
        '会员空间' + when,
        amount +
          ' MB 会员空间' +
          when +
          '，到期后总空间为 ' +
          next.totalBytes / MB +
          ' MB。超额后仍可查看、下载和清理。',
        {
          category: 'order',
          page: '/package-user/storage',
          dedupeKey: 'base-expiry:' + member.userId + ':' + end + ':' + days,
        }
      );
    }
    const orders = await manager
      .createQueryBuilder(OrderInfoEntity, 'o')
      .select(['o.id', 'o.userId', 'o.payParams', 'o.payTime'])
      .where('o.orderType=:kind AND o.status=1', { kind: PACK_ORDER })
      .andWhere(
        "TIMESTAMPADD(DAY,CAST(JSON_UNQUOTE(JSON_EXTRACT(o.payParams,'$.durationDays')) AS UNSIGNED),o.payTime) BETWEEN :start AND :end",
        { start: new Date(now - DAY), end: new Date(now + 7 * DAY) }
      )
      .getMany();
    for (const order of orders) {
      const p = pack(order);
      if (!p) continue;
      const days = Math.ceil((p.expires - now) / DAY);
      if (![0, 1, 7].includes(days)) continue;
      const next = await entitlement(
        manager,
        Number(order.userId),
        Math.max(now, p.expires)
      );
      const when = days ? '将在 ' + days + ' 天内到期' : '已到期';
      await this.messageService.system(
        Number(order.userId),
        '空间扩容包' + when,
        p.storageMB +
          ' MB 扩容包' +
          when +
          '，到期后总空间为 ' +
          next.totalBytes / MB +
          ' MB。超额后仍可查看、下载和清理。',
        {
          category: 'order',
          page: '/package-user/storage',
          dedupeKey: 'space-expiry:' + order.id + ':' + days,
        }
      );
    }
  }
}
