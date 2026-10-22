import { Provide, Inject } from '@midwayjs/core';
import { InjectEntityModel } from '@midwayjs/typeorm';
import { Repository } from 'typeorm';
import { PlantInfoEntity } from '../entity/info';
import { PlantCareEntity } from '../entity/care';
import { PlantSpeciesEntity } from '../entity/species';
import * as moment from 'moment';

/**
 * 植物养护服务
 */
@Provide()
export class PlantCareService {
  @InjectEntityModel(PlantInfoEntity)
  plantInfoEntity: Repository<PlantInfoEntity>;

  @InjectEntityModel(PlantCareEntity)
  plantCareEntity: Repository<PlantCareEntity>;

  @InjectEntityModel(PlantSpeciesEntity)
  plantSpeciesEntity: Repository<PlantSpeciesEntity>;

  /**
   * 添加植物：按品种库或默认周期初始化浇水计划
   */
  async addPlant(userId: number, data: any) {
    if (!data.name?.trim()) throw new Error('请填写植物昵称');
    // A user supplied cycle takes precedence over the species suggestion.
    let cycle = data.waterCycleDays != null ? Number(data.waterCycleDays) : 5;
    if (data.waterCycleDays == null && data.speciesName) {
      const species = await this.plantSpeciesEntity
        .createQueryBuilder('s')
        .where('s.name = :name', { name: data.speciesName })
        .getOne();
      if (species) cycle = species.waterCycleDays;
    }
    if (!Number.isInteger(cycle) || cycle < 1 || cycle > 365) {
      throw new Error('浇水周期应为 1–365 天');
    }
    const today = moment().format('YYYY-MM-DD');
    const lastWaterDate = data.lastWaterDate || null;
    if (lastWaterDate && (!moment(lastWaterDate, 'YYYY-MM-DD', true).isValid() || lastWaterDate > today)) {
      throw new Error('请填写有效的上次浇水日期');
    }
    const plant = await this.plantInfoEntity.save({
      name: data.name.trim(), speciesName: data.speciesName,
      avatar: data.avatar, location: data.location ?? 0,
      arriveDate: data.arriveDate || null,
      description: data.description,
      fertilizeCycleDays: Number(data.fertilizeCycleDays) || 0,
      userId,
      waterCycleDays: cycle,
      lastWaterDate,
      nextWaterDate: lastWaterDate
        ? moment(lastWaterDate).add(cycle, 'days').format('YYYY-MM-DD')
        : today,
    });
    // Creating an archive must not fabricate a watering event.
    if (lastWaterDate) {
      await this.plantCareEntity.save({
        userId, plantId: plant.id, type: 0,
        occurDate: lastWaterDate, remark: '建档时填写的上次浇水',
      });
    }
    return plant;
  }

  /**
   * 浇水打卡：更新档案并生成记录
   */
  async water(userId: number, plantId: number, date?: string) {
    const plant = await this.plantInfoEntity.findOneBy({
      id: plantId,
      userId,
    });
    if (!plant) throw new Error('植物不存在');
    const today = date || moment().format('YYYY-MM-DD');
    if (!moment(today, 'YYYY-MM-DD', true).isValid() || today > moment().format('YYYY-MM-DD')) {
      throw new Error('浇水日期无效');
    }
    if (plant.lastWaterDate === today) return { nextWaterDate: plant.nextWaterDate };
    plant.lastWaterDate = today;
    plant.nextWaterDate = moment(today)
      .add(plant.waterCycleDays, 'days')
      .format('YYYY-MM-DD');
    await this.plantInfoEntity.save(plant);
    await this.plantCareEntity.save({
      userId,
      plantId,
      type: 0,
      occurDate: today,
    });
    return { nextWaterDate: plant.nextWaterDate };
  }

  /**
   * 撤销今日浇水（误点）
   */
  async undoWater(userId: number, plantId: number) {
    const today = moment().format('YYYY-MM-DD');
    await this.plantCareEntity.delete({
      userId,
      plantId,
      type: 0,
      occurDate: today,
    });
    const plant = await this.plantInfoEntity.findOneBy({ id: plantId, userId });
    if (plant) {
      // 回退到上一次浇水记录
      const last = await this.plantCareEntity.findOne({
        where: { plantId, type: 0, userId },
        order: { occurDate: 'DESC' },
      });
      plant.lastWaterDate = last?.occurDate || null;
      plant.nextWaterDate = plant.lastWaterDate
        ? moment(plant.lastWaterDate)
            .add(plant.waterCycleDays, 'days')
            .format('YYYY-MM-DD')
        : moment(plant.createTime).format('YYYY-MM-DD');
      await this.plantInfoEntity.save(plant);
    }
    return true;
  }

  /**
   * 待浇水列表（今天该浇 + 已超期）
   */
  async waterReminders(userId: number) {
    const today = moment().format('YYYY-MM-DD');
    const plants = await this.plantInfoEntity.find({
      where: { userId, status: 0 },
    });
    return plants
      .filter(p => p.nextWaterDate && p.nextWaterDate <= today)
      .map(p => ({
        id: p.id,
        name: p.name,
        speciesName: p.speciesName,
        avatar: p.avatar,
        location: p.location,
        nextWaterDate: p.nextWaterDate,
        overdueDays: moment(today).diff(moment(p.nextWaterDate), 'days'),
      }))
      .sort((a, b) => b.overdueDays - a.overdueDays);
  }

  /**
   * 养护时间线
   */
  async timeline(userId: number, plantId: number) {
    return this.plantCareEntity.find({
      where: { userId, plantId },
      order: { occurDate: 'DESC', id: 'DESC' },
    });
  }
}
