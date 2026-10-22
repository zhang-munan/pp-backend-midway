import { Config, Inject, Provide } from '@midwayjs/core';
import { InjectEntityModel } from '@midwayjs/typeorm';
import { CoolCommException } from '@cool-midway/core';
import { In, MoreThan, Repository } from 'typeorm';
import { randomBytes } from 'crypto';
import { FamilyMemberEntity } from '../entity/member';
import { FAMILY_STATUS, FamilyAccessService } from './access';
import { UserInfoEntity } from '../../user/entity/info';
import { PetInfoEntity } from '../../pet/entity/info';
import { PetHealthEntity } from '../../pet/entity/health';
import { PlantInfoEntity } from '../../plant/entity/info';
import { PlantCareEntity } from '../../plant/entity/care';
import { MessageService } from '../../message/service/info';
import { addDays, addDaysTime, diffDays, nowTime, today } from '../../../comm/date';

const HEALTH_NAMES = ['疫苗', '驱虫', '体重', '用药', '就医', '日常'];
const CARE_NAMES = ['浇水', '施肥', '换盆', '拍照', '其他', '晒太阳'];

/**
 * 家庭只读共享：邀请、加入、移除与成员视角的共享内容
 */
@Provide()
export class FamilyService {
  @Config('module.family')
  config;

  @InjectEntityModel(FamilyMemberEntity)
  familyMemberEntity: Repository<FamilyMemberEntity>;

  @InjectEntityModel(UserInfoEntity)
  userInfoEntity: Repository<UserInfoEntity>;

  @InjectEntityModel(PetInfoEntity)
  petInfoEntity: Repository<PetInfoEntity>;

  @InjectEntityModel(PetHealthEntity)
  petHealthEntity: Repository<PetHealthEntity>;

  @InjectEntityModel(PlantInfoEntity)
  plantInfoEntity: Repository<PlantInfoEntity>;

  @InjectEntityModel(PlantCareEntity)
  plantCareEntity: Repository<PlantCareEntity>;

  @Inject()
  familyAccessService: FamilyAccessService;

  @Inject()
  messageService: MessageService;

  private async users(ids: number[]) {
    const list = ids.length
      ? await this.userInfoEntity.find({ where: { id: In(ids) }, select: ['id', 'nickName', 'avatarUrl'] })
      : [];
    return new Map(list.map(u => [u.id, { userId: u.id, nickName: u.nickName || '家人', avatarUrl: u.avatarUrl || '' }]));
  }

  private petBrief(p: PetInfoEntity) {
    return { id: p.id, name: p.name, avatar: p.avatar, species: p.species, breed: p.breed, birthday: p.birthday, status: p.status, shared: p.shared };
  }

  private plantBrief(p: PlantInfoEntity) {
    return { id: p.id, name: p.name, avatar: p.avatar, speciesName: p.speciesName, nextWaterDate: p.nextWaterDate, status: p.status, shared: p.shared };
  }

  /**
   * 家庭共享首页：我作为主人的成员与共享内容，以及我加入的家庭
   */
  async overview(userId: number) {
    const [rows, pets, plants, joinedRows] = await Promise.all([
      this.familyMemberEntity.find({
        where: { ownerId: userId, status: In([FAMILY_STATUS.PENDING, FAMILY_STATUS.JOINED]) },
        order: { id: 'ASC' },
      }),
      this.petInfoEntity.find({ where: { userId }, order: { id: 'ASC' } }),
      this.plantInfoEntity.find({ where: { userId }, order: { id: 'ASC' } }),
      this.familyMemberEntity.find({ where: { memberUserId: userId, status: FAMILY_STATUS.JOINED } }),
    ]);
    const time = nowTime();
    const members = rows.filter(r => r.status === FAMILY_STATUS.JOINED);
    const pending = rows.filter(r => r.status === FAMILY_STATUS.PENDING && r.expireTime > time);
    const ownerIds = joinedRows.map(r => r.ownerId);
    const users = await this.users([userId, ...members.map(m => m.memberUserId), ...ownerIds]);
    const [sharedPets, sharedPlants] = ownerIds.length
      ? await Promise.all([
          this.petInfoEntity.find({ where: { userId: In(ownerIds), shared: 1 }, select: ['id', 'userId'] }),
          this.plantInfoEntity.find({ where: { userId: In(ownerIds), shared: 1 }, select: ['id', 'userId'] }),
        ])
      : [[], []];
    return {
      owner: users.get(userId),
      members: members.map(m => ({ id: m.id, ...users.get(m.memberUserId), joinTime: m.joinTime })),
      pending: pending.map(p => ({ id: p.id, code: p.inviteCode, expireTime: p.expireTime })),
      pets: pets.map(p => this.petBrief(p)),
      plants: plants.map(p => this.plantBrief(p)),
      joined: joinedRows.map(r => ({
        ownerId: r.ownerId,
        ...users.get(r.ownerId),
        petCount: sharedPets.filter(p => p.userId === r.ownerId).length,
        plantCount: sharedPlants.filter(p => p.userId === r.ownerId).length,
        joinTime: r.joinTime,
      })),
    };
  }

  /**
   * 设置共享范围：选中的档案共享，其余取消共享
   */
  async share(userId: number, body: { petIds?: number[]; plantIds?: number[] }) {
    const petIds = (body?.petIds || []).map(Number).filter(Boolean);
    const plantIds = (body?.plantIds || []).map(Number).filter(Boolean);
    await this.petInfoEntity.update({ userId }, { shared: 0 });
    await this.plantInfoEntity.update({ userId }, { shared: 0 });
    if (petIds.length) await this.petInfoEntity.update({ userId, id: In(petIds) }, { shared: 1 });
    if (plantIds.length) await this.plantInfoEntity.update({ userId, id: In(plantIds) }, { shared: 1 });
    const [pets, plants] = await Promise.all([
      this.petInfoEntity.countBy({ userId, shared: 1 }),
      this.plantInfoEntity.countBy({ userId, shared: 1 }),
    ]);
    return { pets, plants };
  }

  /**
   * 生成一次性邀请：同时保存共享范围
   */
  async invite(userId: number, body: { petIds?: number[]; plantIds?: number[] }) {
    const shared = await this.share(userId, body);
    if (!shared.pets && !shared.plants) throw new CoolCommException('请至少选择一个要共享的档案');
    const time = nowTime();
    const used = await this.familyMemberEntity.count({
      where: [
        { ownerId: userId, status: FAMILY_STATUS.JOINED },
        { ownerId: userId, status: FAMILY_STATUS.PENDING, expireTime: MoreThan(time) },
      ],
    });
    const max = Number(this.config?.maxMembers) || 6;
    if (used >= max) throw new CoolCommException(`家庭成员最多 ${max} 位（含未接受的邀请）`);
    const row = await this.familyMemberEntity.save({
      ownerId: userId,
      inviteCode: randomBytes(12).toString('hex'),
      status: FAMILY_STATUS.PENDING,
      expireTime: addDaysTime(time, Number(this.config?.inviteDays) || 7),
    });
    return { id: row.id, code: row.inviteCode, expireTime: row.expireTime, ...shared };
  }

  /**
   * 被邀请人打开邀请卡看到的内容
   */
  async invitation(userId: number, code: string) {
    const row = await this.familyMemberEntity.findOneBy({ inviteCode: String(code || '') });
    if (!row) throw new CoolCommException('邀请不存在');
    const owner = (await this.users([row.ownerId])).get(row.ownerId);
    const [pets, plants] = await Promise.all([
      this.petInfoEntity.find({ where: { userId: row.ownerId, shared: 1 } }),
      this.plantInfoEntity.find({ where: { userId: row.ownerId, shared: 1 } }),
    ]);
    const joined = await this.familyAccessService.isMember(row.ownerId, userId);
    let state = 'ok';
    if (row.ownerId === userId) state = 'self';
    else if (joined) state = 'joined';
    else if (row.status !== FAMILY_STATUS.PENDING) state = 'used';
    else if (row.expireTime <= nowTime()) state = 'expired';
    return {
      state,
      ownerId: row.ownerId,
      owner,
      expireTime: row.expireTime,
      pets: pets.map(p => this.petBrief(p)),
      plants: plants.map(p => this.plantBrief(p)),
    };
  }

  async accept(userId: number, code: string) {
    const info = await this.invitation(userId, code);
    if (info.state === 'joined') return { ownerId: info.ownerId };
    if (info.state === 'self') throw new CoolCommException('不能加入自己的家庭');
    if (info.state === 'used') throw new CoolCommException('邀请已被使用或撤销，请让家人重新邀请');
    if (info.state === 'expired') throw new CoolCommException('邀请已过期，请让家人重新邀请');
    const result = await this.familyMemberEntity.update(
      { inviteCode: String(code), status: FAMILY_STATUS.PENDING },
      { memberUserId: userId, status: FAMILY_STATUS.JOINED, joinTime: nowTime() }
    );
    if (!result.affected) throw new CoolCommException('邀请已被使用，请让家人重新邀请');
    const me = (await this.users([userId])).get(userId);
    await this.messageService.system(info.ownerId, '家人加入了你的家庭', `${me?.nickName || '家人'} 接受了邀请，现在可以查看你共享的档案。`, {
      category: 'family',
      bizType: 'family',
      page: '/package-user/family',
    });
    return { ownerId: info.ownerId };
  }

  /** 主人移除成员或撤销未接受的邀请 */
  async removeMember(userId: number, id: number) {
    const row = await this.familyMemberEntity.findOneBy({ id: Number(id), ownerId: userId });
    if (!row || ![FAMILY_STATUS.PENDING, FAMILY_STATUS.JOINED].includes(row.status)) {
      throw new CoolCommException('成员不存在');
    }
    const joined = row.status === FAMILY_STATUS.JOINED;
    await this.familyMemberEntity.update(row.id, { status: joined ? FAMILY_STATUS.REMOVED : FAMILY_STATUS.REVOKED });
    if (joined && row.memberUserId) {
      const owner = (await this.users([userId])).get(userId);
      await this.messageService.system(row.memberUserId, '你已离开一个家庭', `${owner?.nickName || '主人'} 停止了与你的家庭共享。`, {
        category: 'family',
        bizType: 'family',
      });
    }
    return true;
  }

  /** 成员主动退出 */
  async leave(userId: number, ownerId: number) {
    await this.familyMemberEntity.update(
      { ownerId: Number(ownerId), memberUserId: userId, status: FAMILY_STATUS.JOINED },
      { status: FAMILY_STATUS.REMOVED }
    );
    return true;
  }

  /**
   * 成员视角：主人共享的伙伴、今天已完成的照顾与即将到来的提醒
   */
  async view(userId: number, ownerId: number) {
    ownerId = Number(ownerId);
    if (ownerId !== userId && !(await this.familyAccessService.isMember(ownerId, userId))) {
      throw new CoolCommException('你不在这个家庭中');
    }
    const day = today();
    const [owner, pets, plants] = await Promise.all([
      this.users([ownerId]).then(m => m.get(ownerId)),
      this.petInfoEntity.find({ where: { userId: ownerId, shared: 1 }, order: { id: 'ASC' } }),
      this.plantInfoEntity.find({ where: { userId: ownerId, shared: 1 }, order: { id: 'ASC' } }),
    ]);
    const petMap = new Map(pets.map(p => [p.id, p]));
    const plantMap = new Map(plants.map(p => [p.id, p]));
    const [health, care, cycles] = await Promise.all([
      pets.length ? this.petHealthEntity.find({ where: { petId: In([...petMap.keys()]), occurDate: day }, order: { id: 'DESC' } }) : [],
      plants.length ? this.plantCareEntity.find({ where: { plantId: In([...plantMap.keys()]), occurDate: day }, order: { id: 'DESC' } }) : [],
      pets.length
        ? this.petHealthEntity
            .createQueryBuilder('h')
            .where('h.petId IN (:...ids)', { ids: [...petMap.keys()] })
            .andWhere('h.type IN (0, 1)')
            .andWhere('h.closed = 0')
            .andWhere('h.nextDate IS NOT NULL')
            .andWhere('h.nextDate <= :deadline', { deadline: addDays(day, 30) })
            .getMany()
        : [],
    ]);
    const clock = (r: any) => r.occurTime || String(r.createTime || '').slice(11, 16);
    const done = [
      ...health.map(r => ({
        kind: 'pet',
        id: r.id,
        targetId: r.petId,
        title: `${petMap.get(r.petId)?.name} · ${r.itemName || HEALTH_NAMES[r.type] || '记录'}`,
        time: clock(r),
        remark: r.remark || '',
      })),
      ...care.map(r => ({
        kind: 'plant',
        id: r.id,
        targetId: r.plantId,
        title: `${plantMap.get(r.plantId)?.name} · ${CARE_NAMES[r.type] || '养护'}`,
        time: clock(r),
        remark: r.remark || '',
      })),
    ].sort((a, b) => String(a.time).localeCompare(String(b.time)));
    const upcoming = [
      ...cycles.map(r => ({
        kind: 'pet',
        targetId: r.petId,
        title: `${petMap.get(r.petId)?.name} · 下次${r.type === 1 ? '驱虫' : r.itemName || '疫苗'}`,
        date: r.nextDate,
      })),
      ...plants
        .filter(p => p.status === 0)
        .flatMap(p => [
          p.nextWaterDate ? { kind: 'plant', targetId: p.id, title: `${p.name} · 下次浇水`, date: p.nextWaterDate } : null,
          p.fertilizeCycleDays > 0 && p.nextFertilizeDate
            ? { kind: 'plant', targetId: p.id, title: `${p.name} · 下次施肥`, date: p.nextFertilizeDate }
            : null,
        ])
        .filter(Boolean),
    ]
      .map(i => ({ ...i, daysLeft: diffDays(i.date, day) }))
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, 10);
    return {
      owner,
      readonly: ownerId !== userId,
      today: day,
      pets: pets.map(p => this.petBrief(p)),
      plants: plants.map(p => this.plantBrief(p)),
      done,
      upcoming,
    };
  }
}
