import { Provide } from '@midwayjs/core';
import { InjectEntityModel } from '@midwayjs/typeorm';
import { Repository } from 'typeorm';
import { FamilyMemberEntity } from '../entity/member';
import { PetInfoEntity } from '../../pet/entity/info';
import { PlantInfoEntity } from '../../plant/entity/info';

export const FAMILY_STATUS = { PENDING: 0, JOINED: 1, REMOVED: 2, REVOKED: 3 };

/**
 * 家庭只读访问判断。只依赖实体，供宠物、植物服务注入，避免循环依赖
 */
@Provide()
export class FamilyAccessService {
  @InjectEntityModel(FamilyMemberEntity)
  familyMemberEntity: Repository<FamilyMemberEntity>;

  @InjectEntityModel(PetInfoEntity)
  petInfoEntity: Repository<PetInfoEntity>;

  @InjectEntityModel(PlantInfoEntity)
  plantInfoEntity: Repository<PlantInfoEntity>;

  async isMember(ownerId: number, userId: number) {
    if (!ownerId || !userId || ownerId === userId) return false;
    return (
      (await this.familyMemberEntity.countBy({
        ownerId,
        memberUserId: userId,
        status: FAMILY_STATUS.JOINED,
      })) > 0
    );
  }

  /** 自己的宠物，或主人共享给我的宠物 */
  async readablePet(petId: number, userId: number) {
    const pet = await this.petInfoEntity.findOneBy({ id: Number(petId) });
    if (!pet) return null;
    if (pet.userId === userId) return pet;
    return pet.shared === 1 && (await this.isMember(pet.userId, userId)) ? pet : null;
  }

  async readablePlant(plantId: number, userId: number) {
    const plant = await this.plantInfoEntity.findOneBy({ id: Number(plantId) });
    if (!plant) return null;
    if (plant.userId === userId) return plant;
    return plant.shared === 1 && (await this.isMember(plant.userId, userId)) ? plant : null;
  }
}
