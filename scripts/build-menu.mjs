// 生成毛与叶业务菜单：写入 src/modules/base/menu.json（新库初始化）与 deploy/sql/menu_business.sql（已有库迁移）。
// 按钮权限从 admin 控制器源码扫描，新增接口后重新执行：node scripts/build-menu.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const modules = path.join(root, 'src/modules');
const menuFile = path.join(modules, 'base/menu.json');
const sqlFile = path.join(root, 'deploy/sql/menu_business.sql');

const STANDARD = {
  add: ['post', '新增'],
  delete: ['post', '删除'],
  update: ['post', '修改'],
  info: ['get', '详情'],
  list: ['post', '列表'],
  page: ['post', '分页'],
};

const SYSTEM_ORDER = { 系统管理: 20, 数据管理: 21, 扩展管理: 22 };

// 业务菜单定义：perms 为主控制器前缀，extra 为页面依赖的其他接口（并入「分页」按钮）
const BUSINESS = [
  {
    name: '运营中心',
    icon: 'icon-workbench',
    orderNum: 1,
    children: [
      { name: '数据看板', router: '/maoyu/dashboard', view: 'dashboard/views/index.vue', icon: 'icon-count', perms: '/admin/care/dashboard' },
      { name: '用户反馈', router: '/maoyu/feedback', view: 'feedback/views/list.vue', icon: 'icon-msg', perms: '/admin/feedback/info' },
      {
        name: '消息记录',
        router: '/maoyu/message',
        view: 'message/views/info.vue',
        icon: 'icon-notice',
        perms: '/admin/message/info',
        extra: ['user:info:page', 'user:info:list'],
      },
      { name: '订阅次数', router: '/maoyu/subscribe', view: 'message/views/subscribe.vue', icon: 'icon-time', perms: '/admin/message/subscribe' },
      { name: '家庭共享', router: '/maoyu/family', view: 'family/views/member.vue', icon: 'icon-dept', perms: '/admin/family/member' },
    ],
  },
  {
    name: '交易与会员',
    icon: 'icon-vip',
    orderNum: 2,
    children: [
      { name: '订单管理', router: '/maoyu/order', view: 'order/views/info.vue', icon: 'icon-cart', perms: '/admin/order/info' },
      { name: '会员套餐', router: '/maoyu/product', view: 'order/views/product.vue', icon: 'icon-goods', perms: '/admin/order/product' },
      {
        name: '会员管理',
        router: '/maoyu/member',
        view: 'member/views/list.vue',
        icon: 'icon-crown',
        perms: '/admin/member/info',
        extra: ['user:info:page', 'user:info:list'],
      },
      { name: '会员流水', router: '/maoyu/member-log', view: 'member/views/log.vue', icon: 'icon-log', perms: '/admin/member/log' },
    ],
  },
  {
    name: '用户管理',
    icon: 'icon-user',
    orderNum: 3,
    children: [
      { name: '用户列表', router: '/user/list', view: 'user/views/list.vue', icon: 'icon-menu', perms: '/admin/user/info' },
    ],
  },
  {
    name: '宠物档案',
    icon: 'icon-like',
    orderNum: 4,
    children: [
      {
        name: '宠物列表',
        router: '/maoyu/pet',
        view: 'pet/views/info.vue',
        icon: 'icon-list',
        perms: '/admin/pet/info',
        extra: ['pet:health:list'],
      },
      { name: '健康记录', router: '/maoyu/pet-health', view: 'pet/views/health.vue', icon: 'icon-doc', perms: '/admin/pet/health' },
    ],
  },
  {
    name: '植物档案',
    icon: 'icon-light',
    orderNum: 5,
    children: [
      {
        name: '植物列表',
        router: '/maoyu/plant',
        view: 'plant/views/info.vue',
        icon: 'icon-list',
        perms: '/admin/plant/info',
        extra: ['plant:care:list'],
      },
      { name: '养护记录', router: '/maoyu/plant-care', view: 'plant/views/care.vue', icon: 'icon-time', perms: '/admin/plant/care' },
      { name: '品种库', router: '/maoyu/species', view: 'plant/views/species.vue', icon: 'icon-dict', perms: '/admin/plant/species' },
      {
        name: '养护攻略',
        router: '/maoyu/guide',
        view: 'plant/views/guide.vue',
        icon: 'icon-tutorial',
        perms: '/admin/plant/guide',
        extra: ['plant:species:list'],
      },
      { name: '病害急救', router: '/maoyu/disease', view: 'plant/views/disease.vue', icon: 'icon-warn', perms: '/admin/plant/disease' },
    ],
  },
  {
    name: 'AI 助手',
    icon: 'icon-discover',
    orderNum: 6,
    children: [
      {
        name: '会话日志',
        router: '/maoyu/ai-conversation',
        view: 'ai/views/conversation.vue',
        icon: 'icon-msg',
        perms: '/admin/ai/conversation',
        extra: ['ai:message:list', 'ai:message:info'],
      },
      { name: '额度用量', router: '/maoyu/ai-usage', view: 'ai/views/usage.vue', icon: 'icon-count', perms: '/admin/ai/usage' },
    ],
  },
  {
    // 二期预留：只建表不开放接口，菜单以 /phase2/ 路由置灰
    name: '商城（二期）',
    icon: 'icon-cart',
    orderNum: 7,
    children: [
      { name: '商城管理', router: '/phase2/mall', view: 'mall/views/coming.vue', icon: 'icon-goods' },
      { name: '商家管理', router: '/phase2/merchant', view: 'mall/views/coming.vue', icon: 'icon-dept' },
    ],
  },
];

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(d => {
    const p = path.join(dir, d.name);
    return d.isDirectory() ? walk(p) : p.endsWith('.ts') ? [p] : [];
  });
}

function defaultPrefix(file) {
  const rel = path.relative(modules, file).replace(/\\/g, '/');
  const [module, , scope, ...rest] = rel.split('/');
  return `/${scope}/${module}/${rest.join('/').replace(/\.ts$/, '')}`;
}

function scanControllers() {
  const map = new Map();
  for (const file of walk(modules).filter(f => /[\\/]controller[\\/]admin[\\/]/.test(f))) {
    const source = fs.readFileSync(file, 'utf8');
    for (const block of source.split(/@CoolController\(/).slice(1)) {
      const at = block.indexOf('export class');
      const head = block.slice(0, at);
      const body = block.slice(at);
      const prefix = head.match(/prefix:\s*['"]([^'"]+)['"]/)?.[1] || defaultPrefix(file);
      const apis = (head.match(/api:\s*\[([^\]]*)\]/)?.[1] || '')
        .split(',')
        .map(s => s.trim().replace(/['"]/g, ''))
        .filter(s => STANDARD[s])
        .map(s => ({ path: s, name: STANDARD[s][1] }));
      for (const m of body.matchAll(/@(?:Get|Post)\(\s*['"]\/([^'"]+)['"](?:\s*,\s*\{[^}]*summary:\s*['"]([^'"]+)['"])?/g)) {
        apis.push({ path: m[1], name: (m[2] || m[1]).replace(/（.*$/, '').trim() });
      }
      map.set(prefix, apis);
    }
  }
  return map;
}

function permOf(prefix, api) {
  return `${prefix.replace(/^\/admin\//, '').split('/').join(':')}:${api}`;
}

function node(fields) {
  return {
    name: fields.name,
    router: fields.router ?? null,
    perms: fields.perms ?? null,
    type: fields.type,
    icon: fields.icon ?? null,
    orderNum: fields.orderNum ?? 0,
    viewPath: fields.viewPath ?? null,
    keepAlive: fields.keepAlive ?? true,
    isShow: fields.isShow ?? true,
    childMenus: fields.childMenus ?? [],
  };
}

function buildBusiness(controllers) {
  return BUSINESS.map(group =>
    node({
      name: group.name,
      type: 0,
      icon: group.icon,
      orderNum: group.orderNum,
      keepAlive: false,
      childMenus: group.children.map((page, i) => {
        const apis = page.perms ? controllers.get(page.perms) : [];
        if (!apis) throw new Error(`未找到控制器 ${page.perms}`);
        if (!fs.existsSync(path.join(root, '../pp-frontend-admin/src/modules', page.view))) {
          throw new Error(`管理端页面不存在 ${page.view}`);
        }
        const extra = page.extra || [];
        const readApi = apis.find(a => a.path === 'page') || apis[0];
        const buttons = apis.map((api, j) =>
          node({
            name: api.name,
            type: 2,
            orderNum: j + 1,
            keepAlive: false,
            perms: [permOf(page.perms, api.path), ...(api === readApi ? extra : [])].join(','),
          })
        );
        return node({
          name: page.name,
          router: page.router,
          type: 1,
          icon: page.icon,
          orderNum: i + 1,
          viewPath: `modules/${page.view}`,
          isShow: page.isShow ?? true,
          childMenus: buttons,
        });
      }),
    })
  );
}

function sqlValue(v) {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'boolean') return v ? '1' : '0';
  if (typeof v === 'number') return String(v);
  return `'${String(v).replace(/\\/g, '\\\\').replace(/'/g, "''")}'`;
}

function buildSql(business, legacyNames) {
  const names = [...new Set([...legacyNames, ...business.map(g => g.name)])].map(sqlValue).join(', ');
  const lines = [
    '-- 毛与叶业务菜单迁移（scripts/build-menu.mjs 生成，请勿手改）',
    '-- 删除旧的业务菜单树后按最新结构重建；超级管理员自动拥有全部菜单，其他角色需在「角色列表」重新勾选。',
    'SET NAMES utf8mb4;',
    'START TRANSACTION;',
    '',
    'DROP TEMPORARY TABLE IF EXISTS tmp_maoyu_menu;',
    'CREATE TEMPORARY TABLE tmp_maoyu_menu (id BIGINT PRIMARY KEY);',
    'INSERT INTO tmp_maoyu_menu',
    '  WITH RECURSIVE t AS (',
    `    SELECT id FROM base_sys_menu WHERE parentId IS NULL AND name IN (${names})`,
    '    UNION ALL',
    '    SELECT c.id FROM base_sys_menu c JOIN t ON c.parentId = t.id',
    '  )',
    '  SELECT id FROM t;',
    'DELETE FROM base_sys_role_menu WHERE menuId IN (SELECT id FROM tmp_maoyu_menu);',
    'DELETE FROM base_sys_menu WHERE id IN (SELECT id FROM tmp_maoyu_menu);',
    'DROP TEMPORARY TABLE tmp_maoyu_menu;',
    '',
    ...Object.entries(SYSTEM_ORDER).map(
      ([name, order]) =>
        `UPDATE base_sys_menu SET orderNum = ${order} WHERE parentId IS NULL AND name = ${sqlValue(name)};`
    ),
    '',
  ];
  let seq = 0;
  const insert = (item, parentVar) => {
    const v = `@m${++seq}`;
    const cols = ['parentId', 'name', 'router', 'perms', 'type', 'icon', 'orderNum', 'viewPath', 'keepAlive', 'isShow'];
    const values = [
      parentVar || 'NULL',
      ...cols.slice(1).map(c => sqlValue(item[c])),
    ];
    lines.push(
      `INSERT INTO base_sys_menu (${cols.join(', ')}, createTime, updateTime) VALUES (${values.join(', ')}, NOW(), NOW());`
    );
    if (item.childMenus.length) {
      lines.push(`SET ${v} = LAST_INSERT_ID();`);
      item.childMenus.forEach(child => insert(child, v));
    }
  };
  business.forEach(group => {
    lines.push(`-- ${group.name}`);
    insert(group, null);
    lines.push('');
  });
  lines.push('COMMIT;', '');
  return lines.join('\n');
}

const controllers = scanControllers();
const business = buildBusiness(controllers);
const legacy = ['毛与叶业务'];
const current = JSON.parse(fs.readFileSync(menuFile, 'utf8'));
const businessNames = new Set([...legacy, ...business.map(g => g.name)]);
const system = current
  .filter(g => !businessNames.has(g.name))
  .map(g => (SYSTEM_ORDER[g.name] ? { ...g, orderNum: SYSTEM_ORDER[g.name] } : g));
const menus = [...business, ...system].sort((a, b) => a.orderNum - b.orderNum);

fs.writeFileSync(menuFile, JSON.stringify(menus, null, 2) + '\n');
fs.mkdirSync(path.dirname(sqlFile), { recursive: true });
fs.writeFileSync(sqlFile, buildSql(business, legacy));

const pages = business.reduce((n, g) => n + g.childMenus.length, 0);
const perms = business.reduce((n, g) => n + g.childMenus.reduce((m, p) => m + p.childMenus.length, 0), 0);
console.log(`[build-menu] ${business.length} 组 / ${pages} 个页面 / ${perms} 个按钮权限`);
