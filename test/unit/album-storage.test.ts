jest.mock('@cool-midway/core', () => ({
  CoolBaseEntity: class {},
  CoolCommException: class extends Error {},
  BaseService: class {},
}));
import {
  baseAt,
  checkSpace,
  DAY,
  entitlement,
  extend,
  FREE_MB,
  localTime,
  MB,
  refundTerms,
  remaining,
} from '../../src/modules/member/service/storage';
import {
  AlbumService,
  bindMedia,
  urls,
} from '../../src/modules/user/service/album';
import {
  mediaRef,
  presentMedia,
  verifyMedia,
} from '../../src/modules/user/service/private_media';

const now = Date.parse('2026-01-10T00:00:00+08:00');
const monthly = extend([], now, 0, 1000, 31, 1);
const upgraded = extend(monthly, now, 1, 3000, 365, 2);
const stacked = extend(
  extend(upgraded, now, 1, 3000, 365, 3),
  now,
  0,
  1000,
  31,
  4
);
const userId = 7;
test('exact quota boundary and text-only check-in when full', async () => {
  expect(() => checkSpace(500, 500)).not.toThrow();
  expect(() => checkSpace(500, 501)).toThrow('空间不足');
  await expect(
    bindMedia(
      { findBy: async () => [] } as any,
      userId,
      'pet',
      1,
      '2026-01-01',
      'checkin',
      6,
      []
    )
  ).resolves.toBeUndefined();
});
test('renewals extend time, upgrading covers remaining month, deferred month waits until both years finish', () => {
  const member = { storageTerms: stacked };
  expect(baseAt({ storageTerms: monthly }, now).mb).toBe(1000);
  expect(baseAt(member, now)).toEqual({
    plan: 1,
    mb: 3000,
    until: localTime(now + 761 * DAY),
  });
  expect(baseAt(member, now + 761 * DAY).mb).toBe(1000);
  expect(baseAt(member, now + 792 * DAY).mb).toBe(FREE_MB);
  expect(baseAt({ ...member, isLifetime: 1, lifetimeMB: 5500 }, now).mb).toBe(
    5500
  );
  expect(baseAt({ expireTime: localTime(now + DAY) }, now).mb).toBe(3000);
});
test('refund removes only outstanding time for the specified order', () => {
  const at = now + 10 * DAY;
  expect(refundTerms(upgraded, at, 2)).toEqual(monthly);
  expect(refundTerms(upgraded, at, 1)).toEqual([
    { plan: 1, orderId: 2, mb: 3000, end: at + 365 * DAY },
  ]);
  const rest = remaining({ storageTerms: stacked }, now + 500 * DAY);
  expect(refundTerms(rest, now + 500 * DAY, 1)).toEqual(rest);
});
test('packs stack, use their own expiry instants and exclude refunded orders', async () => {
  const orders = [1, 2].map(id => ({
    id,
    payTime: new Date(now + id * DAY),
    payAmount: 1200,
    payParams: { storageMB: 5000, durationDays: 365 },
  }));
  const manager: any = {
    findOneBy: async () => null,
    find: jest.fn(async () => orders),
  };
  const q = await entitlement(manager, userId, now + 2 * DAY);
  expect(q.totalBytes).toBe((FREE_MB + 10000) * MB);
  expect(manager.find).toHaveBeenCalledWith(
    expect.anything(),
    expect.objectContaining({ where: { userId, orderType: 2, status: 1 } })
  );
  expect((await entitlement(manager, userId, now + 366 * DAY)).extraMB).toBe(
    5000
  );
  expect((await entitlement(manager, userId, now + 367 * DAY)).extraMB).toBe(0);
});
test('same reference counts once and overlong batches fail before saving', () => {
  expect(urls('["a","a","b"]')).toEqual(['a', 'b']);
  expect(() => urls(Array(10).fill('a'))).toThrow('9');
});
test('private media URLs survive editing and reject an expired, modified or transferred ticket', () => {
  const key = 'album://maoyu/users/7/7dc7c5df-bd70-4ce2-83e6-2af0feb52757.mp4';
  const result = presentMedia(
    { media: [key], attachments: JSON.stringify([key]) },
    userId,
    'qa',
    'https://app.invalid'
  );
  expect(JSON.parse(result.attachments)).toEqual(result.media);
  expect(mediaRef(result.media[0])).toBe(key);
  const args = Object.fromEntries(new URL(result.media[0]).searchParams);
  expect(verifyMedia(args, 'qa')).toBe(userId);
  expect(verifyMedia({ ...args, uid: 8 }, 'qa')).toBe(0);
  expect(verifyMedia({ ...args, key: args.key + '.jpg' }, 'qa')).toBe(0);
  expect(
    verifyMedia(
      Object.fromEntries(
        new URL(presentMedia(key, userId, 'qa', 'https://app.invalid', now))
          .searchParams
      ),
      'qa'
    )
  ).toBe(0);
});
test('a family member cannot upload into the shared album', async () => {
  const service = new AlbumService();
  service.familyAccessService = {
    readablePet: async () => ({ id: 42, userId: 12 }),
  } as any;
  await expect(
    service.add(userId, {
      kind: 'pet',
      profileId: 42,
      day: '2025-04-23',
      media: ['x'],
    })
  ).rejects.toThrow('未授权');
});
test('removing a record photo in the gallery preserves the original attachment', async () => {
  const service = new AlbumService(),
    m = {
      findOne: async () => ({ id: userId }),
      findBy: async () => [{ id: 1, recordId: 3, uploadId: 9 }],
      update: jest.fn(),
      delete: jest.fn(),
      countBy: async () => 1,
    };
  service.items = { manager: { transaction: async (fn: any) => fn(m) } } as any;
  await service.remove(userId, [1], false);
  expect(m.update).toHaveBeenCalledWith(expect.anything(), 1, { hidden: 1 });
  expect(m.delete).not.toHaveBeenCalled();
});

test('changing the day of a record cannot silently drop a tenth attachment', () => {
  expect(() => urls(JSON.stringify(Array(10).fill('a')))).toThrow('9');
});
test('revoking family access stops previously signed links from serving media', async () => {
  const service = new AlbumService();
  const key = 'maoyu/users/7/7dc7c5df-bd70-4ce2-83e6-2af0feb52757.mp4';
  const file = { id: 9, userId, url: 'album://' + key };
  const readablePet = jest
    .fn()
    .mockResolvedValueOnce({ userId })
    .mockResolvedValueOnce(null);
  service.items = {
    manager: { findOneBy: async () => file },
    findBy: async () => [{ kind: 'pet', profileId: 10 }],
  } as any;
  service.familyAccessService = { readablePet } as any;
  expect(await service.readableFile(12, key)).toBe(file);
  expect(await service.readableFile(12, key)).toBeNull();
});
