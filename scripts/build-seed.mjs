// 生成生产库种子数据（生产 initDB:false，不会自动导入 db.json）：deploy/sql/seed.sql
// 只补缺不覆盖：后台已修改过的参数、品种、套餐保持原样。用法：node scripts/build-seed.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const modules = path.join(root, 'src/modules');
const outFile = path.join(root, 'deploy/sql/seed.sql');

const read = file => JSON.parse(fs.readFileSync(path.join(modules, file), 'utf8'));

function value(v) {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'boolean') return v ? '1' : '0';
  if (typeof v === 'number') return String(v);
  const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
  return `'${s.replace(/\\/g, '\\\\').replace(/'/g, "''")}'`;
}

const id = c => `\`${c}\``;

function columns(row) {
  return [...Object.keys(row), 'createTime', 'updateTime'];
}

function values(row) {
  return [...Object.values(row).map(value), 'NOW()', 'NOW()'];
}

/** 不存在才插入（无唯一键的表） */
function insertMissing(table, rows, where) {
  return rows.map(row => {
    const cond = where(row)
      .map(([c, v]) => (v === null || v === undefined ? `${id(c)} IS NULL` : `${id(c)} = ${value(v)}`))
      .join(' AND ');
    return (
      `INSERT INTO ${id(table)} (${columns(row).map(id).join(', ')}) ` +
      `SELECT ${values(row).join(', ')} FROM DUAL ` +
      `WHERE NOT EXISTS (SELECT 1 FROM ${id(table)} WHERE ${cond});`
    );
  });
}

/** 有唯一键的表：INSERT IGNORE，或按 update 子句补齐空缺字段 */
function insertUnique(table, rows, update) {
  return rows.map(row => {
    const head = `INSERT ${update ? '' : 'IGNORE '}INTO ${id(table)} (${columns(row).map(id).join(', ')}) VALUES (${values(row).join(', ')})`;
    return update ? `${head} ON DUPLICATE KEY UPDATE ${update(row)};` : `${head};`;
  });
}

const base = read('base/db.json');
const order = read('order/db.json');
const plant = read('plant/db.json');

const BUSINESS_PARAMS = ['iosPayEnabled', 'userAgreement', 'privacyPolicy', 'plusAgreement', 'aiNotice'];
const params = base.base_sys_param.filter(p => BUSINESS_PARAMS.includes(p.keyName));

const sections = [
  ['系统参数（协议、AI 使用说明、iOS 支付开关）', insertUnique('base_sys_param', params)],
  ['会员套餐', insertMissing('product_info', order.product_info, row => [['name', row.name]])],
  [
    '品种库（已存在的品种只补齐施肥周期与学名）',
    insertUnique(
      'plant_species',
      plant.plant_species,
      () =>
        '`fertilizeCycleDays` = IF(`fertilizeCycleDays` = 0, VALUES(`fertilizeCycleDays`), `fertilizeCycleDays`), ' +
        '`scientificName` = COALESCE(`scientificName`, VALUES(`scientificName`))'
    ),
  ],
  ['通用养护攻略', insertMissing('plant_guide', plant.plant_guide, row => [['speciesId', null], ['section', row.section], ['title', row.title]])],
  ['病害急救', insertMissing('plant_disease', plant.plant_disease, row => [['name', row.name]])],
];

const content = [
  '-- 毛与叶生产库种子数据（scripts/build-seed.mjs 生成，请勿手改）',
  '-- 在 schema.sql 之后执行；可重复执行，只补缺不覆盖后台已修改的数据。',
  'SET NAMES utf8mb4;',
  'START TRANSACTION;',
  '',
  ...sections.flatMap(([title, lines]) => [`-- ${title}（${lines.length} 条）`, ...lines, '']),
  'COMMIT;',
  '',
].join('\n');

fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, content);
console.log(`[build-seed] ${sections.map(([t, l]) => `${t.split('（')[0]} ${l.length}`).join('，')} → ${path.relative(root, outFile)}`);
