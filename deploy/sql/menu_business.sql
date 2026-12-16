-- 毛与叶业务菜单迁移（scripts/build-menu.mjs 生成，请勿手改）
-- 删除旧的业务菜单树后按最新结构重建；超级管理员自动拥有全部菜单，其他角色需在「角色列表」重新勾选。
SET NAMES utf8mb4;
START TRANSACTION;

DROP TEMPORARY TABLE IF EXISTS tmp_maoyu_menu;
CREATE TEMPORARY TABLE tmp_maoyu_menu (id BIGINT PRIMARY KEY);
INSERT INTO tmp_maoyu_menu
  WITH RECURSIVE t AS (
    SELECT id FROM base_sys_menu WHERE parentId IS NULL AND name IN ('毛与叶业务', '运营中心', '交易与会员', '用户管理', '宠物档案', '植物档案', 'AI 助手', '商城（二期）')
    UNION ALL
    SELECT c.id FROM base_sys_menu c JOIN t ON c.parentId = t.id
  )
  SELECT id FROM t;
DELETE FROM base_sys_role_menu WHERE menuId IN (SELECT id FROM tmp_maoyu_menu);
DELETE FROM base_sys_menu WHERE id IN (SELECT id FROM tmp_maoyu_menu);
DROP TEMPORARY TABLE tmp_maoyu_menu;

UPDATE base_sys_menu SET orderNum = 20 WHERE parentId IS NULL AND name = '系统管理';
UPDATE base_sys_menu SET orderNum = 21 WHERE parentId IS NULL AND name = '数据管理';
UPDATE base_sys_menu SET orderNum = 22 WHERE parentId IS NULL AND name = '扩展管理';

-- 运营中心
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (NULL, '运营中心', NULL, NULL, 0, 'icon-workbench', 1, NULL, 0, 1, NOW(), NOW());
SET @m1 = LAST_INSERT_ID();
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m1, '数据看板', '/maoyu/dashboard', NULL, 1, 'icon-count', 1, 'modules/dashboard/views/index.vue', 1, 1, NOW(), NOW());
SET @m2 = LAST_INSERT_ID();
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m2, '看板总览', NULL, 'care:dashboard:overview', 2, NULL, 1, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m1, '用户反馈', '/maoyu/feedback', NULL, 1, 'icon-msg', 2, 'modules/feedback/views/list.vue', 1, 1, NOW(), NOW());
SET @m4 = LAST_INSERT_ID();
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m4, '删除', NULL, 'feedback:info:delete', 2, NULL, 1, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m4, '详情', NULL, 'feedback:info:info', 2, NULL, 2, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m4, '列表', NULL, 'feedback:info:list', 2, NULL, 3, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m4, '分页', NULL, 'feedback:info:page', 2, NULL, 4, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m4, '回复反馈', NULL, 'feedback:info:reply', 2, NULL, 5, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m4, '更新状态', NULL, 'feedback:info:updateStatus', 2, NULL, 6, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m1, '消息记录', '/maoyu/message', NULL, 1, 'icon-notice', 3, 'modules/message/views/info.vue', 1, 1, NOW(), NOW());
SET @m11 = LAST_INSERT_ID();
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m11, '删除', NULL, 'message:info:delete', 2, NULL, 1, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m11, '详情', NULL, 'message:info:info', 2, NULL, 2, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m11, '列表', NULL, 'message:info:list', 2, NULL, 3, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m11, '分页', NULL, 'message:info:page,user:info:page,user:info:list', 2, NULL, 4, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m11, '发送系统消息', NULL, 'message:info:send', 2, NULL, 5, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m11, '立即执行一次提醒任务', NULL, 'message:info:runReminder', 2, NULL, 6, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m1, '订阅次数', '/maoyu/subscribe', NULL, 1, 'icon-time', 4, 'modules/message/views/subscribe.vue', 1, 1, NOW(), NOW());
SET @m18 = LAST_INSERT_ID();
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m18, '详情', NULL, 'message:subscribe:info', 2, NULL, 1, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m18, '列表', NULL, 'message:subscribe:list', 2, NULL, 2, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m18, '分页', NULL, 'message:subscribe:page', 2, NULL, 3, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m18, '同步服务号关注者', NULL, 'message:subscribe:syncFollowers', 2, NULL, 4, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m1, '家庭共享', '/maoyu/family', NULL, 1, 'icon-dept', 5, 'modules/family/views/member.vue', 1, 1, NOW(), NOW());
SET @m23 = LAST_INSERT_ID();
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m23, '详情', NULL, 'family:member:info', 2, NULL, 1, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m23, '列表', NULL, 'family:member:list', 2, NULL, 2, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m23, '分页', NULL, 'family:member:page', 2, NULL, 3, NULL, 0, 1, NOW(), NOW());

-- 交易与会员
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (NULL, '交易与会员', NULL, NULL, 0, 'icon-vip', 2, NULL, 0, 1, NOW(), NOW());
SET @m27 = LAST_INSERT_ID();
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m27, '订单管理', '/maoyu/order', NULL, 1, 'icon-cart', 1, 'modules/order/views/info.vue', 1, 1, NOW(), NOW());
SET @m28 = LAST_INSERT_ID();
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m28, '详情', NULL, 'order:info:info', 2, NULL, 1, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m28, '列表', NULL, 'order:info:list', 2, NULL, 2, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m28, '分页', NULL, 'order:info:page', 2, NULL, 3, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m28, '关闭订单', NULL, 'order:info:close', 2, NULL, 4, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m28, '审批退款申请', NULL, 'order:info:refundAudit', 2, NULL, 5, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m28, '同步退款状态', NULL, 'order:info:syncRefund', 2, NULL, 6, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m28, '重试微信退款', NULL, 'order:info:retryRefund', 2, NULL, 7, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m27, '会员套餐', '/maoyu/product', NULL, 1, 'icon-goods', 2, 'modules/order/views/product.vue', 1, 1, NOW(), NOW());
SET @m36 = LAST_INSERT_ID();
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m36, '新增', NULL, 'order:product:add', 2, NULL, 1, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m36, '删除', NULL, 'order:product:delete', 2, NULL, 2, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m36, '修改', NULL, 'order:product:update', 2, NULL, 3, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m36, '详情', NULL, 'order:product:info', 2, NULL, 4, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m36, '列表', NULL, 'order:product:list', 2, NULL, 5, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m36, '分页', NULL, 'order:product:page', 2, NULL, 6, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m27, '会员管理', '/maoyu/member', NULL, 1, 'icon-crown', 3, 'modules/member/views/list.vue', 1, 1, NOW(), NOW());
SET @m43 = LAST_INSERT_ID();
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m43, '详情', NULL, 'member:info:info', 2, NULL, 1, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m43, '列表', NULL, 'member:info:list', 2, NULL, 2, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m43, '分页', NULL, 'member:info:page,member:info:storage,user:info:page,user:info:list', 2, NULL, 3, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m43, '手动发放会员', NULL, 'member:info:grant', 2, NULL, 4, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m43, '撤销会员', NULL, 'member:info:revoke', 2, NULL, 5, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m27, '会员流水', '/maoyu/member-log', NULL, 1, 'icon-log', 4, 'modules/member/views/log.vue', 1, 1, NOW(), NOW());
SET @m49 = LAST_INSERT_ID();
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m49, '详情', NULL, 'member:log:info', 2, NULL, 1, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m49, '列表', NULL, 'member:log:list', 2, NULL, 2, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m49, '分页', NULL, 'member:log:page', 2, NULL, 3, NULL, 0, 1, NOW(), NOW());

-- 用户管理
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (NULL, '用户管理', NULL, NULL, 0, 'icon-user', 3, NULL, 0, 1, NOW(), NOW());
SET @m53 = LAST_INSERT_ID();
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m53, '用户列表', '/user/list', NULL, 1, 'icon-menu', 1, 'modules/user/views/list.vue', 1, 1, NOW(), NOW());
SET @m54 = LAST_INSERT_ID();
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m54, '新增', NULL, 'user:info:add', 2, NULL, 1, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m54, '删除', NULL, 'user:info:delete', 2, NULL, 2, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m54, '修改', NULL, 'user:info:update', 2, NULL, 3, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m54, '详情', NULL, 'user:info:info', 2, NULL, 4, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m54, '列表', NULL, 'user:info:list', 2, NULL, 5, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m54, '分页', NULL, 'user:info:page', 2, NULL, 6, NULL, 0, 1, NOW(), NOW());

-- 宠物档案
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (NULL, '宠物档案', NULL, NULL, 0, 'icon-like', 4, NULL, 0, 1, NOW(), NOW());
SET @m61 = LAST_INSERT_ID();
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m61, '宠物列表', '/maoyu/pet', NULL, 1, 'icon-list', 1, 'modules/pet/views/info.vue', 1, 1, NOW(), NOW());
SET @m62 = LAST_INSERT_ID();
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m62, '新增', NULL, 'pet:info:add', 2, NULL, 1, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m62, '删除', NULL, 'pet:info:delete', 2, NULL, 2, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m62, '修改', NULL, 'pet:info:update', 2, NULL, 3, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m62, '详情', NULL, 'pet:info:info', 2, NULL, 4, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m62, '列表', NULL, 'pet:info:list', 2, NULL, 5, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m62, '分页', NULL, 'pet:info:page,pet:health:list', 2, NULL, 6, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m61, '健康记录', '/maoyu/pet-health', NULL, 1, 'icon-doc', 2, 'modules/pet/views/health.vue', 1, 1, NOW(), NOW());
SET @m69 = LAST_INSERT_ID();
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m69, '新增', NULL, 'pet:health:add', 2, NULL, 1, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m69, '删除', NULL, 'pet:health:delete', 2, NULL, 2, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m69, '修改', NULL, 'pet:health:update', 2, NULL, 3, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m69, '详情', NULL, 'pet:health:info', 2, NULL, 4, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m69, '列表', NULL, 'pet:health:list', 2, NULL, 5, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m69, '分页', NULL, 'pet:health:page', 2, NULL, 6, NULL, 0, 1, NOW(), NOW());

-- 植物档案
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (NULL, '植物档案', NULL, NULL, 0, 'icon-light', 5, NULL, 0, 1, NOW(), NOW());
SET @m76 = LAST_INSERT_ID();
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m76, '植物列表', '/maoyu/plant', NULL, 1, 'icon-list', 1, 'modules/plant/views/info.vue', 1, 1, NOW(), NOW());
SET @m77 = LAST_INSERT_ID();
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m77, '新增', NULL, 'plant:info:add', 2, NULL, 1, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m77, '删除', NULL, 'plant:info:delete', 2, NULL, 2, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m77, '修改', NULL, 'plant:info:update', 2, NULL, 3, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m77, '详情', NULL, 'plant:info:info', 2, NULL, 4, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m77, '列表', NULL, 'plant:info:list', 2, NULL, 5, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m77, '分页', NULL, 'plant:info:page,plant:care:list', 2, NULL, 6, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m76, '养护记录', '/maoyu/plant-care', NULL, 1, 'icon-time', 2, 'modules/plant/views/care.vue', 1, 1, NOW(), NOW());
SET @m84 = LAST_INSERT_ID();
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m84, '删除', NULL, 'plant:care:delete', 2, NULL, 1, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m84, '修改', NULL, 'plant:care:update', 2, NULL, 2, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m84, '详情', NULL, 'plant:care:info', 2, NULL, 3, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m84, '列表', NULL, 'plant:care:list', 2, NULL, 4, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m84, '分页', NULL, 'plant:care:page', 2, NULL, 5, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m76, '品种库', '/maoyu/species', NULL, 1, 'icon-dict', 3, 'modules/plant/views/species.vue', 1, 1, NOW(), NOW());
SET @m90 = LAST_INSERT_ID();
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m90, '新增', NULL, 'plant:species:add', 2, NULL, 1, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m90, '删除', NULL, 'plant:species:delete', 2, NULL, 2, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m90, '修改', NULL, 'plant:species:update', 2, NULL, 3, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m90, '详情', NULL, 'plant:species:info', 2, NULL, 4, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m90, '列表', NULL, 'plant:species:list', 2, NULL, 5, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m90, '分页', NULL, 'plant:species:page', 2, NULL, 6, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m90, 'AI 批量生成品种参数', NULL, 'plant:species:aiGenerate', 2, NULL, 7, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m90, '审核品种', NULL, 'plant:species:review', 2, NULL, 8, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m76, '养护攻略', '/maoyu/guide', NULL, 1, 'icon-tutorial', 4, 'modules/plant/views/guide.vue', 1, 1, NOW(), NOW());
SET @m99 = LAST_INSERT_ID();
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m99, '新增', NULL, 'plant:guide:add', 2, NULL, 1, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m99, '删除', NULL, 'plant:guide:delete', 2, NULL, 2, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m99, '修改', NULL, 'plant:guide:update', 2, NULL, 3, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m99, '详情', NULL, 'plant:guide:info', 2, NULL, 4, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m99, '列表', NULL, 'plant:guide:list', 2, NULL, 5, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m99, '分页', NULL, 'plant:guide:page,plant:species:list', 2, NULL, 6, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m99, 'AI 生成品种攻略草稿', NULL, 'plant:guide:aiDraft', 2, NULL, 7, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m99, '审核攻略', NULL, 'plant:guide:review', 2, NULL, 8, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m76, '病害急救', '/maoyu/disease', NULL, 1, 'icon-warn', 5, 'modules/plant/views/disease.vue', 1, 1, NOW(), NOW());
SET @m108 = LAST_INSERT_ID();
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m108, '新增', NULL, 'plant:disease:add', 2, NULL, 1, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m108, '删除', NULL, 'plant:disease:delete', 2, NULL, 2, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m108, '修改', NULL, 'plant:disease:update', 2, NULL, 3, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m108, '详情', NULL, 'plant:disease:info', 2, NULL, 4, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m108, '列表', NULL, 'plant:disease:list', 2, NULL, 5, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m108, '分页', NULL, 'plant:disease:page', 2, NULL, 6, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m108, 'AI 生成病害急救草稿', NULL, 'plant:disease:aiDraft', 2, NULL, 7, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m108, '审核病害急救', NULL, 'plant:disease:review', 2, NULL, 8, NULL, 0, 1, NOW(), NOW());

-- AI 助手
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (NULL, 'AI 助手', NULL, NULL, 0, 'icon-discover', 6, NULL, 0, 1, NOW(), NOW());
SET @m117 = LAST_INSERT_ID();
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m117, '会话日志', '/maoyu/ai-conversation', NULL, 1, 'icon-msg', 1, 'modules/ai/views/conversation.vue', 1, 1, NOW(), NOW());
SET @m118 = LAST_INSERT_ID();
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m118, '删除', NULL, 'ai:conversation:delete', 2, NULL, 1, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m118, '详情', NULL, 'ai:conversation:info', 2, NULL, 2, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m118, '列表', NULL, 'ai:conversation:list', 2, NULL, 3, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m118, '分页', NULL, 'ai:conversation:page,ai:message:list,ai:message:info', 2, NULL, 4, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m117, '额度用量', '/maoyu/ai-usage', NULL, 1, 'icon-count', 2, 'modules/ai/views/usage.vue', 1, 1, NOW(), NOW());
SET @m123 = LAST_INSERT_ID();
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m123, '列表', NULL, 'ai:usage:list', 2, NULL, 1, NULL, 0, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m123, '分页', NULL, 'ai:usage:page', 2, NULL, 2, NULL, 0, 1, NOW(), NOW());

-- 商城（二期）
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (NULL, '商城（二期）', NULL, NULL, 0, 'icon-cart', 7, NULL, 0, 1, NOW(), NOW());
SET @m126 = LAST_INSERT_ID();
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m126, '商城管理', '/phase2/mall', NULL, 1, 'icon-goods', 1, 'modules/mall/views/coming.vue', 1, 1, NOW(), NOW());
INSERT INTO base_sys_menu (parentId, name, router, perms, type, icon, orderNum, viewPath, keepAlive, isShow, createTime, updateTime) VALUES (@m126, '商家管理', '/phase2/merchant', NULL, 1, 'icon-dept', 2, 'modules/mall/views/coming.vue', 1, 1, NOW(), NOW());

COMMIT;
