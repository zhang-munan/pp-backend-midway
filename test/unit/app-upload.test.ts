jest.mock('@cool-midway/core', () => ({
  CoolBaseEntity: class {},
  CoolCommException: class extends Error {},
}));
jest.mock('../../src/modules/plugin/service/info', () => ({ PluginService: class {} }));

import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DataSource } from 'typeorm';
import { CoolPlugin } from '../../src/modules/plugin/hooks/upload';
import { AppUploadEntity } from '../../src/modules/user/entity/upload';
import { AppUploadService } from '../../src/modules/user/service/upload';

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+n4l8AAAAASUVORK5CYII=',
  'base64'
);

let directory: string;
let filePath: string;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'maoyu-app-upload-'));
  filePath = join(directory, 'original.jpg');
  await writeFile(filePath, png);
});

afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

function setupUpload() {
  const service = new AppUploadService();
  const manager = {
    findOneBy: jest.fn(async () => null),
    find: jest.fn(async () => []),
    createQueryBuilder: () => ({
      select() {
        return this;
      },
      addSelect() {
        return this;
      },
      where() {
        return this;
      },
      getRawOne: async () => ({ used: 0, pending: 0 }),
    }),
    findOne: jest.fn(async () => ({ id: 17, status: 1 })),
    save: jest.fn(async (_entity, data) => ({ ...data, id: 51 })),
  };
  const transaction = jest.fn(async work => work(manager));
  const update = jest.fn(async (_id, _data) => ({ affected: 1 }));
  const storage = {
    getMode: jest.fn(async () => ({ mode: 'cloud', type: 'oss' })),
    uploadWithKey: jest.fn(async (_filePath: string, key: string) => `https://images.example.test/${key}`),
  };
  service.uploadEntity = { manager: { transaction }, update } as any;
  service.pluginService = { getInstance: jest.fn(async () => storage) } as any;
  service.logger = { error: jest.fn() } as any;
  return { service, manager, transaction, update, storage };
}

test('stores the real image bytes under the authenticated user and finalizes only after upload', async () => {
  const { service, manager, update, storage } = setupUpload();
  const url = await service.upload(17, filePath, 'pet');
  const key = storage.uploadWithKey.mock.calls[0][1];

  expect(key).toMatch(/^maoyu\/users\/17\/[a-f0-9-]{36}\.png$/);
  expect(url).toBe(`https://images.example.test/${key}`);
  expect(storage.uploadWithKey).toHaveBeenCalledWith(filePath, key);
  expect(manager.save).toHaveBeenCalledWith(AppUploadEntity, {
    expiresAt: expect.any(Number),
    duration: 0,
    userId: 17,
    objectKey: key,
    url: null,
    sizeBytes: png.length,
    mimeType: 'image/png',
    purpose: 'pet',
    storage: 'oss',
  });
  expect(update).toHaveBeenCalledWith(expect.objectContaining({ id: 51 }), { url, expiresAt: 0 });
  expect(manager.save.mock.invocationCallOrder[0]).toBeLessThan(storage.uploadWithKey.mock.invocationCallOrder[0]);
  expect(storage.uploadWithKey.mock.invocationCallOrder[0]).toBeLessThan(update.mock.invocationCallOrder[0]);
});

test('retains the pending entry for a storage error without marking it as billable', async () => {
  const { service, manager, update, storage } = setupUpload();
  storage.uploadWithKey.mockRejectedValue(new Error('provider disconnected'));

  await expect(service.upload(17, filePath)).rejects.toThrow('图片上传失败');
  expect(manager.save).toHaveBeenCalledWith(AppUploadEntity, expect.objectContaining({
    userId: 17,
    sizeBytes: png.length,
    url: null,
  }));
  expect(update).toHaveBeenCalledWith(expect.objectContaining({ id: 51 }), { expiresAt: 1 });
});

test('rejects a file carrying an image extension but non-image data before persistence', async () => {
  const { service, transaction, storage } = setupUpload();
  await writeFile(filePath, '<svg><script>alert(1)</script></svg>');

  await expect(service.upload(17, filePath)).rejects.toThrow('不支持此图片格式');
  expect(transaction).not.toHaveBeenCalled();
  expect(storage.uploadWithKey).not.toHaveBeenCalled();
});

test('queries only completed uploads owned by the caller and returns numeric aggregates', async () => {
  const { service } = setupUpload();
  const dataSource = new DataSource({ type: 'mysql', database: 'test', entities: [AppUploadEntity] });
  await (dataSource as any).buildMetadatas();
  const builder = dataSource.getRepository(AppUploadEntity).createQueryBuilder('file');
  jest.spyOn(builder, 'getRawOne').mockImplementation(async () => {
    const [sql, parameters] = builder.getQueryAndParameters();
    expect(sql.replace(/`/g, '')).toMatch(/WHERE file\.userId = \? AND file\.url IS NOT NULL/);
    expect(parameters).toEqual([17]);
    return { fileCount: '2', usedBytes: '830' };
  });
  service.uploadEntity = { createQueryBuilder: jest.fn(() => builder) } as any;

  await expect(service.usage(17)).resolves.toEqual({ fileCount: 2, usedBytes: 830 });
});

test('the local plugin writes and serves the same object key that appears on the upload entry', async () => {
  const previous = process.env.COOL_DATA_PATH;
  process.env.COOL_DATA_PATH = directory;
  try {
    const { service, manager } = setupUpload();
    const storage = new CoolPlugin();
    await storage.init({ config: { domain: 'https://app.example.test' } } as any);
    service.pluginService = { getInstance: jest.fn(async () => storage) } as any;

    const url = await service.upload(17, filePath, 'plant');
    const entry = manager.save.mock.calls[0][1];
    expect(entry.storage).toBe('local');
    expect(url).toBe(`https://app.example.test/maoyu/uploads/${entry.objectKey}`);
    await expect(readFile(join(directory, 'upload', entry.objectKey))).resolves.toEqual(png);
  } finally {
    if (previous === undefined) delete process.env.COOL_DATA_PATH;
    else process.env.COOL_DATA_PATH = previous;
  }
});
