import { CoolCommException } from '@cool-midway/core';
import { Provide, Inject } from '@midwayjs/core';
import { InjectEntityModel } from '@midwayjs/typeorm';
import { EntityManager, In, Repository } from 'typeorm';
import { today, isDate } from '../../../comm/date';
import { FamilyAccessService } from '../../family/service/access';
import { quota, checkSpace } from '../../member/service/storage';
import { PetHealthEntity } from '../../pet/entity/health';
import { PlantCareEntity } from '../../plant/entity/care';
import { PlantInfoEntity } from '../../plant/entity/info';
import { PetInfoEntity } from '../../pet/entity/info';
import { UserInfoEntity } from '../entity/info';
import { AlbumItemEntity as Item } from '../entity/album';
import { AppUploadEntity as File } from '../entity/upload';

import { mediaRef } from './private_media';
export const isVideo = (s: string) => /\.mp4(?:[?#]|$)/i.test(s);
export function urls(value: unknown): string[] {
  if (!value) return [];
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      throw new CoolCommException('附件格式无效');
    }
  }
  if (
    !Array.isArray(value) ||
    value.length > 9 ||
    value.some(v => typeof v !== 'string' || !v || v.length > 500)
  )
    throw new CoolCommException('附件无效，最多上传 9 项');
  return Array.from(new Set(value.map(mediaRef)));
}
export async function lockUser(m: EntityManager, userId: number) {
  if (
    !(await m.findOne(UserInfoEntity, {
      where: { id: userId, status: 1 },
      lock: { mode: 'pessimistic_write' },
    }))
  )
    throw new CoolCommException('请重新登录');
}
export async function retire(m: EntityManager, userId: number, ids: number[]) {
  for (const id of new Set(ids)) {
    if (!(await m.countBy(Item, { userId, uploadId: id })))
      await m.update(
        File,
        { id, userId, purpose: 'album', expiresAt: 0 },
        { expiresAt: 1 }
      );
  }
}
export async function dropLinks(
  m: EntityManager,
  userId: number,
  kind: string,
  filter: any
) {
  const where = { userId, kind, ...filter };
  const links = await m.findBy(Item, where);
  if (!links.length) return;
  await m.delete(Item, where);
  await retire(
    m,
    userId,
    links.map(i => i.uploadId)
  );
}

// 与原业务记录在同一事务内确认暂存文件。记录更新保留已隐藏的相册项。
export async function bindMedia(
  m: EntityManager,
  userId: number,
  kind: string,
  profileId: number,
  day: string,
  source: string,
  recordId: number,
  media: string[],
  legacy: string[] = []
) {
  const where = { userId, kind, profileId, recordId };
  const before = recordId ? await m.findBy(Item, where) : [];
  const files = media.length
    ? await m.findBy(File, { userId, url: In(media) })
    : [];
  const pending = files.filter(f => Number(f.expiresAt) > 0);
  if (pending.length) {
    const q = await quota(m, userId);
    checkSpace(
      q.totalBytes - q.usedBytes,
      pending.reduce((n, f) => n + Number(f.sizeBytes), 0)
    );
  }
  const kept: number[] = [];
  for (const url of media) {
    const f = files.find(v => v.url === url);
    if (!f && legacy.includes(url)) continue;
    if (
      !f ||
      (f.purpose !== 'album' &&
        !legacy.includes(url) &&
        (!recordId || !['health', 'plant'].includes(f.purpose)))
    )
      throw new CoolCommException('附件不属于当前账号');
    if (Number(f.expiresAt) > 0) {
      if (Number(f.expiresAt) <= Date.now())
        throw new CoolCommException('附件已过期，请重新上传');
      const changed = await m.update(
        File,
        { id: f.id, userId, expiresAt: f.expiresAt },
        { expiresAt: 0 }
      );
      if (!changed.affected)
        throw new CoolCommException('附件已失效，请重新上传');
    }
    const existing = before.find(i => i.uploadId === f.id);
    if (existing) {
      await m.update(Item, existing.id, { day, source });
      kept.push(existing.id);
    } else if (!(await m.countBy(Item, { ...where, uploadId: f.id })))
      await m.insert(Item, { ...where, uploadId: f.id, source, day });
  }
  const removed = before.filter(i => !kept.includes(i.id));
  if (removed.length)
    await dropLinks(m, userId, kind, { id: In(removed.map(i => i.id)) });
}
export async function saveRecordMedia<
  T extends PetHealthEntity | PlantCareEntity
>(
  repo: Repository<T>,
  data: Partial<T>,
  kind: string,
  previous: string[] = []
) {
  const media = urls(data.attachments);
  if (media.length) data.attachments = JSON.stringify(media);
  if (kind === 'plant' && (data as Partial<PlantCareEntity>).photo) {
    const care = data as Partial<PlantCareEntity>;
    care.photo = mediaRef(care.photo);
  }
  if (!media.length && !previous.length) return repo.save(data as T);
  return repo.manager.transaction(async m => {
    const userId = data.userId;
    await lockUser(m, userId);
    const pet = kind === 'pet',
      profileId = pet
        ? (data as T as PetHealthEntity).petId
        : (data as T as PlantCareEntity).plantId;
    if (
      !(await m.countBy(pet ? PetInfoEntity : PlantInfoEntity, {
        id: profileId,
        userId,
      }))
    )
      throw new CoolCommException('档案不存在');
    const row = await m.getRepository<T>(repo.target).save(data as T);
    await bindMedia(
      m,
      userId,
      kind,
      profileId,
      row.occurDate,
      pet
        ? 'checkin'
        : row.type === 3
        ? 'growth'
        : row.type === 0
        ? 'water'
        : 'care',
      row.id,
      media,
      previous
    );
    return row;
  });
}

@Provide()
export class AlbumService {
  @InjectEntityModel(Item) items: Repository<Item>;
  @Inject() familyAccessService: FamilyAccessService;

  private async profile(
    userId: number,
    kind: string,
    id: number,
    write = false
  ) {
    if (!['pet', 'plant'].includes(kind) || !Number.isSafeInteger(id) || id < 1)
      throw new CoolCommException('请选择档案');
    const p =
      kind === 'pet'
        ? await this.familyAccessService.readablePet(id, userId)
        : await this.familyAccessService.readablePlant(id, userId);
    if (!p || (write && p.userId !== userId))
      throw new CoolCommException('档案不存在或未授权');
    return p;
  }

  async readableFile(userId: number, key: string) {
    const objectKey = key.replace(/\.mp4\.jpg$/, '.mp4');
    const file = await this.items.manager.findOneBy(File, {
      objectKey,
      expiresAt: 0,
      purpose: 'album',
    });
    if (!file || ![file.url, file.poster].includes('album://' + key))
      return null;
    if (file.userId === userId) return file;
    const links = await this.items.findBy({
      uploadId: file.id,
      userId: file.userId,
      hidden: 0,
    });
    for (const link of links) {
      const profile =
        link.kind === 'pet'
          ? await this.familyAccessService.readablePet(link.profileId, userId)
          : await this.familyAccessService.readablePlant(
              link.profileId,
              userId
            );
      if (profile?.userId === file.userId) return file;
    }
    return null;
  }
  async list(userId: number, q: any) {
    const kind = q.kind,
      profileId = Number(q.profileId);
    const p = await this.profile(userId, kind, profileId);
    const base = this.items
      .createQueryBuilder('i')
      .innerJoin(File, 'f', 'f.id=i.uploadId AND f.userId=i.userId')
      .where(
        'i.userId=:owner AND i.kind=:kind AND i.profileId=:profileId AND i.hidden=0 AND f.expiresAt=0 AND f.url IS NOT NULL',
        { owner: p.userId, kind, profileId }
      );
    if (q.source === 'care') base.andWhere("i.source IN ('care','water')");
    else if (q.source && q.source !== 'all')
      base.andWhere('i.source=:source', { source: q.source });
    if (q.type === 'photo' || q.type === 'video')
      base.andWhere(q.type === 'video' ? 'f.duration>0' : 'f.duration=0');
    const count = await base
      .clone()
      .select('COUNT(*)', 'total')
      .addSelect('SUM(IF(f.duration>0,1,0))', 'videos')
      .getRawOne();
    const offset =
      (Math.max(1, Math.min(100000, Math.trunc(Number(q.page) || 1))) - 1) * 36;
    const list = await base
      .select([
        'i.id AS id',
        'i.day AS day',
        'i.recordId AS recordId',
        'i.source AS source',
        'f.url AS url',
        'f.poster AS poster',
        'f.duration AS duration',
        'f.sizeBytes AS sizeBytes',
      ])
      .orderBy('i.day', 'DESC')
      .addOrderBy('i.id', 'DESC')
      .limit(36)
      .offset(offset)
      .getRawMany();
    return {
      name: p.name,
      readonly: p.userId !== userId,
      list,
      total: Number(count.total),
      videos: Number(count.videos || 0),
    };
  }

  async add(userId: number, data: any) {
    const { kind, day } = data,
      profileId = Number(data.profileId),
      media = urls(data.media);
    if (!media.length || !isDate(day) || day > today())
      throw new CoolCommException('请选择文件和有效日期');
    await this.profile(userId, kind, profileId, true);
    await this.items.manager.transaction(async m => {
      await lockUser(m, userId);
      if (
        !(await m.countBy(kind === 'pet' ? PetInfoEntity : PlantInfoEntity, {
          id: profileId,
          userId,
        }))
      )
        throw new CoolCommException('档案不存在');
      await bindMedia(m, userId, kind, profileId, day, 'upload', 0, media);
    });
    return true;
  }

  async remove(userId: number, ids: number[], detach: boolean) {
    if (
      !Array.isArray(ids) ||
      ids.length > 100 ||
      !ids.length ||
      ids.some(id => !Number.isSafeInteger(id) || id < 1)
    )
      throw new CoolCommException('请选择要移除的文件');
    return this.items.manager.transaction(async m => {
      await lockUser(m, userId);
      const items = await m.findBy(Item, { id: In(ids), userId });
      if (items.length !== ids.length)
        throw new CoolCommException('文件已移除或无权限');
      for (const i of items) {
        if (i.recordId && !detach) {
          await m.update(Item, i.id, { hidden: 1 });
          continue;
        }
        if (i.recordId) {
          const file = await m.findOneByOrFail(File, {
            id: i.uploadId,
            userId,
          });
          const where = { id: i.recordId, userId };
          if (i.kind === 'pet') {
            const r = await m.findOneBy(PetHealthEntity, where);
            if (r)
              await m.update(PetHealthEntity, where, {
                attachments: JSON.stringify(
                  urls(r.attachments).filter(x => x !== file.url)
                ),
              });
          } else {
            const r = await m.findOneBy(PlantCareEntity, where);
            if (r) {
              const left = urls(r.attachments).filter(x => x !== file.url);
              await m.update(PlantCareEntity, where, {
                attachments: JSON.stringify(left),
                photo: left.find(x => !isVideo(x)) || null,
              });
            }
          }
        }
        await m.delete(Item, { id: i.id, userId });
      }
      await retire(
        m,
        userId,
        items.map(i => i.uploadId)
      );
      return true;
    });
  }

  async summary(userId: number) {
    const m = this.items.manager;
    const q = await quota(m, userId);
    // 多处引用的文件归到最早的一项，避免重复累计。
    const rows = await m.query(
      `SELECT a.kind,a.profileId,COALESCE(p.name,l.name,'其他上传') name,
      COUNT(*) fileCount,SUM(IF(f.duration>0,1,0)) videos,SUM(f.sizeBytes) bytes,
      SUM(IF(f.duration>0,f.sizeBytes,0)) videoBytes
      FROM user_upload f LEFT JOIN album_item a ON a.id=(SELECT MIN(x.id) FROM album_item x WHERE x.uploadId=f.id AND x.userId=f.userId)
      LEFT JOIN pet_info p ON a.kind='pet' AND p.id=a.profileId AND p.userId=f.userId
      LEFT JOIN plant_info l ON a.kind='plant' AND l.id=a.profileId AND l.userId=f.userId
      WHERE f.userId=? AND f.url IS NOT NULL AND f.expiresAt=0
      GROUP BY a.kind,a.profileId,p.name,l.name ORDER BY bytes DESC`,
      [userId]
    );
    return { ...q, rows };
  }
  async clean(userId: number, id: number) {
    return this.items.manager.transaction(async m => {
      await lockUser(m, userId);
      const f = await m.findOneBy(File, { id, userId, expiresAt: 0 });
      if (!f?.url || (await m.countBy(Item, { userId, uploadId: id })))
        throw new CoolCommException('文件状态已更新，请刷新');
      const where = { userId };
      const [profile, pet, plant] = await Promise.all([
        m.countBy(UserInfoEntity, { id: userId, avatarUrl: f.url }),
        m.countBy(PetInfoEntity, { ...where, avatar: f.url }),
        m.countBy(PlantInfoEntity, { ...where, avatar: f.url }),
      ]);
      if (profile || pet || plant)
        throw new CoolCommException('正在用作头像，请先更换头像后再清理');
      const [ref] = await m.query(
        `SELECT
       EXISTS(SELECT 1 FROM pet_health WHERE userId=? AND INSTR(attachments,?)>0) AS health,
       EXISTS(SELECT 1 FROM plant_care WHERE userId=? AND (photo=? OR INSTR(attachments,?)>0)) AS care,
       EXISTS(SELECT 1 FROM ai_message WHERE userId=? AND image=?) AS ai,
       EXISTS(SELECT 1 FROM feedback_info WHERE userId=? AND JSON_CONTAINS(images,JSON_QUOTE(?))) AS feedback`,
        [userId, f.url, userId, f.url, f.url, userId, f.url, userId, f.url]
      );
      const linked = Number(ref.health)
        ? '健康记录'
        : Number(ref.care)
        ? '养护记录'
        : Number(ref.ai)
        ? '问诊记录'
        : Number(ref.feedback)
        ? '意见反馈'
        : '';
      if (linked)
        throw new CoolCommException(
          '该文件仍在' + linked + '中使用，请先移除原附件'
        );
      await m.update(File, { id, userId }, { expiresAt: 1 });
      return true;
    });
  }

  async files(userId: number, kind: string, id: number, page: number) {
    const qb = this.items.manager
      .createQueryBuilder(File, 'f')
      .leftJoin(Item, 'i', 'i.uploadId=f.id AND i.userId=f.userId')
      .select([
        'f.id AS id',
        'f.url AS url',
        'f.duration AS duration',
        'f.poster AS poster',
        'f.purpose AS purpose',
        'f.sizeBytes AS sizeBytes',
        'i.id AS linkId',
        'i.source AS source',
        'i.recordId AS recordId',
        'i.day AS day',
      ])
      .where('f.userId=:userId AND f.expiresAt=0 AND f.url IS NOT NULL', {
        userId,
      });
    if (kind === 'other') qb.andWhere('i.id IS NULL');
    else qb.andWhere('i.kind=:kind AND i.profileId=:id', { kind, id });
    return qb
      .orderBy('f.sizeBytes', 'DESC')
      .addOrderBy('f.id', 'DESC')
      .limit(36)
      .offset((Math.max(1, Math.min(100000, Math.trunc(page || 1))) - 1) * 36)
      .getRawMany();
  }
}
