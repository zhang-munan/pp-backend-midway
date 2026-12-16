import { Provide } from '@midwayjs/core';
import { InjectEntityModel } from '@midwayjs/typeorm';
import { EntityTarget, Repository } from 'typeorm';
import { PetInfoEntity } from '../../pet/entity/info';
import { PetHealthEntity } from '../../pet/entity/health';
import { PetDoseLogEntity } from '../../pet/entity/dose';
import { PlantInfoEntity } from '../../plant/entity/info';
import { PlantCareEntity } from '../../plant/entity/care';
import { MessageInfoEntity } from '../../message/entity/info';
import { MessageSnoozeEntity } from '../../message/entity/snooze';
import { MessageSettingEntity } from '../../message/entity/setting';
import { MessageSubscribeEntity } from '../../message/entity/subscribe';
import { AiConversationEntity } from '../../ai/entity/conversation';
import { AiMessageEntity } from '../../ai/entity/message';
import { AiUsageEntity } from '../../ai/entity/usage';
import { FeedbackInfoEntity } from '../../feedback/entity/info';
import { MemberInfoEntity } from '../../member/entity/info';
import { AlbumItemEntity } from '../../user/entity/album';
import { AppUploadEntity } from '../../user/entity/upload';
import { FamilyMemberEntity } from '../../family/entity/member';

/** 档案与记录：「删除我的全部数据」和注销都会清掉 */
export const BUSINESS_ENTITIES: EntityTarget<any>[] = [
  AlbumItemEntity,
  PetDoseLogEntity,
  PetHealthEntity,
  PetInfoEntity,
  PlantCareEntity,
  PlantInfoEntity,
  MessageInfoEntity,
  MessageSnoozeEntity,
  AiMessageEntity,
  AiConversationEntity,
];

/** 账号级数据：仅注销时清掉；订单作为交易凭证保留 */
export const ACCOUNT_ENTITIES: EntityTarget<any>[] = [
  MessageSettingEntity,
  MessageSubscribeEntity,
  AiUsageEntity,
  FeedbackInfoEntity,
  MemberInfoEntity,
];

/**
 * 用户数据清理
 */
@Provide()
export class CareDataService {
  @InjectEntityModel(PetInfoEntity)
  petInfoEntity: Repository<PetInfoEntity>;

  /** 物理删除，不进入回收站；account=true 时连同账号级数据、家庭关系一起删除 */
  async purge(userId: number, options: { account?: boolean } = {}) {
    const targets = options.account ? [...BUSINESS_ENTITIES, ...ACCOUNT_ENTITIES] : BUSINESS_ENTITIES;
    await this.petInfoEntity.manager.transaction(async manager => {
      for (const target of targets) await manager.delete(target, { userId });
      await manager.update(AppUploadEntity, options.account ? { userId } : { userId, purpose: 'album' }, {
        expiresAt: 1,
      });
      if (options.account) {
        await manager.delete(FamilyMemberEntity, { ownerId: userId });
        await manager.delete(FamilyMemberEntity, { memberUserId: userId });
      }
    });
    return true;
  }
}
