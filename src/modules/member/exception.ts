import { BaseException } from '@cool-midway/core';

/** 小程序据此弹出开通会员引导 */
export const PLUS_REQUIRED_CODE = 2001;

export class PlusRequiredException extends BaseException {
  constructor(message: string) {
    super('PlusRequiredException', PLUS_REQUIRED_CODE, message);
  }
}
