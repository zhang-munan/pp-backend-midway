import { Config, Inject, Provide } from '@midwayjs/core';
import { BaseService, CoolCommException } from '@cool-midway/core';
import { InjectEntityModel } from '@midwayjs/typeorm';
import { Equal, Repository } from 'typeorm';
import { UserInfoEntity } from '../entity/info';
import { UserWxService } from './wx';
import * as jwt from 'jsonwebtoken';
import { UserWxEntity } from '../entity/wx';
import { BaseSysLoginService } from '../../base/service/sys/login';
import { UserSmsService } from './sms';
import { v1 as uuid } from 'uuid';
import * as md5 from 'md5';
import { PluginService } from '../../plugin/service/info';
import { UserAccountService } from './account';

/**
 * 登录
 */
@Provide()
export class UserLoginService extends BaseService {
  @InjectEntityModel(UserInfoEntity)
  userInfoEntity: Repository<UserInfoEntity>;

  @InjectEntityModel(UserWxEntity)
  userWxEntity: Repository<UserWxEntity>;

  @Inject()
  userWxService: UserWxService;

  @Config('module.user.jwt')
  jwtConfig;

  @Inject()
  baseSysLoginService: BaseSysLoginService;

  @Inject()
  pluginService: PluginService;

  @Inject()
  userSmsService: UserSmsService;

  @Inject()
  userAccountService: UserAccountService;

  /**
   * 发送手机验证码
   * @param phone
   * @param captchaId
   * @param code
   */
  async smsCode(phone, captchaId, code) {
    if (!/^1[3-9]\d{9}$/.test(phone || '')) {
      throw new CoolCommException('请输入正确的手机号');
    }
    // 固定验证码模式不需要图片验证，也不产生短信发送或缓存操作。
    if (!this.userSmsService.usesRealCode()) return;
    // 1、检查图片验证码  2、发送短信验证码
    const check = await this.baseSysLoginService.captchaCheck(captchaId, code);
    if (!check) {
      throw new CoolCommException('图片验证码错误');
    }
    await this.userSmsService.sendSms(phone);
  }

  /**
   *  手机验证码登录
   * @param phone
   * @param smsCode
   */
  async phoneVerifyCode(phone, smsCode, promotionCode?: string) {
    if (!/^1[3-9]\d{9}$/.test(phone || '')) {
      throw new CoolCommException('请输入正确的手机号');
    }
    // 1、检查短信验证码  2、登录
    const check = await this.userSmsService.checkCode(phone, smsCode);
    if (check) {
      return await this.phone(phone, promotionCode);
    } else {
      throw new CoolCommException('验证码错误');
    }
  }

  /**
   * 小程序手机号登录
   * @param code
   * @param encryptedData
   * @param iv
   */
  async miniPhone(code, encryptedData?, iv?, promotionCode?: string, phoneCode?: string) {
    const wxPhone = await this.userWxService.miniPhone(code, encryptedData, iv, phoneCode);
    const user = await this.userAccountService.loginMiniPhone(wxPhone);
    return this.token({ id: user.id });
  }

  /**
   * 手机号一键登录
   * @param access_token
   * @param openid
   */
  async uniPhone(access_token, openid, appId) {
    const instance: any = await this.pluginService.getInstance('uniphone');
    const phone = await instance.getPhone(access_token, openid, appId);
    if (phone) {
      return await this.phone(phone);
    } else {
      throw new CoolCommException('获得手机号失败，请检查配置');
    }
  }

  /**
   * 手机登录
   * @param phone
   * @returns
   */
  async phone(phone: string, promotionCode?: string) {
    let user: any = await this.userInfoEntity.findOneBy({
      phone: Equal(phone),
    });
    if (!user) {
      user = {
        phone,
        unionid: phone,
        loginType: 2,
        nickName: phone.replace(/^(\d{3})\d{4}(\d{4})$/, '$1****$2'),
      };
      user = await this.userInfoEntity.save(user);
    }
        return this.token({ id: user.id });
  }

  /**
   * 公众号登录。H5 在微信内用 snsapi_userinfo 静默拿到 code 后走这里，
   * 通过 unionid 与小程序用户打通为同一 user_info。
   * @param code
   */
  async mp(code: string) {
    if (!code) {
      throw new CoolCommException('微信授权code不能为空');
    }
    const wxUserInfo = await this.userWxService.mpSilentUserInfo(code);
    if (!wxUserInfo?.openid) {
      throw new CoolCommException('微信登录失败');
    }
    const saved = await this.saveWxInfo(
      {
        openid: wxUserInfo.openid,
        unionid: wxUserInfo.unionid || wxUserInfo.openid,
        avatarUrl: wxUserInfo.avatarUrl,
        nickName: wxUserInfo.nickName,
        gender: wxUserInfo.gender,
        city: wxUserInfo.city,
        province: wxUserInfo.province,
        country: wxUserInfo.country,
      },
      1
    );
    return this.wxLoginToken(saved);
  }

  /**
   * 微信APP授权登录
   * @param code
   */
  async wxApp(code: string) {
    let wxUserInfo = await this.userWxService.appUserInfo(code);
    if (wxUserInfo) {
      delete wxUserInfo.privilege;
      wxUserInfo = await this.saveWxInfo(
        {
          openid: wxUserInfo.openid,
          unionid: wxUserInfo.unionid,
          avatarUrl: wxUserInfo.headimgurl,
          nickName: wxUserInfo.nickname,
          gender: wxUserInfo.sex,
          city: wxUserInfo.city,
          province: wxUserInfo.province,
          country: wxUserInfo.country,
        },
        1
      );
      return this.wxLoginToken(wxUserInfo);
    } else {
      throw new Error('微信登录失败');
    }
  }

  /**
   * 保存微信信息
   * @param wxUserInfo
   * @param type
   * @returns
   */
  async saveWxInfo(wxUserInfo, type) {
    const find: any = { openid: wxUserInfo.openid };
    let wxInfo: any = await this.userWxEntity.findOneBy(find);
    if (wxInfo) {
      wxUserInfo.id = wxInfo.id;
      // 合并账号后保留 openid 到主账号的映射，避免公众号再次登录创建分身。
      if (wxInfo.unionid && wxInfo.unionid !== wxUserInfo.unionid) {
        const owner = await this.userInfoEntity.findOneBy({ unionid: wxInfo.unionid });
        if (owner) wxUserInfo.unionid = owner.unionid;
      }
    }
    return this.userWxEntity.save({
      ...wxUserInfo,
      type,
    });
  }

  /**
   * 小程序登录
   * @param code
   * @param encryptedData
   * @param iv
   */
  async mini(code, encryptedData, iv) {
    let wxUserInfo = await this.userWxService.miniUserInfo(
      code,
      encryptedData,
      iv
    );
    if (wxUserInfo) {
      // 保存
      wxUserInfo = await this.saveWxInfo(wxUserInfo, 0);
      return await this.wxLoginToken(wxUserInfo);
    }
  }

  /**
   * 仅允许已绑定手机号的小程序账号恢复登录，首次登录必须走手机号授权。
   */
  async miniCode(code: string) {
    const session: any = await this.userWxService.miniSession(code);
    if (!session || session.errcode || !session.openid) {
      throw new CoolCommException(session?.errmsg || '微信登录失败');
    }

    const user = await this.userAccountService.findWechatUser(this.userInfoEntity.manager, session);
    if (!user?.phone) throw new CoolCommException('请先授权微信手机号后登录');
    await this.saveWxInfo({ openid: session.openid, unionid: user.unionid }, 0);
    return this.token({ id: user.id });
  }

  /**
   * 为当前微信用户绑定手机号。若手机号属于旧版手机号登录账号，则接管该账号，
   * 保留其订单、消息和会话等全部 userId 关联数据。
   */
  async bindPhone(
    userId: number,
    phone: string,
    smsCode: string,
    promotionCode?: string
  ) {
    const valid = await this.userSmsService.checkCode(phone, smsCode);
    if (!valid) throw new CoolCommException('验证码错误');
    const user = await this.userAccountService.bindPhone(userId, phone);
    return this.token({ id: user.id });
  }

  /** 为当前用户绑定微信授权手机号。 */
  async bindMiniPhone(
    userId: number,
    code: string,
    encryptedData: string,
    iv: string,
    promotionCode?: string,
    phoneCode?: string
  ) {
    const wxPhone = await this.userWxService.miniPhone(code, encryptedData, iv, phoneCode);
    if (!wxPhone?.phone)
      throw new CoolCommException('获得手机号失败，请检查配置');
    const user = await this.userAccountService.bindPhone(userId, wxPhone.phone);
    return this.token({ id: user.id });
  }

  /**
   * 微信登录 获得token
   * @param wxUserInfo 微信用户信息
   * @returns
   */
  async wxLoginToken(wxUserInfo) {
    const unionid = wxUserInfo.unionid ? wxUserInfo.unionid : wxUserInfo.openid;
    let userInfo: any = await this.userInfoEntity.findOneBy({ unionid });
    if (!userInfo) {
      let avatarUrl = wxUserInfo.avatarUrl || null;
      if (avatarUrl) {
        try {
          const file = await this.pluginService.getInstance('upload');
          avatarUrl = await file.downAndUpload(avatarUrl, uuid() + '.png');
        } catch (e) {
          // 静默授权没有头像，或头像下载失败时不影响登录
        }
      }
      userInfo = await this.userInfoEntity.save({
        unionid,
        nickName: wxUserInfo.nickName || '微信用户',
        avatarUrl,
        gender: wxUserInfo.gender || 0,
        loginType: wxUserInfo.type ?? 1,
      });
    }
    return this.token({ id: userInfo.id });
  }

  /**
   * 刷新token
   * @param refreshToken
   */
  async refreshToken(refreshToken) {
    try {
      const info = jwt.verify(refreshToken, this.jwtConfig.secret);
      if (!info['isRefresh']) {
        throw new CoolCommException('token类型非refreshToken');
      }
      const userInfo = await this.userInfoEntity.findOneBy({
        id: info['id'],
      });
      if (!userInfo || userInfo.status !== 1) throw new Error('账号已失效');
      return this.token({ id: userInfo.id });
    } catch (e) {
      throw new CoolCommException(
        '刷新token失败，请检查refreshToken是否正确或过期'
      );
    }
  }

  /**
   * 密码登录
   * @param phone
   * @param password
   */
  async password(phone, password) {
    const user = await this.userInfoEntity.findOneBy({ phone });

    if (user && user.password == md5(password)) {
      return this.token({
        id: user.id,
      });
    } else {
      throw new CoolCommException('账号或密码错误');
    }
  }

  /**
   * 获得token
   * @param info
   * @returns
   */
  async token(info) {
    const { expire, refreshExpire } = this.jwtConfig;
    return {
      expire,
      token: await this.generateToken(info),
      refreshExpire,
      refreshToken: await this.generateToken(info, true),
    };
  }

  /**
   * 生成token
   * @param tokenInfo 信息
   * @param roleIds 角色集合
   */
  async generateToken(info, isRefresh = false) {
    const { expire, refreshExpire, secret } = this.jwtConfig;
    const user = await this.userInfoEntity.findOneBy({ id: Equal(info.id) });
    if (!user || user.status !== 1) throw new CoolCommException('账号已被禁用或注销');
    const tokenInfo = {
      isRefresh,
      ...info,
      tenantId: user?.tenantId,
    };
    return jwt.sign(tokenInfo, secret, {
      expiresIn: isRefresh ? refreshExpire : expire,
    });
  }
}
