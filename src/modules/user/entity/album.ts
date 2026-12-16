import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../../base/entity/base';

@Entity('album_item')
@Index(['userId', 'kind', 'profileId', 'day'])
@Index(['uploadId', 'kind', 'profileId', 'recordId'], { unique: true })
export class AlbumItemEntity extends BaseEntity {
  @Column() userId: number;
  @Column() uploadId: number;
  @Column({ length: 8 }) kind: string;
  @Column() profileId: number;
  @Column({ length: 12 }) source: string;
  @Column({ default: 0 }) recordId: number;
  @Column({ length: 10 }) day: string;
  @Column({ default: 0 }) hidden: number;
}
