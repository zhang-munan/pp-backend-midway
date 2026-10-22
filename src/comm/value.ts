/** 系统参数里的布尔开关可能以 true / 1 / "1" / "true" 存储 */
export function isTrue(value: any) {
  return value === true || value === 1 || value === '1' || value === 'true';
}
