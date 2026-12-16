import { dropLinks } from '../../user/service/album';
import { Inject, Provide } from '@midwayjs/core';
import { InjectEntityModel } from '@midwayjs/typeorm';
import { CoolCommException } from '@cool-midway/core';
import { In, Repository } from 'typeorm';
import { PlantInfoEntity } from '../entity/info';
import { PlantCareEntity } from '../entity/care';
import { PlantCareService } from './care';
import { RecycleHelper } from '../../../comm/recycle';
import { isDate, today } from '../../../comm/date';
import { MemberService } from '../../member/service/info';
import { MessageService } from '../../message/service/info';
import { MessageInfoEntity } from '../../message/entity/info';

/**
 * 植物档案服务
 */
@Provide()
export class PlantInfoService {
  @InjectEntityModel(PlantInfoEntity)
  plantInfoEntity: Repository<PlantInfoEntity>;

  @InjectEntityModel(PlantCareEntity)
  plantCareEntity: Repository<PlantCareEntity>;

  @InjectEntityModel(MessageInfoEntity)
  messageInfoEntity: Repository<MessageInfoEntity>;

  @Inject()
  messageService: MessageService;

  @Inject()
  plantCareService: PlantCareService;

  @Inject()
  recycleHelper: RecycleHelper;

  @Inject()
  memberService: MemberService;

  async mine(userId: number) {
    return this.plantInfoEntity.find({
      where: { userId },
      order: { nextWaterDate: 'ASC', id: 'ASC' },
    });
  }

  async detail(userId: number, id: number) {
    const plant = await this.plantInfoEntity.findOneBy({ id: Number(id), userId });
    if (!plant) throw new CoolCommException('植物不存在');
    return plant;
  }

  /**
   * 更新档案；浇水历史只由浇水/撤销接口修改，这里只按新周期重算下次日期
   */
  async update(userId: number, body: any) {
    const plant = await this.plantInfoEntity.findOneBy({
      id: Number(body.id),
      userId,
    });
    if (!plant) throw new CoolCommException('植物不存在');
    const name = String(body.name || '').trim();
    if (!name || name.length > 50) throw new CoolCommException('请填写有效的植物昵称');
    const cycle = Number(body.waterCycleDays ?? plant.waterCycleDays);
    if (!Number.isInteger(cycle) || cycle < 1 || cycle > 365) {
      throw new CoolCommException('浇水周期应为 1–365 天');
    }
    const fertilize = Number(body.fertilizeCycleDays ?? plant.fertilizeCycleDays ?? 0);
    if (!Number.isInteger(fertilize) || fertilize < 0 || fertilize > 365) {
      throw new CoolCommException('施肥周期应为 0–365 天');
    }
    if (body.arriveDate && (!isDate(body.arriveDate) || body.arriveDate > today())) {
      throw new CoolCommException('到家日期无效');
    }
    const status = body.status === undefined ? plant.status : Number(body.status);
    if (![0, 1, 2].includes(status)) throw new CoolCommException('状态无效');
    if (status === 0 && plant.status !== 0) {
      await this.memberService.assertBenefit(userId, 'plantCount');
    }
    const waterRemindTime = body.waterRemindTime === undefined ? plant.waterRemindTime : body.waterRemindTime;
    if (waterRemindTime != null && !/^([01]\d|2[0-3]):[0-5]\d$/.test(waterRemindTime)) {
      throw new CoolCommException('浇水提醒时间无效');
    }
    const speciesName = body.speciesName ?? plant.speciesName ?? null;
    if (speciesName !== plant.speciesName) {
      plant.speciesId = speciesName
        ? (await this.plantCareService.findSpecies({ speciesName }))?.id || null
        : null;
    }
    if (fertilize !== plant.fertilizeCycleDays) plant.nextFertilizeDate = null;
    Object.assign(plant, {
      name,
      speciesName,
      avatar: body.avatar ?? plant.avatar ?? null,
      location: Number(body.location ?? plant.location) || 0,
      arriveDate: body.arriveDate ?? plant.arriveDate ?? null,
      waterCycleDays: cycle,
      waterRemindTime,
      waterOverdueRemind: body.waterOverdueRemind === undefined ? plant.waterOverdueRemind ?? 1 : Number(body.waterOverdueRemind) ? 1 : 0,
      fertilizeCycleDays: fertilize,
      autoSeason:
        body.autoSeason === undefined ? plant.autoSeason ?? 1 : Number(body.autoSeason) ? 1 : 0,
      status,
      description:
        body.description !== undefined
          ? String(body.description || '').slice(0, 1000)
          : plant.description,
    });
    await this.plantCareService.refreshSchedule(plant);
    return this.plantInfoEntity.save(plant);
  }

  /**
   * 修改状态：0正常 1已枯萎 2已送人；非正常的植物不再提醒
   */
  async setStatus(userId: number, id: number, status: number) {
    const plant = await this.plantInfoEntity.findOneBy({ id: Number(id), userId });
    if (!plant) throw new CoolCommException('植物不存在');
    status = Number(status);
    if (![0, 1, 2].includes(status)) throw new CoolCommException('状态无效');
    if (status === plant.status) return plant;
    if (status === 0) await this.memberService.assertBenefit(userId, 'plantCount');
    await this.plantInfoEntity.update(plant.id, { status });
    if (status !== 0) await this.messageService.readBiz(userId, 'plant', plant.id);
    return { ...plant, status };
  }

  /**
   * 删除植物及其全部养护记录
   */
  async remove(userId: number, ids: number[]) {
    const own = await this.plantInfoEntity.find({ where: { id: In(ids), userId } });
    if (!own.length) throw new CoolCommException('植物不存在');
    const plantIds = own.map(p => p.id);
    await this.recycleHelper.remove(this.plantCareEntity, {
      plantId: In(plantIds),
      userId,
    });
    await this.recycleHelper.remove(this.plantInfoEntity, {
      id: In(plantIds),
      userId,
    });
    await this.messageInfoEntity.delete({ userId, bizType: 'plant', bizId: In(plantIds) });
    await this.plantInfoEntity.manager.transaction(m =>
      dropLinks(m, userId, 'plant', { profileId: In(plantIds) })
    );
    return plantIds;
  }
}
