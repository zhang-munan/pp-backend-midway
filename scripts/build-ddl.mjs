// 生成生产库迁移 DDL（生产 synchronize:false）：对比基线提交与当前代码的实体元数据，
// 输出新表 CREATE TABLE、旧表新增/变更的列与索引，可重复执行。
// 用法：node scripts/build-ddl.mjs [基线提交，默认仓库首个提交]
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(root, 'package.json'));
const outFile = path.join(root, 'deploy/sql/schema.sql');

const run = (cmd, cwd = root) => execSync(cmd, { cwd, stdio: ['ignore', 'pipe', 'inherit'] }).toString().trim();
const baseRef = process.argv[2] || run('git rev-list --max-parents=0 HEAD').split('\n')[0];

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'maoyu-ddl-'));
const links = [];

function link(at) {
  fs.symlinkSync(path.join(root, 'node_modules'), at, 'junction');
  links.push(at);
}

// 先摘掉指向真实 node_modules 的 junction，避免递归删除时穿透到源目录
function unlink(at) {
  if (!fs.existsSync(at)) return;
  try {
    fs.unlinkSync(at);
  } catch {
    fs.rmdirSync(at);
  }
}

function compile(project, outDir) {
  const tsc = path.join(root, 'node_modules/typescript/bin/tsc');
  try {
    run(`node "${tsc}" -p "${project}" --outDir "${outDir}" --inlineSourceMap false --sourceMap false`);
  } catch (e) {
    if (!fs.existsSync(path.join(outDir, 'modules'))) throw e;
    console.warn(`[build-ddl] ${project} 存在类型错误，已按生成的 JS 继续`);
  }
}

link(path.join(tmp, 'node_modules'));

function loadEntities(dist) {
  const dir = path.join(dist, 'modules');
  const files = fs
    .readdirSync(dir)
    .flatMap(m => {
      const entityDir = path.join(dir, m, 'entity');
      if (!fs.existsSync(entityDir)) return [];
      const walk = d =>
        fs.readdirSync(d, { withFileTypes: true }).flatMap(e => {
          const p = path.join(d, e.name);
          return e.isDirectory() ? walk(p) : p.endsWith('.js') ? [p] : [];
        });
      return walk(entityDir);
    });
  return files.flatMap(f => Object.values(require(f)).filter(v => typeof v === 'function'));
}

async function tables(entities) {
  const { DataSource, Table } = require('typeorm');
  const ds = new DataSource({ type: 'mysql', database: 'maoyu', entities });
  await ds.buildMetadatas();
  const map = new Map();
  for (const meta of ds.entityMetadatas) {
    if (meta.tableType !== 'regular') continue;
    map.set(meta.tableName, Table.create(meta, ds.driver));
  }
  return { ds, map };
}

const quote = s => `'${String(s).replace(/\\/g, '\\\\').replace(/'/g, "''")}'`;

async function main() {
  const worktree = path.join(tmp, 'base-src');
  try {
    console.log(`[build-ddl] 基线 ${baseRef}`);
    run(`git worktree add --detach "${worktree}" ${baseRef}`);
    link(path.join(worktree, 'node_modules'));
    compile(path.join(worktree, 'tsconfig.json'), path.join(tmp, 'base'));
    compile(path.join(root, 'tsconfig.json'), path.join(tmp, 'cur'));
  } finally {
    unlink(path.join(worktree, 'node_modules'));
    if (fs.existsSync(worktree)) run(`git worktree remove --force "${worktree}"`);
  }

  require('typeorm');
  const base = await tables(loadEntities(path.join(tmp, 'base')));
  const cur = await tables(loadEntities(path.join(tmp, 'cur')));
  const qr = cur.ds.driver.createQueryRunner('master');

  const created = [];
  const altered = [];
  const notes = [];

  for (const [name, table] of [...cur.map].sort(([a], [b]) => a.localeCompare(b))) {
    const old = base.map.get(name);
    if (!old) {
      qr.enableSqlMemory();
      await qr.createTable(table, false, false, true);
      const sql = qr
        .getMemorySql()
        .upQueries.map(q => q.query)
        .map(q => q.replace(/^CREATE TABLE `/, 'CREATE TABLE IF NOT EXISTS `'))
        .map(q => {
          if (!/^CREATE TABLE/.test(q) || /CHARSET/i.test(q)) return q;
          return /ENGINE=/i.test(q) ? `${q} DEFAULT CHARSET=utf8mb4` : `${q} ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;
        });
      qr.disableSqlMemory();
      created.push(`-- ${name}`, ...sql.map(q => `${q};`), '');
      // 这些表在初始基线之后已上线，仅 CREATE IF NOT EXISTS 无法给已有数据库补列。
      const upgrade = { user_upload:['expiresAt','duration','poster'],product_info:['storageMB'],member_info:['storageTerms','lifetimeMB'] };
      for (const col of table.columns.filter(c=>upgrade[name]?.includes(c.name))) {
        altered.push(`CALL maoyu_add_column(${quote(name)}, ${quote(col.name)}, ${quote(qr.buildCreateColumnSql(col,true))});`);
      }
      continue;
    }

    const lines = [];
    for (const col of table.columns) {
      const def = qr.buildCreateColumnSql(col, true);
      const prev = old.columns.find(c => c.name === col.name);
      if (!prev) {
        lines.push(`CALL maoyu_add_column(${quote(name)}, ${quote(col.name)}, ${quote(def)});`);
      } else if (qr.buildCreateColumnSql(prev, true) !== def && !col.isPrimary) {
        lines.push(`ALTER TABLE \`${name}\` MODIFY ${def};`);
      }
    }
    for (const col of old.columns) {
      if (!table.columns.some(c => c.name === col.name)) notes.push(`-- ${name}.${col.name} 已不在实体中，保留未删除`);
    }
    const indexKey = idx => `${idx.isUnique ? 'U' : 'I'}:${[...idx.columnNames].join(',')}`;
    for (const idx of table.indices) {
      if (old.indices.some(o => o.name === idx.name || indexKey(o) === indexKey(idx))) continue;
      const cols = idx.columnNames.map(c => `\`${c}\``).join(', ');
      const sql = `CREATE ${idx.isUnique ? 'UNIQUE ' : ''}INDEX \`${idx.name}\` ON \`${name}\` (${cols})`;
      lines.push(`CALL maoyu_add_index(${quote(name)}, ${quote(idx.name)}, ${quote(sql)});`);
    }
    if (lines.length) altered.push(`-- ${name}`, ...lines, '');
  }

  for (const name of base.map.keys()) {
    if (!cur.map.has(name)) notes.push(`-- 表 ${name} 已不在实体中，保留未删除`);
  }

  const content = [
    `-- 毛与叶生产库结构迁移（scripts/build-ddl.mjs 生成，基线 ${baseRef}，请勿手改）`,
    '-- 可重复执行：新表 IF NOT EXISTS，新列/索引先检查 information_schema；执行前请先备份数据库。',
    '-- 用法：mysql --default-character-set=utf8mb4 -u<用户> -p <库名> < schema.sql',
    'SET NAMES utf8mb4;',
    '',
    'DROP PROCEDURE IF EXISTS maoyu_add_column;',
    'DROP PROCEDURE IF EXISTS maoyu_add_index;',
    'DELIMITER $$',
    'CREATE PROCEDURE maoyu_add_column(IN t VARCHAR(64), IN c VARCHAR(64), IN def TEXT)',
    'BEGIN',
    '  IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = t AND COLUMN_NAME = c) THEN',
    "    SET @s = CONCAT('ALTER TABLE `', t, '` ADD ', def);",
    '    PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;',
    '  END IF;',
    'END$$',
    'CREATE PROCEDURE maoyu_add_index(IN t VARCHAR(64), IN i VARCHAR(64), IN ddl TEXT)',
    'BEGIN',
    '  IF NOT EXISTS (SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = t AND INDEX_NAME = i) THEN',
    '    SET @s = ddl;',
    '    PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;',
    '  END IF;',
    'END$$',
    'DELIMITER ;',
    '',
    '-- ========== 新增表 ==========',
    ...created,
    '-- ========== 已有表的新增与变更 ==========',
    ...altered,
    ...(notes.length ? ['-- ========== 说明 ==========', ...notes, ''] : []),
    'DROP PROCEDURE IF EXISTS maoyu_add_column;',
    'DROP PROCEDURE IF EXISTS maoyu_add_index;',
    '',
  ].join('\n');

  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, content);
  console.log(
    `[build-ddl] 新表 ${created.filter(l => l.startsWith('-- ')).length} 张，变更表 ${altered.filter(l => l.startsWith('-- ')).length} 张 → ${path.relative(root, outFile)}`
  );
}

main()
  .catch(e => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => {
    links.forEach(unlink);
    fs.rmSync(tmp, { recursive: true, force: true });
  });
