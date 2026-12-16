import { CoolCommException } from '@cool-midway/core';
import { Provide } from '@midwayjs/core';
import { InjectEntityModel } from '@midwayjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import * as moment from 'moment';
import { nowTime } from '../../../comm/date';
import { UserInfoEntity } from '../entity/info';
import { UserWxEntity } from '../entity/wx';
import { UserAddressEntity } from '../entity/address';
import { AlbumItemEntity } from '../entity/album';
import { remaining, epoch } from '../../member/service/storage';
import { AppUploadEntity } from '../entity/upload';
import { PetInfoEntity } from '../../pet/entity/info';
import { PetHealthEntity } from '../../pet/entity/health';
import { PetDoseLogEntity } from '../../pet/entity/dose';
import { PlantInfoEntity } from '../../plant/entity/info';
import { PlantCareEntity } from '../../plant/entity/care';
import { AiConversationEntity } from '../../ai/entity/conversation';
import { AiMessageEntity } from '../../ai/entity/message';
import { AiUsageEntity } from '../../ai/entity/usage';
import { MessageInfoEntity } from '../../message/entity/info';
import { MessageSnoozeEntity } from '../../message/entity/snooze';
import { MessageSettingEntity } from '../../message/entity/setting';
import { MessageSubscribeEntity } from '../../message/entity/subscribe';
import { MemberInfoEntity } from '../../member/entity/info';
import { MemberLogEntity } from '../../member/entity/log';
import { OrderInfoEntity } from '../../order/entity/info';
import { MallOrderEntity } from '../../mall/entity/order';
import { FeedbackInfoEntity } from '../../feedback/entity/info';
import { FamilyMemberEntity } from '../../family/entity/member';

/** 仅包含 App 用户数据，不能迁移后台管理员的 userId。 */
const USER_DATA_ENTITIES = [
  PetInfoEntity,
  PetHealthEntity,
  PetDoseLogEntity,
  PlantInfoEntity,
  PlantCareEntity,
  AiConversationEntity,
  AiMessageEntity,
  MessageInfoEntity,
  MessageSnoozeEntity,
  MemberLogEntity,
  OrderInfoEntity,
  MallOrderEntity,
  FeedbackInfoEntity,
  UserAddressEntity,
  AppUploadEntity,
  AlbumItemEntity,
];

export interface MiniPhoneIdentity {
  phone: string;
  openid: string;
  unionid?: string;
}

/** 已验证的手机号作为跨端账号标识；合并时保留手机号账号的 userId。 */
@Provide()
export class UserAccountService {
  @InjectEntityModel(UserInfoEntity)
  userInfoEntity: Repository<UserInfoEntity>;

  async findWechatUser(
    manager: EntityManager,
    identity: { openid: string; unionid?: string },
    lock = false
  ) {
    const wx = await manager.findOneBy(UserWxEntity, { openid: identity.openid });
    // 合并后 user_wx.unionid 指向主账号，原始微信身份仍以 openid 保留。
    const identities = [...new Set([wx?.unionid, identity.unionid, identity.openid])];
    for (const unionid of identities.filter(Boolean)) {
      const user = await manager.findOne(UserInfoEntity, {
        where: { unionid },
        ...(lock ? { lock: { mode: 'pessimistic_write' as const } } : {}),
      });
      if (user) return user;
    }
    return null;
  }

  async loginMiniPhone(identity: MiniPhoneIdentity) {
    this.checkPhone(identity.phone);
    if (!identity.openid) throw new CoolCommException('微信登录失败，请重试');
    return this.userInfoEntity.manager.transaction(async manager => {
      const current = await this.findWechatUser(manager, identity, true);
      const user = await this.attachPhone(manager, current, identity.phone, identity);
      const wx = await manager.findOneBy(UserWxEntity, { openid: identity.openid });
      await manager.save(UserWxEntity, {
        id: wx?.id,
        openid: identity.openid,
        unionid: user.unionid,
        type: 0,
      });
      return user;
    });
  }

  async bindPhone(userId: number, phone: string) {
    this.checkPhone(phone);
    return this.userInfoEntity.manager.transaction(async manager => {
      const current = await manager.findOne(UserInfoEntity, {
        where: { id: userId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!current) throw new CoolCommException('用户不存在');
      return this.attachPhone(manager, current, phone);
    });
  }

  private checkPhone(phone: string) {
    if (!/^1[3-9]\d{9}$/.test(phone || '')) {
      throw new CoolCommException('请使用中国大陆手机号');
    }
  }

  private async attachPhone(
    manager: EntityManager,
    current: UserInfoEntity | null,
    phone: string,
    identity?: MiniPhoneIdentity
  ) {
    let owner = await manager.findOne(UserInfoEntity, {
      where: { phone },
      lock: { mode: 'pessimistic_write' },
    });
    for (const user of [current, owner]) {
      if (user && user.status !== 1) {
        throw new CoolCommException('账号已被禁用或注销');
      }
    }
    if (!owner) owner = current;
    if (!owner) {
      return manager.save(UserInfoEntity, {
        phone,
        unionid: identity.unionid || identity.openid,
        nickName: phone.replace(/^(\d{3})\d{4}(\d{4})$/, '$1****$2'),
        loginType: 0,
      });
    }

    const wxId = identity?.unionid || identity?.openid;
    const unionid = this.wechatId(owner) || this.wechatId(current) || wxId || phone;
    const profile: Partial<UserInfoEntity> = {};
    if (current && current.id !== owner.id) {
      await this.mergeData(manager, current, owner);
      for (const key of ['avatarUrl', 'description', 'password', 'gender'] as const) {
        if (!owner[key] && current[key]) (profile as any)[key] = current[key];
      }
      if ((!owner.nickName || /^(微信用户|1\d{2}\*{4}\d{4})$/.test(owner.nickName)) && current.nickName) {
        profile.nickName = current.nickName;
      }
      // 先释放唯一索引；旧 token 会因 status=2 被拒绝，避免继续产生分散数据。
      await manager.update(UserInfoEntity, current.id, {
        unionid: null, phone: null, status: 2, password: null,
        avatarUrl: null, description: null, nickName: `已合并-${current.id}`,
      });
      if (current.unionid) {
        await manager.update(UserWxEntity, { unionid: current.unionid }, { unionid });
      }
    }
    if (owner.unionid && owner.unionid !== unionid) {
      await manager.update(UserWxEntity, { unionid: owner.unionid }, { unionid });
    }
    const changes = { ...profile, phone, unionid, ...(identity ? { loginType: 0 } : {}) };
    await manager.update(UserInfoEntity, owner.id, changes);
    return { ...owner, ...changes };
  }

  private wechatId(user?: UserInfoEntity | null) {
    return user?.unionid && user.unionid !== user.phone ? user.unionid : null;
  }

  private async mergeData(manager: EntityManager, source: UserInfoEntity, target: UserInfoEntity) {
    // 收货地址只保留主账号的默认项，其余地址仍全部保留。
    const defaultAddress = await manager.findOneBy(UserAddressEntity, {
      userId: target.id, isDefault: true,
    });
    if (defaultAddress) {
      await manager.update(UserAddressEntity, { userId: source.id }, { isDefault: false });
    }
    for (const entity of USER_DATA_ENTITIES) {
      await manager.update(entity, { userId: source.id }, { userId: target.id });
    }
    await this.mergeMembership(manager, source.id, target.id);
    const setting = await manager.findOneBy(MessageSettingEntity, { userId: target.id });
    if (setting) await manager.delete(MessageSettingEntity, { userId: source.id });
    else await manager.update(MessageSettingEntity, { userId: source.id }, { userId: target.id });
    await this.mergeCounter(manager, MessageSubscribeEntity, source.id, target.id, ['templateKey'], 'remainCount');
    await this.mergeCounter(manager, AiUsageEntity, source.id, target.id, ['date', 'kind'], 'used');
    await manager.update(FamilyMemberEntity, { ownerId: source.id }, { ownerId: target.id });
    await manager.update(FamilyMemberEntity, { memberUserId: source.id }, { memberUserId: target.id });
    await manager.delete(FamilyMemberEntity, { ownerId: target.id, memberUserId: target.id });
  }

  private async mergeCounter(
    manager: EntityManager, entity: any, sourceId: number, targetId: number,
    keys: string[], counter: string
  ) {
    const rows: any[] = await manager.find(entity, { where: { userId: sourceId } });
    for (const row of rows) {
      const where = { userId: targetId };
      for (const key of keys) where[key] = row[key];
      const existing: any = await manager.findOne(entity, {
        where, lock: { mode: 'pessimistic_write' },
      });
      if (existing) {
        await manager.update(entity, existing.id, {
          [counter]: Number(existing[counter]) + Number(row[counter]),
        });
        await manager.delete(entity, row.id);
      } else {
        await manager.update(entity, row.id, { userId: targetId });
      }
    }
  }

  private async mergeMembership(manager: EntityManager, sourceId: number, targetId: number) {
    const source = await manager.findOne(MemberInfoEntity, {
      where: { userId: sourceId }, lock: { mode: 'pessimistic_write' },
    });
    if (!source) return;
    const target = await manager.findOne(MemberInfoEntity, {
      where: { userId: targetId }, lock: { mode: 'pessimistic_write' },
    });
    if (!target) {
      await manager.update(MemberInfoEntity, source.id, { userId: targetId });
      return;
    }
    const now = nowTime();
    let expireTime = [source.expireTime, target.expireTime].filter(Boolean).sort().pop() || null;
    // 两端分别购买过会员时，累加剩余时长，保留终身与首年优惠使用记录。
    if (source.expireTime > now && target.expireTime > now) {
      const seconds = moment(source.expireTime).diff(moment(now), 'seconds');
      expireTime = moment(target.expireTime).add(seconds, 'seconds').format('YYYY-MM-DD HH:mm:ss');
    }
    const at = epoch(now),
      offset = Math.max(0, epoch(target.expireTime) - at);
    const storageTerms = [
      ...remaining(target, at),
      ...remaining(source, at).map(t => ({ ...t, end: t.end + offset })),
    ];
    await manager.update(MemberInfoEntity, target.id, {
      storageTerms,
      lifetimeMB: Math.max(source.lifetimeMB || 0, target.lifetimeMB || 0),
      expireTime,
      isLifetime: source.isLifetime || target.isLifetime,
      firstYearUsed: source.firstYearUsed || target.firstYearUsed,
    });
    await manager.delete(MemberInfoEntity, source.id);
  }
}
