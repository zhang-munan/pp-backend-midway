import { Provide, Inject, Get, Post, Query, Config } from '@midwayjs/core';
import {
  CoolController,
  BaseController,
  CoolEps,
  TagTypes,
  CoolUrlTag,
  CoolTag,
} from '@cool-midway/core';
import { Context } from '@midwayjs/koa';
import { BaseSysParamService } from '../../service/sys/param';
import { AppUploadService } from '../../../user/service/upload';

/**
 * App 通用接口，参数和实体信息可匿名访问，上传和用量需要登录。
 */
@CoolUrlTag()
@Provide()
@CoolController()
export class BaseAppCommController extends BaseController {
  @Inject()
  appUploadService: AppUploadService;

  @Inject()
  ctx: Context;

  @Config('module.base.allowKeys')
  allowKeys: string[];

  @Inject()
  eps: CoolEps;

  @Inject()
  baseSysParamService: BaseSysParamService;

  @CoolTag(TagTypes.IGNORE_TOKEN)
  @Get('/param', { summary: '参数配置' })
  async param(@Query('key') key: string) {
    if (!this.allowKeys.includes(key)) {
      return this.fail('非法操作');
    }
    return this.ok(await this.baseSysParamService.dataByKey(key));
  }

  /**
   * 实体信息与路径
   * @returns
   */
  @CoolTag(TagTypes.IGNORE_TOKEN)
  @Get('/eps', { summary: '实体信息与路径' })
  public async getEps() {
    return this.ok(this.eps.app);
  }

  /**
   * 文件上传
   */
  @Post('/upload', { summary: '上传用户图片或视频' })
  async upload() {
    try {
      const files = this.ctx.files;
      const file = files?.[0];
      if (files?.length !== 1 || file?.fieldName !== 'file' || typeof file.data !== 'string') {
        return this.fail('请选择一个文件上传');
      }
      const url = await this.appUploadService.upload(
        this.ctx.user?.id,
        file.data,
        this.ctx.fields?.purpose,
        Number(this.ctx.fields?.slot),
        String(this.ctx.fields?.video) === '1'
      );
      return this.ok(url);
    } finally {
      await this.ctx.cleanupRequestFiles?.();
    }
  }

  /**
   * 旧客户端通过此接口判断是否将文件发给业务 API。
   */
  @Get('/uploadMode', { summary: '文件上传模式' })
  async uploadMode() {
    return this.ok({ mode: 'local', type: 'local' });
  }

  @Get('/uploadUsage', { summary: '当前用户的图片空间用量' })
  async uploadUsage() {
    return this.ok(await this.appUploadService.usage(this.ctx.user?.id));
  }
}
