-- schema.sql 后执行。只补未配置的档位和缺失的扩容商品，不覆盖后台价格。
UPDATE product_info SET storageMB=CASE planType WHEN 0 THEN 1000 WHEN 1 THEN 3000 WHEN 2 THEN 5000 END
WHERE planType IN (0,1,2) AND storageMB=0;

INSERT INTO product_info (name,planType,storageMB,durationDays,originalPrice,sellPrice,firstPrice,status,sortOrder,createTime,updateTime)
SELECT CONCAT(gb,' GB 空间扩容包'),3,gb*1000,365,price,price,0,1,10+gb,NOW(),NOW()
FROM (SELECT 5 gb,1200 price UNION ALL SELECT 20,3600) s
WHERE NOT EXISTS (SELECT 1 FROM product_info p WHERE p.planType=3 AND p.storageMB=s.gb*1000);

-- 依据仍然有效的历史订单回填剩余期限。无法可靠还原的时段保留年卡容量，并单列供复核。
UPDATE member_info m JOIN (
 SELECT o.userId,MAX(o.id) oid FROM order_info o
 WHERE o.status=1 AND o.orderType=0 GROUP BY o.userId HAVING COUNT(*)=1
) a ON a.userId=m.userId JOIN order_info o ON o.id=a.oid
SET m.storageTerms=JSON_ARRAY(JSON_OBJECT('orderId',o.id,'plan',CAST(JSON_UNQUOTE(JSON_EXTRACT(o.payParams,'$.planType')) AS UNSIGNED),
 'mb',IF(JSON_EXTRACT(o.payParams,'$.planType')=0,1000,3000),
 'end',TIMESTAMPDIFF(SECOND,'1970-01-01 08:00:00',m.expireTime)*1000))
WHERE m.storageTerms IS NULL AND m.isLifetime=0 AND m.expireTime>UTC_TIMESTAMP()+INTERVAL 8 HOUR
AND JSON_VALID(o.payParams) AND JSON_EXTRACT(o.payParams,'$.planType') IN (0,1)
AND EXISTS (SELECT 1 FROM member_log l WHERE l.userId=m.userId AND l.orderId=o.id AND l.type=0 AND l.expireTime=m.expireTime);

-- 仅从同一账号已确认的文件建立引用，保留已隐藏的选项。
INSERT IGNORE INTO album_item (userId,uploadId,kind,profileId,source,recordId,day,hidden,createTime,updateTime)
SELECT r.userId,u.id,'pet',r.petId,'checkin',r.id,r.occurDate,0,NOW(),NOW()
FROM pet_health r JOIN user_upload u ON u.userId=r.userId AND u.url IS NOT NULL AND u.expiresAt=0
WHERE r.type=5 AND JSON_CONTAINS(IF(JSON_VALID(r.attachments),r.attachments,'[]'),JSON_QUOTE(u.url));

INSERT IGNORE INTO album_item (userId,uploadId,kind,profileId,source,recordId,day,hidden,createTime,updateTime)
SELECT r.userId,u.id,'plant',r.plantId,CASE r.type WHEN 3 THEN 'growth' WHEN 0 THEN 'water' ELSE 'care' END,r.id,r.occurDate,0,NOW(),NOW()
FROM plant_care r JOIN user_upload u ON u.userId=r.userId AND u.url=r.photo AND u.expiresAt=0;

SELECT COUNT(*) AS reviewMemberTerms FROM member_info WHERE storageTerms IS NULL AND isLifetime=0 AND expireTime>UTC_TIMESTAMP()+INTERVAL 8 HOUR;
SELECT COUNT(*) AS legacyFilesWithoutUploadRow FROM plant_care r WHERE r.photo IS NOT NULL AND NOT EXISTS (SELECT 1 FROM user_upload f WHERE f.userId=r.userId AND f.url=r.photo);
UPDATE base_sys_menu SET perms=REPLACE(perms,'member:info:page','member:info:page,member:info:storage')
WHERE FIND_IN_SET('member:info:page',perms) AND NOT FIND_IN_SET('member:info:storage',perms);
