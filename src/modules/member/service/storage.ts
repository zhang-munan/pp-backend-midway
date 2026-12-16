import { CoolCommException } from '@cool-midway/core';
import { EntityManager } from 'typeorm';
import { MemberInfoEntity } from '../entity/info';
import { OrderInfoEntity } from '../../order/entity/info';
import { AppUploadEntity } from '../../user/entity/upload';

export const MB = 1000000;
export const PACK = 3;
export const PACK_ORDER = 2;
export const BASE_MB = [1000, 3000, 5000];
export const DAY = 86400000;
export const FREE_MB =
  Number.isSafeInteger(Number(process.env.FREE_STORAGE_MB)) &&
  Number(process.env.FREE_STORAGE_MB) > 0
    ? Number(process.env.FREE_STORAGE_MB)
    : 500;
export const epoch = (s: string) =>
  s ? Date.parse(String(s).replace(' ', 'T') + '+08:00') : 0;
export const localTime = (n: number) =>
  new Date(n + 28800000).toISOString().slice(0, 19).replace('T', ' ');

export interface Term {
  orderId?: number;
  plan: number;
  mb: number;
  end: number;
}
export function remaining(
  member: Partial<MemberInfoEntity>,
  at: number
): Term[] {
  const expiry = epoch(member?.expireTime);
  const terms: Term[] = Array.isArray(member?.storageTerms)
    ? member.storageTerms
    : [];
  // 老会员缺少明细时保留原到期时间，按年卡额度保护。
  if (!terms.length && expiry > at)
    return [{ plan: 1, mb: BASE_MB[1], end: expiry }];
  return terms.filter(t => t.end > at).map(t => ({ ...t }));
}
export function extend(
  terms: Term[],
  at: number,
  plan: number,
  mb: number,
  days: number,
  orderId?: number
) {
  const end = terms[terms.length - 1]?.end || at;
  return [...terms, { plan, mb, orderId, end: end + days * DAY }];
}
export function refundTerms(terms: Term[], at: number, orderId: number) {
  let cursor = at,
    previous = at;
  const kept: Term[] = [];
  for (const t of terms) {
    if (Number(t.orderId) !== Number(orderId)) {
      cursor += t.end - previous;
      kept.push({ ...t, end: cursor });
    }
    previous = t.end;
  }
  return kept;
}
export function baseAt(member: Partial<MemberInfoEntity>, at: number) {
  if (Number(member?.isLifetime) === 1)
    return {
      plan: 2,
      mb: Number(member.lifetimeMB) || BASE_MB[2],
      until: null,
    };
  const terms = remaining(member, at);
  if (!terms.length) return { plan: -1, mb: FREE_MB, until: null };
  // 已购年卡立即覆盖其前面的月卡，排在年卡之后的月卡不提前降档。
  const active = terms.find(t => t.plan === 1) || terms[0];
  let until = active.end;
  for (const t of terms) {
    if (t.end <= until) continue;
    if (t.plan === active.plan && t.mb !== active.mb) break;
    if (t.plan === active.plan) until = t.end;
  }
  return { plan: active.plan, mb: active.mb, until: localTime(until) };
}
export function pack(order: Partial<OrderInfoEntity>) {
  const p = order.payParams;
  const expires =
    new Date(order.payTime).getTime() + Number(p?.durationDays) * DAY;
  if (
    !order.payTime ||
    !Number.isFinite(expires) ||
    !(Number(p?.storageMB) > 0) ||
    !(Number(p?.durationDays) > 0)
  )
    return null;
  return {
    orderId: order.id,
    storageMB: Number(p.storageMB),
    payAmount: Number(order.payAmount),
    expires,
    expireTime: localTime(expires),
    payTime: localTime(new Date(order.payTime).getTime()),
  };
}
export async function entitlement(
  manager: EntityManager,
  userId: number,
  at = Date.now()
) {
  const member = await manager.findOneBy(MemberInfoEntity, { userId });
  const orders = await manager.find(OrderInfoEntity, {
    where: { userId, orderType: PACK_ORDER, status: 1 },
    select: ['id', 'payParams', 'payTime', 'payAmount'],
  });
  const packs = orders
    .map(pack)
    .filter(p => p && p.expires > at)
    .sort((a, b) => a.expires - b.expires);
  const base = baseAt(member, at);
  const extraMB = packs.reduce((sum, p) => sum + p.storageMB, 0);
  return { base, extraMB, packs, totalBytes: (base.mb + extraMB) * MB };
}
export async function quota(manager: EntityManager, userId: number) {
  const at = Date.now();
  const limits = await entitlement(manager, userId, at);
  const row = await manager
    .createQueryBuilder(AppUploadEntity, 'f')
    .select(
      'SUM(CASE WHEN f.expiresAt=0 AND f.url IS NOT NULL THEN f.sizeBytes ELSE 0 END)',
      'used'
    )
    .addSelect(
      'SUM(CASE WHEN f.expiresAt>:at THEN f.sizeBytes ELSE 0 END)',
      'pending'
    )
    .where('f.userId=:userId', { userId, at })
    .getRawOne();
  const usedBytes = Number(row?.used || 0),
    reservedBytes = Number(row?.pending || 0);
  return {
    ...limits,
    usedBytes,
    reservedBytes,
    availableBytes: Math.max(0, limits.totalBytes - usedBytes - reservedBytes),
  };
}
export function checkSpace(available: number, need: number) {
  if (need > available)
    throw new CoolCommException(
      '账号空间不足，还差 ' +
        Math.ceil(((need - available) / MB) * 100) / 100 +
        ' MB，请清理或扩容'
    );
}
