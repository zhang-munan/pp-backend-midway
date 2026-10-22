import * as moment from 'moment';

// 业务日期一律按东八区计算，不依赖服务器 TZ（容器默认 UTC）
const BUSINESS_UTC_OFFSET = 480;

export function now() {
  return moment().utcOffset(BUSINESS_UTC_OFFSET);
}

export function today(): string {
  return now().format('YYYY-MM-DD');
}

export function nowTime(): string {
  return now().format('YYYY-MM-DD HH:mm:ss');
}

export function isDate(value: any): boolean {
  return (
    typeof value === 'string' && moment(value, 'YYYY-MM-DD', true).isValid()
  );
}

export function addDays(date: string, days: number): string {
  return moment(date, 'YYYY-MM-DD').add(days, 'days').format('YYYY-MM-DD');
}

/** a - b 相差的天数 */
export function diffDays(a: string, b: string): number {
  return moment(a, 'YYYY-MM-DD').diff(moment(b, 'YYYY-MM-DD'), 'days');
}

/** 在 YYYY-MM-DD HH:mm:ss 时间上加天数 */
export function addDaysTime(time: string, days: number): string {
  return moment(time, 'YYYY-MM-DD HH:mm:ss').add(days, 'days').format('YYYY-MM-DD HH:mm:ss');
}

/** 1-12 */
export function monthOf(date: string): number {
  return moment(date, 'YYYY-MM-DD').month() + 1;
}
