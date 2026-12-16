import {
  BaseController,
  CoolController,
  CoolUrlTag,
  CoolTag,
  TagTypes,
} from '@cool-midway/core';
import { Inject, Get, Post, Body, Config } from '@midwayjs/core';
import { AlbumService } from '../../service/album';
import { AppUploadService } from '../../service/upload';
import { PluginService } from '../../../plugin/service/info';
import { verifyMedia, streamLocal } from '../../service/private_media';
@CoolUrlTag()
@CoolController({ api: [], prefix: '/app/user/album' })
export class AppAlbumController extends BaseController {
  @Inject() ctx;
  @Inject() albumService: AlbumService;
  @Inject() appUploadService: AppUploadService;
  @Inject() pluginService: PluginService;
  @Config('module.user.jwt') jwtConfig;
  @CoolTag(TagTypes.IGNORE_TOKEN)
  @Get('/media')
  async media() {
    const ctx = this.ctx,
      key = ctx.query.key;
    const uid = verifyMedia(ctx.query, this.jwtConfig.secret);
    const file = uid && (await this.albumService.readableFile(uid, key));
    if (!file) {
      ctx.status = 403;
      return;
    }
    ctx.set('Cache-Control', 'private, no-store');
    if (file.storage === 'local') {
      try {
        await streamLocal(
          ctx,
          key,
          file.objectKey === key ? file.mimeType : 'image/jpeg'
        );
      } catch {
        ctx.status = 404;
      }
      return;
    }
    const storage = await this.pluginService.getInstance('upload');
    const mode = await storage.getMode();
    if ((mode.type || mode.mode) !== file.storage) {
      ctx.status = 404;
      return;
    }
    const client = await storage.getMetaFileObj();
    ctx.redirect(
      client.signatureUrl(key, { expires: 300 }).replace(/^http:/, 'https:')
    );
  }
  @Get('/list') async list() {
    return this.ok(
      await this.albumService.list(this.ctx.user.id, this.ctx.query)
    );
  }
  @Get('/summary') async summary() {
    return this.ok(await this.albumService.summary(this.ctx.user.id));
  }
  @Get('/files') async files() {
    const q = this.ctx.query;
    return this.ok(
      await this.albumService.files(
        this.ctx.user.id,
        q.kind,
        Number(q.profileId),
        Number(q.page)
      )
    );
  }
  @Post('/reserve') async reserve(@Body('sizes') sizes: number[]) {
    return this.ok(
      await this.appUploadService.reserve(this.ctx.user.id, sizes)
    );
  }
  @Post('/cancel') async cancel(@Body('ids') ids: number[]) {
    await this.appUploadService.cancel(this.ctx.user.id, ids);
    return this.ok(true);
  }
  @Post('/add') async addMedia(@Body() data: any) {
    return this.ok(await this.albumService.add(this.ctx.user.id, data));
  }
  @Post('/clean') async clean(@Body('id') id: number) {
    return this.ok(await this.albumService.clean(this.ctx.user.id, Number(id)));
  }
  @Post('/remove') async remove(@Body() data: any) {
    return this.ok(
      await this.albumService.remove(
        this.ctx.user.id,
        data.ids,
        data.detach === true
      )
    );
  }
}
