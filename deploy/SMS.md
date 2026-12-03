# 手机验证码开关

后端环境变量 `SMS_USE_REAL_CODE` 控制手机号登录及短信换绑流程，前端通过公开接口 `/app/user/login/smsConfig` 读取模式。只返回模式，不返回其他短信配置。

| 设置 | 行为 |
| --- | --- |
| `False` | 合法手机号配合固定验证码 `9999` 登录或换绑；不需要先获取验证码；前端不打开图片验证或请求短信发送，后端发送接口也直接跳过图片校验、短信生成和发送。其他验证码不通过。 |
| `True` | 使用原有图片验证、随机短信验证码、限流及一次性验证码校验流程，`9999` 不作为固定验证码接受。 |

取值忽略大小写和两端空白。未设置或其他值均按 `True` 处理。验证码是否正确由后端校验，修改前端状态不能改变后端模式。

## 本地运行

在 `backend` 目录运行：

| 启动命令 | 自动加载的文件 |
| --- | --- |
| `npm run dev` 或 `npm run dev:local` | `.env.local` |
| `npm run dev:development` | `.env.development` |

两个文件都已创建并加入 Git 忽略规则，默认 `SMS_USE_REAL_CODE=False`。数据库暂时均使用现有本地 MySQL 配置；开发环境需要远程数据库时，在 `.env.development` 中修改 `DB_*`。`MYSQL_*` 旧变量仍兼容，并优先于同用途的 `DB_*`。

两个启动命令都沿用 Midway 的 `local` 开发配置与热更新，仅选择的环境变量文件不同。`APP_KEYS`、`JWT_SECRET` 和短信回调 token 分别生成，外部服务密钥与模板 ID 未配置的项保留为空。

命令行或系统中已设置的同名环境变量优先，例如临时开启随机验证码流程：

```sh
SMS_USE_REAL_CODE=True npm run dev
```

修改环境变量文件后，停止并重新启动已有开发服务；本地开发脚本不会加载 `.env.production`。以上命令需要在安装开发依赖后使用。

## Docker 部署

在服务器的 `.env.production` 中设置（模板见 `.env.production.example`）：

```dotenv
SMS_USE_REAL_CODE=False
```

变更环境变量后重新创建后端容器，随后刷新登录页读取新模式：

```sh
docker compose --env-file .env.production -f compose.yml up -d --force-recreate maoyu-backend
```

## 短信网关现状

本次仅实现模式开关。项目原有发送服务还未接入真实短信网关：`True` 模式仍生成随机验证码并写入后端日志，不会实际投递到手机。后续接入网关时替换 `UserSmsService.sendSms` 中的发送占位逻辑即可。

验证覆盖环境变量解析、固定验证码正确/错误、跳过图片验证和短信发送、切回 `True` 后拒绝固定码、真实模式缓存校验及一次性使用、模式接口返回值。前端在模式加载失败时阻止发送和提交，并提供重试入口。
