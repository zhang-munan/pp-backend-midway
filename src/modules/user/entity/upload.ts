import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../../base/entity/base';

@Entity('user_upload')
@Index('idx_user_upload_owner', ['userId'])
@Index('idx_user_upload_object', ['objectKey'], { unique: true })
export class AppUploadEntity extends BaseEntity {
  @Column({ comment: '用户ID' })
  userId: number;

  @Column({ length: 200, comment: '存储对象键' })
  objectKey: string;

  @Column({ length: 500, nullable: true, comment: '上传完成后写入访问地址' })
  url: string | null;

  @Column({ comment: '文件字节数' })
  sizeBytes: number;

  @Column({ length: 40, comment: '文件 MIME 类型' })
  mimeType: string;

  @Column({ length: 24, default: 'general', comment: '业务用途' })
  purpose: string;

  @Column({ length: 40, comment: '存储类型' })
  storage: string;
}
