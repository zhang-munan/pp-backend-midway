import { dropLinks } from '../../user/service/album';
import { Inject, Provide } from '@midwayjs/core';
import { InjectEntityModel } from '@midwayjs/typeorm';
import { CoolCommException } from '@cool-midway/core';
import { In, Repository } from 'typeorm';
import * as moment from 'moment';
import { PetInfoEntity } from '../entity/info';
import { PetHealthEntity } from '../entity/health';
import { PetDoseLogEntity } from '../entity/dose';
import { MessageInfoEntity } from '../../message/entity/info';
import { RecycleHelper } from '../../../comm/recycle';
import { isDate, today } from '../../../comm/date';
import { MemberService } from '../../member/service/info';

/**
 * 宠物档案服务
 */
@Provide()
export class PetInfoService {
  @InjectEntityModel(PetInfoEntity)
  petInfoEntity: Repository<PetInfoEntity>;

  @InjectEntityModel(PetHealthEntity)
  petHealthEntity: Repository<PetHealthEntity>;

  @InjectEntityModel(PetDoseLogEntity)
  petDoseLogEntity: Repository<PetDoseLogEntity>;

  @InjectEntityModel(MessageInfoEntity)
  messageInfoEntity: Repository<MessageInfoEntity>;

  @Inject()
  recycleHelper: RecycleHelper;

  @Inject()
  memberService: MemberService;

  async mine(userId: number) {
    return this.petInfoEntity.find({
      where: { userId },
      order: { id: 'ASC' },
    });
  }

  async detail(userId: number, id: number) {
    const pet = await this.petInfoEntity.findOneBy({ id: Number(id), userId });
    if (!pet) throw new CoolCommException('宠物不存在');
    return pet;
  }

  async add(userId: number, body: any) {
    const fields = this.profileFields(body);
    await this.memberService.assertBenefit(userId, 'petCount');
    return this.petInfoEntity.save({ ...fields, userId });
  }

  async update(userId: number, body: any) {
    const pet = await this.petInfoEntity.findOneBy({
      id: Number(body.id),
      userId,
    });
    if (!pet) throw new CoolCommException('宠物不存在');
    const fields = this.profileFields(body);
    if (body.status !== undefined) {
      const status = Number(body.status);
      if (![0, 1, 2].includes(status)) throw new CoolCommException('状态无效');
      if (status === 0 && pet.status !== 0) {
        await this.memberService.assertBenefit(userId, 'petCount');
      }
      fields['status'] = status;
    }
    return this.petInfoEntity.save({ ...pet, ...fields });
  }

  /**
   * 修改状态：0在养 1已离世 2已送养；非在养的宠物不再提醒
   */
  async setStatus(userId: number, id: number, status: number) {
    const pet = await this.petInfoEntity.findOneBy({ id: Number(id), userId });
    if (!pet) throw new CoolCommException('宠物不存在');
    status = Number(status);
    if (![0, 1, 2].includes(status)) throw new CoolCommException('状态无效');
    if (status === pet.status) return pet;
    if (status === 0) await this.memberService.assertBenefit(userId, 'petCount');
    await this.petInfoEntity.update(pet.id, { status });
    if (status !== 0) {
      const ids = (
        await this.petHealthEntity.find({ where: { petId: pet.id }, select: ['id'] })
      ).map(r => r.id);
      if (ids.length) {
        await this.messageInfoEntity.update(
          { userId, bizType: 'pet_health', bizId: In(ids), readFlag: 0 },
          { readFlag: 1 }
        );
      }
    }
    return { ...pet, status };
  }

  /**
   * 删除宠物及其全部健康记录
   */
  async remove(userId: number, ids: number[]) {
    const own = await this.petInfoEntity.find({
      where: { id: In(ids), userId },
    });
    if (!own.length) throw new CoolCommException('宠物不存在');
    const petIds = own.map(p => p.id);
    const recordIds = (
      await this.petHealthEntity.find({ where: { petId: In(petIds), userId }, select: ['id'] })
    ).map(r => r.id);
    await this.recycleHelper.remove(this.petHealthEntity, {
      petId: In(petIds),
      userId,
    });
    await this.petDoseLogEntity.delete({ petId: In(petIds), userId });
    if (recordIds.length) {
      await this.messageInfoEntity.delete({ userId, bizType: 'pet_health', bizId: In(recordIds) });
    }
    await this.recycleHelper.remove(this.petInfoEntity, {
      id: In(petIds),
      userId,
    });
    await this.petInfoEntity.manager.transaction(m => dropLinks(m, userId, 'pet', { profileId: In(petIds) }));
    return petIds;
  }

  /**
   * 年龄与人类年龄换算，不同物种衰老速度不同；体型按最近一次体重判断
   */
  async age(userId: number, petId: number) {
    const pet = await this.detail(userId, petId);
    const birth = pet.birthday || pet.arriveDate;
    if (!birth) return null;
    const months = Math.max(0, moment(today()).diff(moment(birth), 'months'));
    const years = Math.floor(months / 12);
    const restMonths = months % 12;
    let weight = 0;
    if (pet.species === 1) {
      const last = await this.petHealthEntity.findOne({
        where: { petId: pet.id, type: 2 },
        order: { occurDate: 'DESC', id: 'DESC' },
      });
      weight = Number(last?.value || 0);
    }
    return {
      text: years > 0 ? `${years}岁${restMonths}个月` : `${months}个月`,
      months,
      humanAge: humanAge(pet.species, months, weight),
    };
  }

  private profileFields(body: any) {
    const species = Number(body.species);
    const name = String(body.name || '').trim();
    if (!name || name.length > 50) {
      throw new CoolCommException('请填写有效的宠物昵称');
    }
    if (!Number.isInteger(species) || species < 0 || species > 7) {
      throw new CoolCommException('物种无效');
    }
    for (const key of ['birthday', 'arriveDate']) {
      if (body[key] && (!isDate(body[key]) || body[key] > today())) {
        throw new CoolCommException('日期无效');
      }
    }
    return {
      name,
      species,
      breed: body.breed ? String(body.breed).slice(0, 100) : null,
      avatar: body.avatar || null,
      birthday: body.birthday || null,
      arriveDate: body.arriveDate || null,
      gender: [0, 1, 2].includes(Number(body.gender)) ? Number(body.gender) : 0,
      neutered: body.neutered != null && [0, 1, 2].includes(Number(body.neutered))
        ? Number(body.neutered)
        : 2,
      description:
        body.description !== undefined
          ? String(body.description || '').slice(0, 1000)
          : undefined,
    };
  }
}

/**
 * 换算为人类年龄；鸟、鱼、爬宠等差异过大不换算，返回 null
 */
export function humanAge(species: number, months: number, weightKg = 0) {
  const years = months / 12;
  switch (species) {
    // 猫、小型犬：第1年≈15岁，第2年≈24岁，之后每年约4岁
    case 0:
      return cbAge(years, 4);
    case 1:
      return cbAge(years, weightKg >= 25 ? 6 : weightKg >= 10 ? 5 : 4);
    // 兔：第1年≈20岁，之后每年约6岁
    case 2:
      return Math.round(years <= 1 ? years * 20 : 20 + (years - 1) * 6);
    // 仓鼠：寿命2-3年，每月约3岁
    case 3:
      return Math.round(months * 3);
    default:
      return null;
  }
}

function cbAge(years: number, perYear: number) {
  if (years <= 1) return Math.round(years * 15);
  if (years <= 2) return Math.round(15 + (years - 1) * 9);
  return Math.round(24 + (years - 2) * perYear);
}
