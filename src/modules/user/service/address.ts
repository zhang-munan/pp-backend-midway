import { Init, Inject, Provide } from '@midwayjs/core';
import { BaseService, CoolCommException } from '@cool-midway/core';
import { Equal, In, Repository } from 'typeorm';
import { UserAddressEntity } from '../entity/address';
import { InjectEntityModel } from '@midwayjs/typeorm';
import { toIds } from '../../../comm/ids';

/**
 * 地址
 */
@Provide()
export class UserAddressService extends BaseService {
  @InjectEntityModel(UserAddressEntity)
  userAddressEntity: Repository<UserAddressEntity>;

  @Inject()
  ctx;

  @Init()
  async init() {
    await super.init();
    this.setEntity(this.userAddressEntity);
  }

  /**
   * App 端请求时的当前用户，管理端为空
   */
  private get appUserId(): number | undefined {
    return this.ctx?.user?.id;
  }

  /**
   * 列表信息
   */
  async list(query?, option?, connectionName?) {
    if (!this.appUserId) return super.list(query, option, connectionName);
    return this.userAddressEntity
      .createQueryBuilder()
      .where('userId = :userId ', { userId: this.appUserId })
      .addOrderBy('isDefault', 'DESC')
      .getMany();
  }

  async info(id: any, infoIgnoreProperty?: string[]) {
    const info = await super.info(id, infoIgnoreProperty);
    if (this.appUserId && info?.userId !== this.appUserId) {
      throw new CoolCommException('地址不存在');
    }
    return info;
  }

  /**
   * App 端只能修改、删除自己的地址
   */
  async modifyBefore(data: any, type: 'add' | 'update' | 'delete') {
    if (!this.appUserId) return;
    if (type === 'add') {
      data.userId = this.appUserId;
      return;
    }
    const ids = type === 'delete' ? toIds(undefined, data) : toIds(data.id);
    const count = ids.length
      ? await this.userAddressEntity.countBy({ id: In(ids), userId: this.appUserId })
      : 0;
    if (!ids.length || count !== ids.length) {
      throw new CoolCommException('地址不存在');
    }
    if (type === 'update') data.userId = this.appUserId;
  }

  /**
   * 修改之后
   * @param data
   * @param type
   */
  async modifyAfter(data: any, type: 'add' | 'update' | 'delete') {
    if (type == 'add' || type == 'update') {
      if (data.isDefault) {
        await this.userAddressEntity
          .createQueryBuilder()
          .update()
          .set({ isDefault: false })
          .where('userId = :userId ', { userId: data.userId ?? this.appUserId })
          .andWhere('id != :id', { id: data.id })
          .execute();
      }
    }
  }

  /**
   * 默认地址
   */
  async default(userId) {
    return await this.userAddressEntity.findOneBy({
      userId: Equal(userId),
      isDefault: true,
    });
  }
}
