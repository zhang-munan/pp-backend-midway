import { ALL, Config, Middleware } from '@midwayjs/core';
import { NextFunction, Context } from '@midwayjs/koa';
import { IMiddleware, Init, Inject } from '@midwayjs/core';
import * as jwt from 'jsonwebtoken';
import * as _ from 'lodash';
import { CoolCommException, CoolUrlTagData, TagTypes } from '@cool-midway/core';
import { Utils } from '../../../comm/utils';
import { InjectEntityModel } from '@midwayjs/typeorm';
import { Repository } from 'typeorm';
import { presentMedia } from '../service/private_media';
import { UserInfoEntity } from '../entity/info';

/**
 * 用户
 */
@Middleware()
export class UserMiddleware implements IMiddleware<Context, NextFunction> {
  @Config(ALL)
  coolConfig;

  @Inject()
  coolUrlTagData: CoolUrlTagData;

  @Config('module.user.jwt')
  jwtConfig;

  ignoreUrls: string[] = [];

  @Config('koa.globalPrefix')
  prefix;

  @Inject()
  utils: Utils;

  @InjectEntityModel(UserInfoEntity)
  userInfoEntity: Repository<UserInfoEntity>;

  @Init()
  async init() {
    this.ignoreUrls = this.coolUrlTagData.byKey(TagTypes.IGNORE_TOKEN, 'app');
  }

  resolve() {
    return async (ctx: Context, next: NextFunction) => {
      let { url } = ctx;
      url = url.replace(this.prefix, '').split('?')[0];
      if (_.startsWith(url, '/app/')) {
        const token = ctx.get('Authorization');
        try {
          ctx.user = jwt.verify(token, this.jwtConfig.secret);

          if (ctx.user.isRefresh) {
            ctx.user = null;
          }
        } catch (error) {
          ctx.user = null;
        }
        // 使用matchUrl方法来检查URL是否应该被忽略
        const isIgnored = this.ignoreUrls.some(pattern =>
          this.utils.matchUrl(pattern, url)
        );
        if (isIgnored) {
          await next();
          return;
        } else {
          const activeUser = ctx.user?.id
            ? await this.userInfoEntity.findOneBy({
                id: ctx.user.id,
                status: 1,
              })
            : null;
          if (!activeUser) {
            ctx.user = null;
            ctx.status = 401;
            throw new CoolCommException('登录失效~');
          }
        }
      }
      const result = await next();
      const body = (ctx.body || result) as { code?: number; data?: unknown };
      if (
        ctx.user?.id &&
        /^\/app\/(user\/album|pet|plant|care)\//.test(url) &&
        body?.code === 1000 &&
        body.data
      ) {
        const base =
          process.env.ALBUM_API_BASE ||
          process.env.UPLOAD_DOMAIN ||
          'http://127.0.0.1:' + this.coolConfig.koa.port;
        body.data = presentMedia(
          body.data,
          Number(ctx.user.id),
          this.jwtConfig.secret,
          base.replace(/\/+$/, '')
        );
      }
    };
  }
}
