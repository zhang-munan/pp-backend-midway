import { Inject, Provide } from '@midwayjs/core';
import { CoolEventManager, EVENT } from '@cool-midway/core';
import { FindOptionsWhere, Repository } from 'typeorm';

/**
 * 业务删除：先写入回收站再物理删除，与 cool 通用 delete 在 softDelete 开启时的行为一致
 */
@Provide()
export class RecycleHelper {
  @Inject()
  coolEventManager: CoolEventManager;

  @Inject()
  ctx;

  async remove<T extends { id: number }>(
    repository: Repository<T>,
    where: FindOptionsWhere<T> | FindOptionsWhere<T>[]
  ) {
    const data = await repository.find({ where });
    if (!data.length) return 0;
    this.coolEventManager.emit(EVENT.SOFT_DELETE, {
      data,
      ctx: this.ctx,
      entity: repository,
    });
    await repository.delete(data.map(e => e.id) as any);
    return data.length;
  }
}
