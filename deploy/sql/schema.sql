-- 毛与叶生产库结构迁移（scripts/build-ddl.mjs 生成，基线 8f2ee72d8a2aa5a5ba1c71cafeecabc8c9b2aebc，请勿手改）
-- 可重复执行：新表 IF NOT EXISTS，新列/索引先检查 information_schema；执行前请先备份数据库。
-- 用法：mysql --default-character-set=utf8mb4 -u<用户> -p <库名> < schema.sql
SET NAMES utf8mb4;

DROP PROCEDURE IF EXISTS maoyu_add_column;
DROP PROCEDURE IF EXISTS maoyu_add_index;
DELIMITER $$
CREATE PROCEDURE maoyu_add_column(IN t VARCHAR(64), IN c VARCHAR(64), IN def TEXT)
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = t AND COLUMN_NAME = c) THEN
    SET @s = CONCAT('ALTER TABLE `', t, '` ADD ', def);
    PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;
  END IF;
END$$
CREATE PROCEDURE maoyu_add_index(IN t VARCHAR(64), IN i VARCHAR(64), IN ddl TEXT)
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = t AND INDEX_NAME = i) THEN
    SET @s = ddl;
    PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;
  END IF;
END$$
DELIMITER ;

-- ========== 新增表 ==========
-- ai_conversation
CREATE TABLE IF NOT EXISTS `ai_conversation` (`id` int NOT NULL AUTO_INCREMENT COMMENT 'ID', `createTime` varchar(255) NOT NULL COMMENT '创建时间', `updateTime` varchar(255) NOT NULL COMMENT '更新时间', `tenantId` int NULL COMMENT '租户ID', `userId` int NOT NULL COMMENT '用户ID', `mode` int NOT NULL COMMENT '模式' DEFAULT '0', `kind` int NOT NULL COMMENT '分类' DEFAULT '0', `targetType` int NOT NULL COMMENT '关联档案类型' DEFAULT '0', `targetId` int NULL COMMENT '关联档案ID', `title` varchar(50) NOT NULL COMMENT '标题', `cover` varchar(500) NULL COMMENT '封面图', `summary` varchar(255) NULL COMMENT '最近一次回答摘要', `messageCount` int NOT NULL COMMENT '消息条数' DEFAULT '0', `lastTime` varchar(19) NOT NULL COMMENT '最近消息时间', INDEX `IDX_f5ffa68606291a09beed863ba5` (`createTime`), INDEX `IDX_bcaabc304db8f7d056f421ea10` (`updateTime`), INDEX `IDX_cdf42eaa1df73c1f177f0c6de3` (`tenantId`), INDEX `idx_ai_conversation_user` (`userId`, `lastTime`), PRIMARY KEY (`id`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ai_message
CREATE TABLE IF NOT EXISTS `ai_message` (`id` int NOT NULL AUTO_INCREMENT COMMENT 'ID', `createTime` varchar(255) NOT NULL COMMENT '创建时间', `updateTime` varchar(255) NOT NULL COMMENT '更新时间', `tenantId` int NULL COMMENT '租户ID', `conversationId` int NOT NULL COMMENT '会话ID', `userId` int NOT NULL COMMENT '用户ID', `role` int NOT NULL COMMENT '角色' DEFAULT '0', `content` text NOT NULL COMMENT '文本内容', `image` varchar(500) NULL COMMENT '图片', `structured` text NULL COMMENT '结构化结果JSON', `model` varchar(100) NULL COMMENT '模型', `promptTokens` int NOT NULL COMMENT '输入token' DEFAULT '0', `completionTokens` int NOT NULL COMMENT '输出token' DEFAULT '0', `secStatus` int NOT NULL COMMENT '内容安全' DEFAULT '0', INDEX `IDX_324022ce9c81710e0fc5ba1bf1` (`createTime`), INDEX `IDX_8e0597e364b2466989a5eac68d` (`updateTime`), INDEX `IDX_28486e920254d6f0cce7945efc` (`tenantId`), INDEX `idx_ai_message_conversation` (`conversationId`, `id`), PRIMARY KEY (`id`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ai_usage
CREATE TABLE IF NOT EXISTS `ai_usage` (`id` int NOT NULL AUTO_INCREMENT COMMENT 'ID', `createTime` varchar(255) NOT NULL COMMENT '创建时间', `updateTime` varchar(255) NOT NULL COMMENT '更新时间', `tenantId` int NULL COMMENT '租户ID', `userId` int NOT NULL COMMENT '用户ID', `date` varchar(10) NOT NULL COMMENT '日期', `kind` int NOT NULL COMMENT '类型' DEFAULT '0', `used` int NOT NULL COMMENT '已用次数' DEFAULT '0', INDEX `IDX_3c9ff7cfc94bc118980a9afe23` (`createTime`), INDEX `IDX_37a0f412113e611a4ab6f084c8` (`updateTime`), INDEX `IDX_33aac54ef1b74f873796ea0e97` (`tenantId`), UNIQUE INDEX `uk_ai_usage` (`userId`, `date`, `kind`), PRIMARY KEY (`id`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- album_item
CREATE TABLE IF NOT EXISTS `album_item` (`id` int NOT NULL AUTO_INCREMENT COMMENT 'ID', `createTime` varchar(255) NOT NULL COMMENT '创建时间', `updateTime` varchar(255) NOT NULL COMMENT '更新时间', `tenantId` int NULL COMMENT '租户ID', `userId` int NOT NULL, `uploadId` int NOT NULL, `kind` varchar(8) NOT NULL, `profileId` int NOT NULL, `source` varchar(12) NOT NULL, `recordId` int NOT NULL DEFAULT '0', `day` varchar(10) NOT NULL, `hidden` int NOT NULL DEFAULT '0', INDEX `IDX_782fcbc19f19c5f664b84063b9` (`createTime`), INDEX `IDX_48c6c9cb347b65e3d60b653def` (`updateTime`), INDEX `IDX_42fc2b897c7fc01eef1df12bd1` (`tenantId`), UNIQUE INDEX `IDX_223321349d6ec39035a95ed275` (`uploadId`, `kind`, `profileId`, `recordId`), INDEX `IDX_a3a7d9176086c708b3029abb72` (`userId`, `kind`, `profileId`, `day`), PRIMARY KEY (`id`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- family_member
CREATE TABLE IF NOT EXISTS `family_member` (`id` int NOT NULL AUTO_INCREMENT COMMENT 'ID', `createTime` varchar(255) NOT NULL COMMENT '创建时间', `updateTime` varchar(255) NOT NULL COMMENT '更新时间', `tenantId` int NULL COMMENT '租户ID', `ownerId` int NOT NULL COMMENT '主人用户ID', `memberUserId` int NULL COMMENT '成员用户ID（接受邀请后写入）', `inviteCode` varchar(32) NOT NULL COMMENT '邀请码', `status` int NOT NULL COMMENT '状态' DEFAULT '0', `expireTime` varchar(19) NOT NULL COMMENT '邀请过期时间', `joinTime` varchar(19) NULL COMMENT '加入时间', INDEX `IDX_1618591e56fbd04cf4c8824f50` (`createTime`), INDEX `IDX_4f5a6552172e78d9ff026d0402` (`updateTime`), INDEX `IDX_69e651d814a6f2ff6fdbc7cf7a` (`tenantId`), UNIQUE INDEX `uk_family_invite_code` (`inviteCode`), INDEX `idx_family_member` (`memberUserId`), INDEX `idx_family_owner` (`ownerId`), PRIMARY KEY (`id`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- feedback_info
CREATE TABLE IF NOT EXISTS `feedback_info` (`id` int NOT NULL AUTO_INCREMENT COMMENT 'ID', `createTime` varchar(255) NOT NULL COMMENT '创建时间', `updateTime` varchar(255) NOT NULL COMMENT '更新时间', `tenantId` int NULL COMMENT '租户ID', `userId` int NOT NULL COMMENT '用户ID', `type` int NOT NULL COMMENT '反馈类型' DEFAULT '0', `content` text NOT NULL COMMENT '反馈内容', `images` json NULL COMMENT '截图', `contact` varchar(100) NULL COMMENT '联系方式', `status` int NOT NULL COMMENT '状态' DEFAULT '0', `reply` text NULL COMMENT '管理员回复', `replyTime` varchar(19) NULL COMMENT '回复时间', INDEX `IDX_232bf0e9e4f9c5cb3d27e7ef1e` (`createTime`), INDEX `IDX_4ffd9b572fa7730220b589f365` (`updateTime`), INDEX `IDX_23f51fc9fd0c5c19c32959b29e` (`tenantId`), INDEX `idx_feedback_user` (`userId`), PRIMARY KEY (`id`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- mall_merchant
CREATE TABLE IF NOT EXISTS `mall_merchant` (`id` int NOT NULL AUTO_INCREMENT COMMENT 'ID', `createTime` varchar(255) NOT NULL COMMENT '创建时间', `updateTime` varchar(255) NOT NULL COMMENT '更新时间', `tenantId` int NULL COMMENT '租户ID', `name` varchar(100) NOT NULL COMMENT '商家名称', `logo` varchar(255) NULL COMMENT 'Logo', `category` int NOT NULL COMMENT '经营类目' DEFAULT '0', `contactName` varchar(50) NULL COMMENT '联系人', `contactPhone` varchar(20) NULL COMMENT '联系电话', `licenses` text NULL COMMENT '营业执照/资质（JSON 数组）', `commissionRate` int NOT NULL COMMENT '平台抽佣（千分比）' DEFAULT '0', `ownerUserId` int NULL COMMENT '绑定的小程序用户ID（商家管理员）', `status` int NOT NULL COMMENT '状态' DEFAULT '0', `remark` varchar(500) NULL COMMENT '备注', INDEX `IDX_d4f89f73bf1a31776e354962e9` (`createTime`), INDEX `IDX_c90adcd991c997fe2a801ee4d9` (`updateTime`), INDEX `IDX_288d91f17569dac45ed9fdc123` (`tenantId`), INDEX `idx_mall_merchant_status` (`status`), PRIMARY KEY (`id`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- mall_order
CREATE TABLE IF NOT EXISTS `mall_order` (`id` int NOT NULL AUTO_INCREMENT COMMENT 'ID', `createTime` varchar(255) NOT NULL COMMENT '创建时间', `updateTime` varchar(255) NOT NULL COMMENT '更新时间', `tenantId` int NULL COMMENT '租户ID', `orderNo` varchar(64) NOT NULL COMMENT '订单号', `userId` int NOT NULL COMMENT '用户ID', `merchantId` int NOT NULL COMMENT '商家ID', `skuId` int NOT NULL COMMENT 'SKU ID', `snapshot` text NULL COMMENT '商品快照（标题/规格/图片）', `quantity` int NOT NULL COMMENT '数量' DEFAULT '1', `payAmount` bigint UNSIGNED NOT NULL COMMENT '实付金额（分）' DEFAULT '0', `status` int NOT NULL COMMENT '状态' DEFAULT '0', `address` text NULL COMMENT '收货信息快照（JSON）', `logisticsNo` varchar(64) NULL COMMENT '物流单号', `tradeNo` varchar(64) NULL COMMENT '第三方支付流水号', `payTime` varchar(19) NULL COMMENT '支付时间', `sourceMessageId` int NULL COMMENT '来源提醒消息ID（从商品卡片下单）', `targetType` int NOT NULL COMMENT '关联档案类型' DEFAULT '0', `targetId` int NULL COMMENT '关联档案ID', INDEX `IDX_ff3e6598af1feaeb42fee5d7f0` (`createTime`), INDEX `IDX_6d5727d85e87fec283579e1a21` (`updateTime`), INDEX `IDX_19bf47e413b0b37fdf6b83a272` (`tenantId`), UNIQUE INDEX `uk_mall_order_no` (`orderNo`), INDEX `idx_mall_order_merchant` (`merchantId`, `status`), INDEX `idx_mall_order_user` (`userId`), PRIMARY KEY (`id`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- mall_product_sku
CREATE TABLE IF NOT EXISTS `mall_product_sku` (`id` int NOT NULL AUTO_INCREMENT COMMENT 'ID', `createTime` varchar(255) NOT NULL COMMENT '创建时间', `updateTime` varchar(255) NOT NULL COMMENT '更新时间', `tenantId` int NULL COMMENT '租户ID', `merchantId` int NOT NULL COMMENT '商家ID', `title` varchar(100) NOT NULL COMMENT '商品名称', `specName` varchar(100) NULL COMMENT '规格名称', `target` int NOT NULL COMMENT '适用对象' DEFAULT '0', `species` varchar(255) NULL COMMENT '适用物种（JSON 数组，对应 pet_info.species）', `remindCategory` varchar(20) NULL COMMENT '关联提醒分类（water/fertilize/vaccine/deworm/medication）', `image` varchar(255) NULL COMMENT '主图', `images` text NULL COMMENT '详情图（JSON 数组）', `price` bigint UNSIGNED NOT NULL COMMENT '售价（分）' DEFAULT '0', `originalPrice` bigint UNSIGNED NOT NULL COMMENT '划线价（分）' DEFAULT '0', `stock` int NOT NULL COMMENT '库存' DEFAULT '0', `sales` int NOT NULL COMMENT '销量' DEFAULT '0', `status` int NOT NULL COMMENT '状态' DEFAULT '0', `sort` int NOT NULL COMMENT '排序' DEFAULT '0', INDEX `IDX_f76606ac9ef2f71b7a9ff3afda` (`createTime`), INDEX `IDX_73dc3f52d4843eb527b6dd6a31` (`updateTime`), INDEX `IDX_bb0333ef9045af39feb22c1443` (`tenantId`), INDEX `idx_mall_sku_remind` (`remindCategory`, `status`), INDEX `idx_mall_sku_merchant` (`merchantId`), PRIMARY KEY (`id`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- member_info
CREATE TABLE IF NOT EXISTS `member_info` (`id` int NOT NULL AUTO_INCREMENT COMMENT 'ID', `createTime` varchar(255) NOT NULL COMMENT '创建时间', `updateTime` varchar(255) NOT NULL COMMENT '更新时间', `tenantId` int NULL COMMENT '租户ID', `storageTerms` text NULL COMMENT '按订单排列的剩余会员区间', `lifetimeMB` int NOT NULL COMMENT '终身会员容量 MB' DEFAULT '0', `userId` int NOT NULL COMMENT '用户ID', `expireTime` varchar(20) NULL COMMENT '到期时间', `isLifetime` int NOT NULL COMMENT '终身会员' DEFAULT '0', `firstYearUsed` int NOT NULL COMMENT '已享首年优惠' DEFAULT '0', INDEX `IDX_e91ade3043aa75f6569751c354` (`createTime`), INDEX `IDX_53b6369b1501d07548a5d4b87b` (`updateTime`), INDEX `IDX_c8f6d55c4a9f9d8897e0c69286` (`tenantId`), UNIQUE INDEX `IDX_04ddba566fdc6de25bb4919f91` (`userId`), PRIMARY KEY (`id`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- member_log
CREATE TABLE IF NOT EXISTS `member_log` (`id` int NOT NULL AUTO_INCREMENT COMMENT 'ID', `createTime` varchar(255) NOT NULL COMMENT '创建时间', `updateTime` varchar(255) NOT NULL COMMENT '更新时间', `tenantId` int NULL COMMENT '租户ID', `userId` int NOT NULL COMMENT '用户ID', `type` int NOT NULL COMMENT '类型' DEFAULT '0', `days` int NOT NULL COMMENT '变更天数，终身为 -1' DEFAULT '0', `expireTime` varchar(20) NULL COMMENT '变更后到期时间', `isLifetime` int NOT NULL COMMENT '变更后是否终身' DEFAULT '0', `orderId` int NULL COMMENT '关联订单ID', `operatorId` int NULL COMMENT '操作人（后台管理员ID）', `remark` varchar(200) NULL COMMENT '备注', INDEX `IDX_acc166b7d2cb364975eca9a909` (`createTime`), INDEX `IDX_79b912fc4fcd80518d783ba84b` (`updateTime`), INDEX `IDX_9f877d8d02843389d0034e7f95` (`tenantId`), INDEX `IDX_402bfd7091980a96e979181618` (`userId`), INDEX `IDX_77a3944cc9b0fd4bce112cd15d` (`orderId`), PRIMARY KEY (`id`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- message_info
CREATE TABLE IF NOT EXISTS `message_info` (`id` int NOT NULL AUTO_INCREMENT COMMENT 'ID', `createTime` varchar(255) NOT NULL COMMENT '创建时间', `updateTime` varchar(255) NOT NULL COMMENT '更新时间', `tenantId` int NULL COMMENT '租户ID', `userId` int NOT NULL COMMENT '用户ID', `type` int NOT NULL COMMENT '类型' DEFAULT '0', `category` varchar(20) NOT NULL COMMENT '分类（water/fertilize/vaccine/deworm/medication/member/order/family/system）' DEFAULT 'system', `title` varchar(100) NOT NULL COMMENT '标题', `content` varchar(500) NULL COMMENT '内容', `image` varchar(255) NULL COMMENT '配图', `bizType` varchar(30) NULL COMMENT '关联业务（plant/pet/pet_health/order/family）', `bizId` int NULL COMMENT '关联业务ID', `page` varchar(255) NULL COMMENT '点击跳转的小程序页面', `dedupeKey` varchar(120) NULL COMMENT '去重键', `readFlag` int NOT NULL COMMENT '已读' DEFAULT '0', `pushStatus` int NOT NULL COMMENT '推送状态' DEFAULT '0', `pushChannel` int NOT NULL COMMENT '推送渠道' DEFAULT '0', `pushError` varchar(255) NULL COMMENT '推送失败原因', `extra` text NULL COMMENT '扩展数据（JSON，预留商品卡片等）', INDEX `IDX_ecbc890fdc13fe4be948d8e7a4` (`createTime`), INDEX `IDX_2452ffebcaa05c1aed947bcfe7` (`updateTime`), INDEX `IDX_cce0cb65a9b848e4eb5755e1b3` (`tenantId`), UNIQUE INDEX `IDX_f9676a6c7a02975f4e26595bc7` (`dedupeKey`), INDEX `idx_message_info_user` (`userId`, `type`, `readFlag`), PRIMARY KEY (`id`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- message_setting
CREATE TABLE IF NOT EXISTS `message_setting` (`id` int NOT NULL AUTO_INCREMENT COMMENT 'ID', `createTime` varchar(255) NOT NULL COMMENT '创建时间', `updateTime` varchar(255) NOT NULL COMMENT '更新时间', `tenantId` int NULL COMMENT '租户ID', `userId` int NOT NULL COMMENT '用户ID', `enabled` int NOT NULL COMMENT '通知总开关（关闭后只保留站内消息）' DEFAULT '1', `remindTime` varchar(5) NOT NULL COMMENT '每日提醒时间 HH:mm' DEFAULT '09:00', `water` int NOT NULL COMMENT '浇水提醒' DEFAULT '1', `fertilize` int NOT NULL COMMENT '施肥提醒' DEFAULT '1', `vaccine` int NOT NULL COMMENT '疫苗提醒' DEFAULT '1', `deworm` int NOT NULL COMMENT '驱虫提醒' DEFAULT '1', `medication` int NOT NULL COMMENT '用药提醒' DEFAULT '1', `advanceDays` int NOT NULL COMMENT '疫苗/驱虫提前提醒天数（7/3/0）' DEFAULT '7', INDEX `IDX_d2d5e4dd271ca437360c4673ff` (`createTime`), INDEX `IDX_8eef11914ce7520146356f7b01` (`updateTime`), INDEX `IDX_3436c852e0ce28422bd0c4b8e5` (`tenantId`), UNIQUE INDEX `IDX_d27d7fdf55207e799d2be8a936` (`userId`), PRIMARY KEY (`id`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- message_snooze
CREATE TABLE IF NOT EXISTS `message_snooze` (`id` int NOT NULL AUTO_INCREMENT COMMENT 'ID', `createTime` varchar(255) NOT NULL COMMENT '创建时间', `updateTime` varchar(255) NOT NULL COMMENT '更新时间', `tenantId` int NULL COMMENT '租户ID', `userId` int NOT NULL COMMENT '用户ID', `bizType` varchar(30) NOT NULL COMMENT '业务类型（plant/pet_health）', `bizId` int NOT NULL COMMENT '业务ID', `untilDate` varchar(10) NOT NULL COMMENT '延后到（含当天恢复提醒）', INDEX `IDX_208e3fcd8d2e60af84b9625a6c` (`createTime`), INDEX `IDX_9f099a12268ebb6f27aa38573a` (`updateTime`), INDEX `IDX_fe63f3a350184dc501ae366aa0` (`tenantId`), UNIQUE INDEX `uk_message_snooze` (`bizType`, `bizId`), PRIMARY KEY (`id`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- message_subscribe
CREATE TABLE IF NOT EXISTS `message_subscribe` (`id` int NOT NULL AUTO_INCREMENT COMMENT 'ID', `createTime` varchar(255) NOT NULL COMMENT '创建时间', `updateTime` varchar(255) NOT NULL COMMENT '更新时间', `tenantId` int NULL COMMENT '租户ID', `userId` int NOT NULL COMMENT '用户ID', `templateKey` varchar(50) NOT NULL COMMENT '模板标识（care/medication）', `remainCount` int NOT NULL COMMENT '剩余可发送次数' DEFAULT '0', INDEX `IDX_8196fe744aa18c3277896d3cd8` (`createTime`), INDEX `IDX_a599f6cfe35d96ba72f805ad93` (`updateTime`), INDEX `IDX_ab0eb3710cdeedc9e73cc1dad4` (`tenantId`), UNIQUE INDEX `uk_message_subscribe` (`userId`, `templateKey`), PRIMARY KEY (`id`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- order_info
CREATE TABLE IF NOT EXISTS `order_info` (`id` int NOT NULL AUTO_INCREMENT COMMENT 'ID', `createTime` varchar(255) NOT NULL COMMENT '创建时间', `updateTime` varchar(255) NOT NULL COMMENT '更新时间', `tenantId` int NULL COMMENT '租户ID', `userId` bigint NOT NULL COMMENT '用户ID', `orderNo` varchar(32) NOT NULL COMMENT '订单编号', `orderType` int NOT NULL COMMENT '订单类型' DEFAULT '0', `productId` bigint NULL COMMENT '商品ID', `productName` varchar(100) NULL COMMENT '商品名称', `quantity` int NOT NULL COMMENT '数量' DEFAULT '1', `originalPrice` bigint UNSIGNED NOT NULL COMMENT '商品原价（分）' DEFAULT '0', `discountAmount` bigint UNSIGNED NOT NULL COMMENT '优惠金额（分）' DEFAULT '0', `payAmount` bigint UNSIGNED NOT NULL COMMENT '实付金额（分）' DEFAULT '0', `payMethod` tinyint NULL COMMENT '支付方式', `status` tinyint NOT NULL COMMENT '订单状态' DEFAULT '0', `payTime` datetime NULL COMMENT '支付时间', `tradeNo` varchar(64) NULL COMMENT '第三方支付流水号', `payParams` text NULL COMMENT '下单快照（套餐类型、天数、是否首年优惠）', `refundAmount` bigint UNSIGNED NOT NULL COMMENT '退款金额（分）' DEFAULT '0', `refundTime` datetime NULL COMMENT '退款时间', `refundReason` varchar(200) NULL COMMENT '退款原因', `refundStatus` tinyint NOT NULL COMMENT '退款状态' DEFAULT '0', `refundApplyTime` datetime NULL COMMENT '退款申请时间', `refundAuditTime` datetime NULL COMMENT '退款审批时间', `refundAuditUserId` bigint NULL COMMENT '退款审批人ID', `refundRejectReason` varchar(200) NULL COMMENT '退款拒绝或失败原因', `refundNo` varchar(64) NULL COMMENT '商户退款单号', `platform` varchar(20) NULL COMMENT '下单平台', `clientIp` varchar(45) NULL COMMENT '客户端IP', `remark` varchar(200) NULL COMMENT '备注', INDEX `IDX_2d4cfa09457c5cfbe49b1ef343` (`createTime`), INDEX `IDX_2db1526a97d406d32d904a3433` (`updateTime`), INDEX `IDX_2dc1acd81cd3b022f110b4f696` (`tenantId`), INDEX `IDX_7661050b8720b3a23d1b973115` (`userId`), UNIQUE INDEX `IDX_4544f595250abd24e430dac772` (`orderNo`), INDEX `IDX_e575e40cd66ca773167f36dd0b` (`status`), INDEX `IDX_6526202d10e69cc4f8e8b6321c` (`refundStatus`), UNIQUE INDEX `IDX_afbb111d35c77eae96a1f444b7` (`refundNo`), PRIMARY KEY (`id`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- pet_dose_log
CREATE TABLE IF NOT EXISTS `pet_dose_log` (`id` int NOT NULL AUTO_INCREMENT COMMENT 'ID', `createTime` varchar(255) NOT NULL COMMENT '创建时间', `updateTime` varchar(255) NOT NULL COMMENT '更新时间', `tenantId` int NULL COMMENT '租户ID', `userId` int NOT NULL COMMENT '用户ID', `petId` int NOT NULL COMMENT '宠物ID', `healthId` int NOT NULL COMMENT '用药记录ID', `doseDate` varchar(10) NOT NULL COMMENT '服用日期', `doseTime` varchar(5) NOT NULL COMMENT '计划时间点 HH:mm', INDEX `IDX_90b3d055a50f8ba52a02b73d72` (`createTime`), INDEX `IDX_07b3890633b22cfef3d78b488a` (`updateTime`), INDEX `IDX_96630b3143a548720b8a7686c0` (`tenantId`), INDEX `idx_pet_dose_user` (`userId`), UNIQUE INDEX `uk_pet_dose` (`healthId`, `doseDate`, `doseTime`), PRIMARY KEY (`id`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- plant_disease
CREATE TABLE IF NOT EXISTS `plant_disease` (`id` int NOT NULL AUTO_INCREMENT COMMENT 'ID', `createTime` varchar(255) NOT NULL COMMENT '创建时间', `updateTime` varchar(255) NOT NULL COMMENT '更新时间', `tenantId` int NULL COMMENT '租户ID', `name` varchar(30) NOT NULL COMMENT '症状名（如黄叶）', `symptom` varchar(500) NOT NULL COMMENT '症状描述', `causes` text NOT NULL COMMENT '可能原因', `steps` text NOT NULL COMMENT '抢救步骤（JSON 数组：[{title, content}]）', `image` varchar(255) NULL COMMENT '配图', `status` int NOT NULL COMMENT '状态' DEFAULT '0', `source` int NOT NULL COMMENT '来源' DEFAULT '0', `sort` int NOT NULL COMMENT '排序' DEFAULT '0', INDEX `IDX_ab38df6a2db37afdc857f31aeb` (`createTime`), INDEX `IDX_4d80d2ba92ee36129e93be3a0b` (`updateTime`), INDEX `IDX_e72463ae09282ad3b9ca2f6729` (`tenantId`), INDEX `idx_plant_disease_status` (`status`), PRIMARY KEY (`id`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- plant_guide
CREATE TABLE IF NOT EXISTS `plant_guide` (`id` int NOT NULL AUTO_INCREMENT COMMENT 'ID', `createTime` varchar(255) NOT NULL COMMENT '创建时间', `updateTime` varchar(255) NOT NULL COMMENT '更新时间', `tenantId` int NULL COMMENT '租户ID', `speciesId` int NULL COMMENT '品种ID（空=通用）', `speciesName` varchar(100) NULL COMMENT '品种名（冗余展示）', `section` int NOT NULL COMMENT '分区' DEFAULT '0', `title` varchar(50) NOT NULL COMMENT '一句话要点', `content` text NOT NULL COMMENT '正文', `status` int NOT NULL COMMENT '状态' DEFAULT '0', `source` int NOT NULL COMMENT '来源' DEFAULT '0', `sort` int NOT NULL COMMENT '排序' DEFAULT '0', INDEX `IDX_2afbbf65c101350cdb5ebe669a` (`createTime`), INDEX `IDX_9e682076c61fb080e48de46ba1` (`updateTime`), INDEX `IDX_944439c81f47de3076ece3aa0a` (`tenantId`), INDEX `idx_plant_guide_species` (`speciesId`, `status`), PRIMARY KEY (`id`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- product_info
CREATE TABLE IF NOT EXISTS `product_info` (`id` int NOT NULL AUTO_INCREMENT COMMENT 'ID', `createTime` varchar(255) NOT NULL COMMENT '创建时间', `updateTime` varchar(255) NOT NULL COMMENT '更新时间', `tenantId` int NULL COMMENT '租户ID', `name` varchar(100) NOT NULL COMMENT '套餐名称', `subtitle` varchar(200) NULL COMMENT '副标题/宣传语', `planType` int NOT NULL COMMENT '套餐类型' DEFAULT '0', `storageMB` int NOT NULL COMMENT '账号基础容量或扩容包增量 MB' DEFAULT '0', `durationDays` int NOT NULL COMMENT '会员天数（终身卡忽略）' DEFAULT '30', `tagContent` varchar(30) NULL COMMENT '角标内容', `tagBackgroundColor` varchar(20) NULL COMMENT '角标背景色', `description` text NULL COMMENT '套餐描述', `originalPrice` bigint UNSIGNED NOT NULL COMMENT '原价（分）' DEFAULT '0', `sellPrice` bigint UNSIGNED NOT NULL COMMENT '售价（分）' DEFAULT '0', `firstPrice` bigint UNSIGNED NOT NULL COMMENT '首年优惠价（分，仅年卡、0 表示无优惠）' DEFAULT '0', `status` int NOT NULL COMMENT '状态' DEFAULT '1', `sortOrder` int NOT NULL COMMENT '排序' DEFAULT '0', INDEX `IDX_4ad8031b45b887df54e1839109` (`createTime`), INDEX `IDX_30f07def2a979b7112028a7ee9` (`updateTime`), INDEX `IDX_ec7c3e177ade46c00494984d39` (`tenantId`), PRIMARY KEY (`id`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- user_upload
CREATE TABLE IF NOT EXISTS `user_upload` (`id` int NOT NULL AUTO_INCREMENT COMMENT 'ID', `createTime` varchar(255) NOT NULL COMMENT '创建时间', `updateTime` varchar(255) NOT NULL COMMENT '更新时间', `tenantId` int NULL COMMENT '租户ID', `expiresAt` bigint NOT NULL COMMENT '预留/暂存截止毫秒，0 为已确认' DEFAULT '0', `duration` int NOT NULL COMMENT '视频时长（秒）' DEFAULT '0', `poster` varchar(500) NULL, `userId` int NOT NULL COMMENT '用户ID', `objectKey` varchar(200) NOT NULL COMMENT '存储对象键', `url` varchar(500) NULL COMMENT '上传完成后写入访问地址', `sizeBytes` int NOT NULL COMMENT '文件字节数', `mimeType` varchar(40) NOT NULL COMMENT '文件 MIME 类型', `purpose` varchar(24) NOT NULL COMMENT '业务用途' DEFAULT 'general', `storage` varchar(40) NOT NULL COMMENT '存储类型', INDEX `IDX_aa226c933fad78d388a013d4b0` (`createTime`), INDEX `IDX_7f6a594cf9693387a22f7ff27a` (`updateTime`), INDEX `IDX_3cef6d6bf7c3b7708f5c7947e7` (`tenantId`), UNIQUE INDEX `idx_user_upload_object` (`objectKey`), INDEX `idx_user_upload_owner` (`userId`), PRIMARY KEY (`id`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ========== 已有表的新增与变更 ==========
CALL maoyu_add_column('member_info', 'storageTerms', '`storageTerms` text NULL COMMENT ''按订单排列的剩余会员区间''');
CALL maoyu_add_column('member_info', 'lifetimeMB', '`lifetimeMB` int NOT NULL COMMENT ''终身会员容量 MB'' DEFAULT ''0''');
-- pet_health
CALL maoyu_add_column('pet_health', 'closed', '`closed` int NOT NULL COMMENT ''提醒已被后续记录接替'' DEFAULT ''0''');
CALL maoyu_add_column('pet_health', 'doseTimes', '`doseTimes` varchar(200) NULL COMMENT ''用药时间点（JSON 数组，HH:mm）''');
CALL maoyu_add_column('pet_health', 'endDate', '`endDate` varchar(255) NULL COMMENT ''疗程结束日期（用药）''');
CALL maoyu_add_column('pet_health', 'occurTime', '`occurTime` varchar(5) NULL COMMENT ''发生时间 HH:mm（打卡等）''');
CALL maoyu_add_column('pet_health', 'dosage', '`dosage` varchar(50) NULL COMMENT ''用量/每次剂量（驱虫、用药）''');
CALL maoyu_add_column('pet_health', 'hospital', '`hospital` varchar(100) NULL COMMENT ''医院（就医、疫苗）''');
CALL maoyu_add_column('pet_health', 'diagnosis', '`diagnosis` varchar(500) NULL COMMENT ''诊断/情况（就医）''');
CALL maoyu_add_column('pet_health', 'cost', '`cost` decimal(10,2) NULL COMMENT ''费用（元）''');
CALL maoyu_add_column('pet_health', 'remind', '`remind` int NOT NULL COMMENT ''是否提醒（疫苗/驱虫/用药）'' DEFAULT ''1''');
CALL maoyu_add_column('pet_health', 'sourceType', '`sourceType` int NOT NULL COMMENT ''数据来源'' DEFAULT ''0''');

-- pet_info
CALL maoyu_add_column('pet_info', 'shared', '`shared` int NOT NULL COMMENT ''共享给家庭成员'' DEFAULT ''0''');
CALL maoyu_add_column('pet_info', 'sourceType', '`sourceType` int NOT NULL COMMENT ''数据来源'' DEFAULT ''0''');

-- plant_care
CALL maoyu_add_column('plant_care', 'attachments', '`attachments` text NULL COMMENT ''照片和视频地址''');
CALL maoyu_add_column('plant_care', 'height', '`height` decimal(6,1) NULL COMMENT ''植株高度（cm）''');
CALL maoyu_add_column('plant_care', 'milestone', '`milestone` varchar(20) NULL COMMENT ''成长里程碑（新叶/开花/长高/换盆）''');

-- plant_info
CALL maoyu_add_column('plant_info', 'speciesId', '`speciesId` int NULL COMMENT ''品种库ID''');
CALL maoyu_add_column('plant_info', 'autoSeason', '`autoSeason` int NOT NULL COMMENT ''按季节自动调整浇水周期'' DEFAULT ''1''');
CALL maoyu_add_column('plant_info', 'waterRemindTime', '`waterRemindTime` varchar(5) NULL COMMENT ''单株浇水提醒时间 HH:mm，空值沿用账户设置''');
CALL maoyu_add_column('plant_info', 'waterOverdueRemind', '`waterOverdueRemind` int NOT NULL COMMENT ''逾期后继续提醒浇水'' DEFAULT ''1''');
CALL maoyu_add_column('plant_info', 'nextFertilizeDate', '`nextFertilizeDate` varchar(255) NULL COMMENT ''下次施肥日期（自动计算）''');
CALL maoyu_add_column('plant_info', 'shared', '`shared` int NOT NULL COMMENT ''共享给家庭成员'' DEFAULT ''0''');
CALL maoyu_add_column('plant_info', 'sourceType', '`sourceType` int NOT NULL COMMENT ''数据来源'' DEFAULT ''0''');

-- plant_species
CALL maoyu_add_column('plant_species', 'scientificName', '`scientificName` varchar(100) NULL COMMENT ''学名''');
CALL maoyu_add_column('plant_species', 'fertilizeCycleDays', '`fertilizeCycleDays` int NOT NULL COMMENT ''施肥周期（天，0=不需要）'' DEFAULT ''0''');
CALL maoyu_add_column('plant_species', 'status', '`status` int NOT NULL COMMENT ''状态'' DEFAULT ''1''');
CALL maoyu_add_column('plant_species', 'source', '`source` int NOT NULL COMMENT ''来源'' DEFAULT ''0''');

CALL maoyu_add_column('product_info', 'storageMB', '`storageMB` int NOT NULL COMMENT ''账号基础容量或扩容包增量 MB'' DEFAULT ''0''');
CALL maoyu_add_column('user_upload', 'expiresAt', '`expiresAt` bigint NOT NULL COMMENT ''预留/暂存截止毫秒，0 为已确认'' DEFAULT ''0''');
CALL maoyu_add_column('user_upload', 'duration', '`duration` int NOT NULL COMMENT ''视频时长（秒）'' DEFAULT ''0''');
CALL maoyu_add_column('user_upload', 'poster', '`poster` varchar(500) NULL');
DROP PROCEDURE IF EXISTS maoyu_add_column;
DROP PROCEDURE IF EXISTS maoyu_add_index;
