import { Provide, Inject } from '@midwayjs/core';
import { InjectEntityModel } from '@midwayjs/typeorm';
import { Repository } from 'typeorm';
import { PetInfoEntity } from '../entity/info';
import { PetHealthEntity } from '../entity/health';
import * as moment from 'moment';

/**
 * 宠物健康服务
 */
@Provide()
export class PetHealthService {
  @InjectEntityModel(PetInfoEntity)
  petInfoEntity: Repository<PetInfoEntity>;

  @InjectEntityModel(PetHealthEntity)
  petHealthEntity: Repository<PetHealthEntity>;

  /**
   * 校验宠物归属
   */
  async checkOwner(petId: number, userId: number) {
    const pet = await this.petInfoEntity.findOneBy({ id: petId, userId });
    return pet;
  }

  /**
   * 新增健康记录：自动计算下次日期（疫苗/驱虫）
   */
  async addRecord(userId: number, data: any) {
    const pet = await this.checkOwner(data.petId, userId);
    if (!pet) throw new Error('宠物不存在');

    // 有周期类型的记录自动推算下次日期
    let nextDate: string = null;
    if (data.cycleDays && data.cycleDays > 0 && data.occurDate) {
      nextDate = moment(data.occurDate)
        .add(data.cycleDays, 'days')
        .format('YYYY-MM-DD');
    }
    const record = await this.petHealthEntity.save({
      ...data,
      userId,
      nextDate,
    });
    return record;
  }

  /**
   * 按宠物获取健康记录（可按类型过滤）
   */
  async listByPet(userId: number, petId: number, type?: number) {
    const where: any = { userId, petId };
    if (type !== undefined && type !== null) where.type = type;
    return this.petHealthEntity.find({
      where,
      order: { occurDate: 'DESC', id: 'DESC' },
    });
  }

  /**
   * 体重曲线（按时间正序）
   */
  async weightCurve(userId: number, petId: number) {
    const list = await this.petHealthEntity.find({
      where: { userId, petId, type: 2 },
      order: { occurDate: 'ASC' },
    });
    return list.map(i => ({
      date: i.occurDate,
      value: Number(i.value),
    }));
  }

  /**
   * 待办提醒：即将到期/已过期的疫苗与驱虫（默认未来7天内 + 已超期）
   */
  async reminders(userId: number, days = 7) {
    const today = moment().format('YYYY-MM-DD');
    const deadline = moment()
      .add(days, 'days')
      .format('YYYY-MM-DD');
    const qb = this.petHealthEntity
      .createQueryBuilder('h')
      .where('h.userId = :userId', { userId })
      .andWhere('h.type IN (:...types)', { types: [0, 1] }) // 疫苗/驱虫
      .andWhere('h.nextDate IS NOT NULL')
      .andWhere('h.nextDate <= :deadline', { deadline })
      .orderBy('h.nextDate', 'ASC');
    const list = await qb.getMany();
    // 关联宠物信息
    const petIds = [...new Set(list.map(i => i.petId))];
    const pets = petIds.length
      ? await this.petInfoEntity.findByIds(petIds)
      : [];
    const petMap = {};
    pets.forEach(p => (petMap[p.id] = p));
    return list.map(i => ({
      id: i.id,
      petId: i.petId,
      petName: petMap[i.petId]?.name || '',
      petAvatar: petMap[i.petId]?.avatar || '',
      type: i.type,
      itemName: i.itemName,
      nextDate: i.nextDate,
      // 状态：0已超期 1今天 2即将到期
      status:
        i.nextDate < today ? 0 : i.nextDate === today ? 1 : 2,
      daysLeft: moment(i.nextDate).diff(moment(today), 'days'),
    }));
  }

  /**
   * 完成循环提醒（打卡：生成新记录并滚动下次日期）
   */
  async doneCycle(userId: number, recordId: number, occurDate?: string) {
    const record = await this.petHealthEntity.findOneBy({
      id: recordId,
      userId,
    });
    if (!record) throw new Error('记录不存在');
    const date = occurDate || moment().format('YYYY-MM-DD');
    // 新增一条今日完成记录，继承周期
    return this.addRecord(userId, {
      petId: record.petId,
      type: record.type,
      itemName: record.itemName,
      subType: record.subType,
      occurDate: date,
      value: record.value,
      unit: record.unit,
      cycleDays: record.cycleDays,
      remark: record.remark,
    });
  }
}
