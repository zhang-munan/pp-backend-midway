# 毛与叶上线配置清单

本清单覆盖从旧版本（首个提交 `8f2ee72`）升级到当前版本所需的数据库、环境变量、插件、微信后台与联调验证。
`<域名>` 指生产站点域名，后端统一挂在 `https://<域名>/maoyu_api`（见 `nginx-site.conf.example`）。

## 一、发布顺序

1. 备份生产库：`mysqldump --single-transaction --routines maoyu > maoyu-before-upgrade.sql`。
2. 首次部署依次执行 `deploy/sql` 下的四个脚本。已有业务菜单的实例只升级相册时，执行 `schema.sql` 和 `album.sql` 即可。
   1. `schema.sql`：新建业务表（含图片用量所需的 `user_upload`），给 `pet_info`、`pet_health`、`plant_info`、`plant_care`、`plant_species` 补列与索引。
   2. `seed.sql`：系统参数、会员套餐、品种库、通用攻略、病害急救的初始数据，已存在的数据不覆盖。
   3. `album.sql` 补齐历史套餐容量、扩容商品、可确认归属的相册引用和会员页权限。检查脚本末尾的核对清单，无法推断的限时会员暂按年卡容量保护。
   4. `menu_business.sql`：替换管理端业务菜单（运营中心、交易与会员、用户管理、宠物档案、植物档案、AI 助手、商城二期）。
3. 执行完菜单脚本后，到管理端「系统管理 → 角色列表」给非超管角色重新勾选业务菜单；脚本会删除旧业务菜单及其角色关联。
4. 发布后端镜像，确认启动日志无 `QueryFailedError`，访问 `https://<域名>/maoyu_api/app/base/comm/param?key=plusAgreement` 返回 `code: 1000`，说明服务与种子参数都已就绪。
5. 发布管理端镜像（构建前见第五节），用超管登录，确认首页是「数据看板」。
6. 小程序上传体验版，按第七节走完联调，再提交审核。

生产配置 `synchronize: false`、`initDB: false`、`initMenu: false`，所以表结构、种子数据和菜单都只能靠上面的 SQL，后端启动不会自动补。

### 重新生成 SQL

实体、种子或管理端菜单有改动时，在 `pp-backend-midway` 下重新生成并提交：

```bash
node scripts/build-ddl.mjs [基线提交，默认首个提交]   # → deploy/sql/schema.sql
node scripts/build-seed.mjs                          # → deploy/sql/seed.sql
node scripts/build-menu.mjs                          # → src/modules/base/menu.json + deploy/sql/menu_business.sql
```

`build-ddl.mjs` 会把基线提交检出到临时 worktree 后对比实体，基线应与生产库实际结构一致；如果生产库已经升级过，传入上次上线的提交。

## 二、环境变量（`/opt/apps/mao-yu-ye/.env.production`）

以 `deploy/.env.production.example` 为模板，重点核对：

| 变量 | 说明 |
| --- | --- |
| `JWT_SECRET` | 必填，`openssl rand -hex 32` 生成。留空会回落到代码里的固定默认值，任何人都能伪造登录态 |
| `TZ` | `Asia/Shanghai`，提醒、今日待办、看板按北京时间统计 |
| `UPLOAD_DOMAIN` | 本地存储时填 `https://<域名>/maoyu_api`；使用 OSS 时以插件配置为准 |
| `OPENAI_API_KEY` / `OPENAI_BASE_URL` / `OPENAI_MODEL` | AI 问答、识别、后台 AI 生成品种/攻略/病害都依赖它，未配置时这些功能报错 |
| `WX_SUBSCRIBE_STATE` | 订阅消息跳转版本：体验版联调用 `trial`，正式上线用 `formal` |
| `WX_SUBSCRIBE_CARE_TPL` / `WX_SUBSCRIBE_MEDICATION_TPL` | 小程序订阅消息模板 ID（见第四节） |
| `WX_MP_CARE_TPL` / `WX_MP_MEDICATION_TPL` | 服务号模板消息 ID，可选，订阅次数用完后的补充通道 |
| `*_FIELDS` | 模板字段映射，模板关键词与默认值不一致时才需要填写 |

模板字段默认映射（可用属性：`title` 标题、`content` 内容、`date` 日期、`time` 时间、`name` 对象名称）：

| 模板 | 默认映射 |
| --- | --- |
| 小程序养护提醒 | `{"thing1":"title","date2":"date","thing3":"content"}` |
| 小程序用药提醒 | `{"thing1":"title","time2":"time","thing3":"content"}` |
| 服务号养护提醒 | `{"thing1":"title","time2":"date","thing3":"content"}` |
| 服务号用药提醒 | `{"thing1":"title","time2":"time","thing3":"content"}` |

模板实际关键词以公众平台「模板详情」为准，例如关键词是 `thing2`/`date3` 时，填 `WX_SUBSCRIBE_CARE_FIELDS={"thing2":"title","date3":"date","thing4":"content"}`。

## 三、管理端插件与系统参数

在管理端「扩展管理 → 插件列表」安装并配置：

### wx（微信）

- `MiniApp.app_id` / `MiniApp.secret`：小程序。登录、手机号、订阅消息、内容安全 `msgSecCheck` 都用它取 access_token。
- `OfficialAccount.app_id` / `OfficialAccount.secret`：已认证服务号，可选。不能填写小程序 appid。
- 服务号与小程序需绑定到同一个微信开放平台账号，才能用 unionid 关联用户。每天 03:30 自动同步关注者，管理端「订阅次数」页也可以手动同步。

### pay-wx（微信支付 JSAPI）

- `appid` 与小程序一致，`mchid` 和 32 字节的 APIv3 密钥 `key` 均属于实际收款商户。
- pay-wx 1.0.3 的 `publicKey` 要填商户 API 证书 `apiclient_cert.pem`（首行 `BEGIN CERTIFICATE`），SDK 从中提取证书序列号。`privateKey` 填配套的商户私钥 `apiclient_key.pem`。证书与商户号不一致时，核对收款主体并更换配套证书，切勿自动更改商户号。
- 微信支付公钥模式下，`verifyPublicKey` 填微信支付公钥 `pub_key.pem`（首行 `BEGIN PUBLIC KEY`），用于验签。把它填到 `publicKey` 会导致 `Could not convert certificate from PEM: invalid type`。详见[微信支付验签说明](https://pay.wechatpay.cn/doc/v3/merchant/4012081606)。
- 上述文件使用后端容器内可读的绝对路径，建议将证书目录单独只读挂载到容器中。不要将私钥放到静态资源、上传目录或代码库。可在容器内运行 `openssl x509 -in /实际路径/apiclient_cert.pem -noout -subject -serial -dates` 核对证书归属、序列号和有效期。
- `notify_url`：`https://<域名>/maoyu_api/app/order/notify/wxpay`。
- 退款回调默认是 `notify_url` 后追加 `/refund`；需要单独指定时配置 `refund_notify_url`。
- 商户平台「产品中心 → 开发配置」需授权 JSAPI 支付，并关联小程序 appid。

### 上传（upload-oss / cos 等）

- 用户端图片先经业务 API 接收，再由上传插件的 `uploadWithKey` 写到 `maoyu/users/` 下的用户目录。数据导出仍写入 `maoyu/export/`。启用云存储插件时需确认其支持 `uploadWithKey`，并允许写入该路径。
- 相册和打卡媒体使用私有存储。自带本地插件将文件写入 `COOL_DATA_PATH/album`，需持久化并备份。云端需支持 OSS 私有写入、签名下载和删除，验证未签名原链接无法访问，再将下载域名配置到小程序。请勿给相册开公共读。其他插件需适配私有对象接口。
- `ALBUM_API_BASE` 默认沿用 `UPLOAD_DOMAIN`，应指向可访问的业务 API 根地址，含 `/maoyu_api`。`FREE_STORAGE_MB` 默认为 500。容量按十进制 MB 计算。
- 生产镜像已安装 FFmpeg。非容器部署需提供 `ffmpeg` 和 `ffprobe`。每批最多 9 项，单视频最多 60 秒且不超过 100 MB，单图上限为 20 MiB。宿主机 `/maoyu_api/` 和管理端容器 `/api/` 的 Nginx 都应配置 `client_max_body_size 105m`，为 multipart 请求预留空间。升级时需更新现有站点配置并发布新版管理端镜像。
- 已有图片继续通过原地址读取。所有 `user_upload` 中已成功留存的文件均按原字节数计量。旧文件回填需先核对实际大小，并验证归属后再计入。

### 系统参数（`seed.sql` 已写入默认值，在「系统管理 → 参数配置」修改）

| key | 说明 |
| --- | --- |
| `userAgreement` / `privacyPolicy` | 用户协议、隐私政策正文，上线前替换为法务定稿 |
| `plusAgreement` | 会员服务协议，购买页勾选 |
| `aiNotice` | AI 助手免责提示 |

## 四、微信公众平台

### 小程序

- 开发管理 → 服务器域名：
  - `request`：`https://<域名>`。
  - `uploadFile`：`https://<域名>`。
  - `downloadFile`：对象存储（或 `https://<域名>`）域名。数据导出下载 xlsx、年度报告海报绘制网络图片都依赖它。
- 订阅消息：在公共模板库选择「养护提醒」和「用药提醒」两类模板，ID 填入环境变量；关键词顺序与第二节映射保持一致。
- 用户隐私保护指引：声明手机号、相册/相机（宠物与植物照片、AI 识别）、剪贴板（家庭邀请码）。
- 内容安全：AI 问答走 `msgSecCheck`，需要 `wx` 插件的小程序配置可用；调用失败时只记日志，不阻断问答。
- 微信支付：「功能 → 微信支付」关联商户号。

### 服务号（可选）

- 模板消息：添加养护提醒、用药提醒模板，ID 填入 `WX_MP_*_TPL`。
- 模板跳转小程序：需在服务号后台关联该小程序。

## 五、管理端与小程序构建

- 管理端：生产后端关闭了 EPS，管理端只读仓库里的 `build/cool/eps.json`。每次后端管理接口有增减，在 `pp-frontend-admin` 下执行 `node scripts/sync-eps.mjs`（需要同级目录有 `pp-backend-midway` 源码），提交更新后的 `eps.json` 再构建。
- 小程序：`pp-frontend-app/.env.production` 中 `VITE_APP_HOST` 目前是占位值 `https://example.com`，构建前改为 `https://<域名>`。

## 六、定时任务（随后端进程自动启动）

| 任务 | 频率 | 作用 |
| --- | --- | --- |
| `message/job/reminder` | 每 15 分钟 | 每日养护/疫苗/驱虫提醒、按顿用药提醒，按业务键去重，重复执行不会重复推送 |
| `message/job/follower_sync` | 每天 03:30 | 同步服务号关注者 |
| `order/job/close_timeout` | 每分钟 | 关闭超时未支付订单 |
| `order/job/refund_reconcile` | 每分钟 | 对账处理中的退款 |

提醒任务有去重，重复执行不会重复推送；多实例部署时仍建议只让一个实例运行定时任务，避免重复调用微信接口。

## 七、端到端联调清单

使用体验版小程序与一个全新微信号，按顺序执行。每步的「核对」在管理端或数据库中确认。

| 步骤 | 操作 | 预期 | 核对 |
| --- | --- | --- | --- |
| 1. 登录 | 进入小程序 → 微信登录 → 授权手机号 → 同意协议 | 回到首页，「我的」显示昵称头像 | 管理端「用户列表」出现新用户；`user_wx` 有 type=0 记录 |
| 2. 建档 | 宠物 Tab 新建 1 只宠物；植物 Tab 新建 1 株植物并选品种 | 首页家庭墙出现两条档案；植物自动带出浇水/施肥周期 | 「宠物列表」「植物列表」可见，`sourceType=0` |
| 3. 记录 | 给宠物加疫苗记录（下次日期设为今天）和用药记录（每日 2 顿）；给植物打卡浇水 | 宠物时间线、植物养护记录出现对应条目；首页今日待办数量变化 | 「健康记录」「养护记录」可见 |
| 4. 收到提醒 | 在提醒设置页授权订阅消息，等待下一个 15 分钟周期，或在管理端「消息记录」点「立即执行提醒」 | 微信收到订阅消息，点击跳转到对应详情页；消息中心出现站内消息 | 「消息记录」推送状态为成功；「订阅次数」剩余次数减 1；再次执行不重复推送 |
| 5. AI 问答 | 首页 banner 进入 AI 助手，问诊模式提问 4 次；识别模式拍一张植物照片 | 前 3 次正常回答并结合档案信息；第 4 次提示开通 Plus；识别结果可一键建档 | 「会话日志」可见对话与安全检测状态；「额度用量」当日 used=3 |
| 6. 购买会员 | 「我的 → 会员」选择套餐 → 勾选会员协议 → 微信支付 | 支付成功后页面显示 Plus 与到期时间 | 「订单管理」订单状态已支付；「会员管理」「会员流水」各有一条发放记录 |
| 7. 解除权益限制 | 继续新建第 3 只宠物、第 3 株植物，AI 再提问，查看体重趋势、导出疫苗本 | 均不再被拦截 | 「额度用量」继续计数但不拦截 |
| 8. 退款 | 用户在订单页申请退款，管理端「订单管理」审核通过 | 微信到账，小程序会员状态恢复为免费版 | 订单退款状态为已退款；会员流水有回收记录；重复回调不重复回收 |
| 9. 导出数据 | 「我的 → 数据导出」全选内容导出 xlsx | 下载并可打开，包含宠物档案、植物档案、健康记录、养护与生长、照片 5 个 sheet | 若下载失败，先检查 `downloadFile` 合法域名 |

补充验证：

- 家庭共享：A 邀请 B，B 接受后只能查看 A 共享的档案，任何写操作都返回无权限；A 移除 B 后 B 立即看不到。
- 在 iPhone 和安卓微信小程序分别验证会员开通、取消和继续支付。新订单的平台标识为 `mp-weixin`，旧的 `iosPayEnabled` 参数不再控制购买。当前实现使用普通 JSAPI，会员商品正式发布前须核对[小程序虚拟支付接入要求](https://mp.weixin.qq.com/cgi-bin/announce?action=getannouncement&announce_id=11772091560sL6TW&lang=zh_CN)。
- 注销：「账号设置 → 注销」后档案、记录、消息、AI 会话被删除，用户匿名为「已注销-00{id}」；订单作为交易凭证保留。同一微信再次登录是全新账号。

## 八、已知限制

- 商城与商家菜单为二期占位，页面只展示规划；`mall_*` 表已建但没有业务接口。
- `.env.production.example` 与镜像名沿用 send 项目的值，部署前确认镜像仓库路径并替换示例中的密钥。
