# GitHub 发布操作手册

这套方案把后端和管理端构建为 Docker 镜像，保存在 GitHub Container Registry（GHCR）。服务器只保存运行配置和数据；创建版本标签后，GitHub Actions 会构建镜像，经过 `production` 审批再更新容器。

> 用户端 H5 由 HBuilderX 手工构建，构建产物通过 GitHub Release 上传后自动部署；微信小程序审核发布仍是独立流程。

## 1. 提交发布文件

在电脑终端执行。命令只暂存本次发布文件，不会碰其他未提交改动：

```bash
cd /Users/zhangmunan/project/mao-yu-ye/backend
git add .gitignore .dockerignore src/comm/path.ts src/config/config.default.ts src/config/config.prod.ts Dockerfile.production deploy .github pnpm-lock.yaml
git commit -m "ci: add production deployment"
git push -u origin release/0.x

cd /Users/zhangmunan/project/mao-yu-ye/frontend/admin
git add .dockerignore Dockerfile.production .github
git commit -m "ci: add production deployment"
git push -u origin release/0.x

cd /Users/zhangmunan/project/mao-yu-ye/frontend/pet-app
git add .dockerignore Dockerfile.h5 deploy scripts .github config/prod.ts
git commit -m "ci: add H5 release deployment"
git push -u origin release/0.x
```

三个项目的首个发布分支统一为 `release/0.x`。后续开发从该发布分支创建 `feature/**`，完成后通过 Pull Request 合并回 `release/0.x`；正式版本只能从 `release/**` 构建和发布。现有 `8.x` 和 `main` 暂时保留为历史基线。

`backend/pnpm-lock.yaml` 过去被忽略，本次必须提交；它保证云端每次安装同一批依赖版本。

## 2. 初始化服务器（只做一次）

先确认服务器已有 Docker、Docker Compose v2、Nginx 和现有生产 MySQL。先备份数据库；本方案不会创建、删除或迁移数据库。

```bash
docker --version
docker compose version
sudo nginx -t
sudo mkdir -p /opt/apps/mao-yu-ye/uploads
sudo chown -R deploy:deploy /opt/apps/mao-yu-ye
```

将本目录的 `compose.production.yml` 上传为服务器上的 `/opt/apps/mao-yu-ye/compose.yml`，并将 `.env.production.example` 上传为 `/opt/apps/mao-yu-ye/.env.production`。编辑 `.env.production`：

- `DB_HOST` 保持 `mysql`，它会通过服务器已有的外部 Docker 网络 `app-net` 访问共享 MySQL。
- 填现有数据库的端口、账号、密码与库名。
- 执行 `openssl rand -hex 32`，把输出填入 `APP_KEYS`。
- 把三个镜像地址中的 `你的GitHub用户名` 改为实际 GitHub 用户名。

上传或以 `sudo` 创建 `.env.production` 后，执行以下命令。该文件包含密码，仍只允许部署用户 `deploy` 读取；GitHub Actions 通过该用户执行 Docker Compose，缺少文件所有权会导致 `permission denied`：

```bash
sudo chown deploy:deploy /opt/apps/mao-yu-ye/.env.production
sudo chmod 600 /opt/apps/mao-yu-ye/.env.production
```

继续使用现有 `app_user`，不要让应用使用 MySQL `root`。先确认它能从 Docker 网络连接并且仅拥有所需数据库权限：

```sql
SELECT User, Host FROM mysql.user WHERE User = 'app_user';
SHOW GRANTS FOR 'app_user'@'%';
```

`Host` 需要包含 `%` 或允许 `app-net` 网段，否则动态容器地址无法连接；授权中应包含 `maoyu.*`。如果缺少该库权限，再执行 `GRANT ALL PRIVILEGES ON maoyu.* TO 'app_user'@'%';`。MySQL 公网端口仍应由 UFW 和云安全组限制。

## 3. 让服务器能够拉取 GHCR 镜像

这一步只配置服务器拉取私有 Docker 镜像的权限，暂时不改 Nginx。

1. 登录 GitHub 网页，依次进入：头像 → **Settings** → **Developer settings** → **Personal access tokens** → **Tokens (classic)** → **Generate new token (classic)**。
2. Note 填 `maoyu-server-read-packages`，选择一个合理的过期时间，只勾选 `read:packages`，然后生成并立即复制 token。GitHub 关闭页面后不会再次显示完整 token。
3. SSH 登录服务器，确认当前用户和 Docker 权限。GitHub Secrets 中的 `DEPLOY_USER` 也应填写同一个 `deploy` 用户：

```bash
whoami
docker info
```

第一条应显示 `deploy`，第二条不能出现 `permission denied`。如果权限不生效，执行 `sudo usermod -aG docker deploy` 后退出 SSH 并重新登录。

4. 仍在服务器上执行：

```bash
docker login ghcr.io -u zhang-munan
```

看到 `Password:` 后粘贴刚才复制的 token 并回车。输入时屏幕不显示字符是正常现象；成功时会显示 `Login Succeeded`。不要把 token 写入仓库、命令脚本或 `.env.production`。

## 4. 配置宿主机 Nginx

Nginx 的作用是把同一公网域名的不同路径转发到仅监听本机的容器：`/maoyu_admin/` 转发到管理端 `127.0.0.1:8101`，`/maoyu_h5/` 转发到手机 H5 `127.0.0.1:8102`，`/maoyu_api/` 经管理端容器的 `/api/` 再转发到后端。建议先完成第一次容器部署，再启用这一配置；否则访问域名会暂时看到 502。

1. 确认 `example.com`（以及需要时的 `www.example.com`）DNS 已指向服务器，并确认 HTTPS 证书已经放在 `/etc/nginx/ssl/`。
2. 以 `deploy/nginx-site.conf.example` 为模板，检查域名和证书文件路径；三个入口分别为 `/maoyu_api/`、`/maoyu_admin/` 和 `/maoyu_h5/`。
3. 把修改后的文件放到服务器 `/etc/nginx/apps/maoyu.conf`。修改前先备份已有配置：

```bash
sudo cp /etc/nginx/apps/maoyu.conf /etc/nginx/apps/maoyu.conf.backup
sudo nano /etc/nginx/apps/maoyu.conf
```

如果第一条提示文件不存在，表示这是首次创建，可以忽略并直接执行第二条。在 nano 中粘贴配置后按 `Ctrl+O`、回车保存，再按 `Ctrl+X` 退出。

4. 检查配置。只有第一条显示 `syntax is ok` 和 `test is successful` 时，才执行第二条：

```bash
sudo nginx -t
sudo systemctl reload nginx
```

如果 `nginx -t` 报错，不要 reload，保留报错内容用于排查。

## 5. 配置 GitHub Secrets 和审批

### 5.1 在 Mac 生成无密码部署密钥

以下命令都在 Mac 终端执行。使用独立文件名，避免覆盖日常登录服务器使用的密钥：

```bash
ssh-keygen -t ed25519 \
  -f ~/.ssh/maoyu_github_actions \
  -N '' \
  -C "maoyu_github_actions"
```

`-N ''` 表示不设置 passphrase，这是当前 GitHub Actions 非交互登录所必需的。生成后会得到：

```text
~/.ssh/maoyu_github_actions       私钥，只能放入 GitHub Secret
~/.ssh/maoyu_github_actions.pub   公钥，安装到服务器
```

验证私钥没有 passphrase：

```bash
ssh-keygen -y -P '' \
  -f ~/.ssh/maoyu_github_actions >/dev/null \
  && echo "新密钥已无 passphrase"
```

### 5.2 把公钥安装到服务器

优先在 Mac 执行：

```bash
ssh-copy-id \
  -i ~/.ssh/maoyu_github_actions.pub \
  deploy@你的服务器IP
```

这里如果出现 `deploy@服务器IP's password:`，需要输入 Linux 服务器 `deploy` 用户的密码，不是 GitHub 密码，也不是密钥 passphrase。成功时会显示 `Number of key(s) added: 1`。

如果服务器禁止密码登录或出现 `Permission denied`，使用原来能成功登录服务器的方式手工安装：

1. 在 Mac 查看并复制公钥完整一行：

```bash
cat ~/.ssh/maoyu_github_actions.pub
```

2. 使用原来可用的 SSH 密钥或云服务器控制台登录服务器，确认 `whoami` 输出 `deploy`，再执行：

```bash
mkdir -p ~/.ssh
chmod 700 ~/.ssh
nano ~/.ssh/authorized_keys
```

在文件末尾新起一行，粘贴刚才复制的 `.pub` 公钥。按 `Ctrl+O`、回车保存，再按 `Ctrl+X` 退出，然后执行：

```bash
chmod 600 ~/.ssh/authorized_keys
```

### 5.3 测试 GitHub Actions 专用密钥

回到 Mac 执行：

```bash
ssh -o IdentitiesOnly=yes \
  -i ~/.ssh/maoyu_github_actions \
  deploy@你的服务器IP
```

正确结果是直接登录，既不询问 `Enter passphrase for key`，也不询问 `deploy@服务器IP's password`。登录后执行 `whoami`，应显示 `deploy`；再执行 `docker info`，不能出现 `permission denied`。

### 5.4 在三个 GitHub 仓库添加 Repository Secrets

在 Mac 显示私钥：

```bash
cat ~/.ssh/maoyu_github_actions
```

复制包括 `-----BEGIN OPENSSH PRIVATE KEY-----` 和 `-----END OPENSSH PRIVATE KEY-----` 在内的全部内容。不要复制 `.pub`，也不要把私钥发送给他人或提交到 Git。

分别进入后端、管理端和用户端三个仓库：**Settings → Secrets and variables → Actions → Repository secrets → New repository secret**，每个仓库都添加：

| 名称 | 内容 |
| --- | --- |
| `DEPLOY_HOST` | 服务器公网 IP 或域名（不带 `https://`） |
| `DEPLOY_PORT` | SSH 端口，通常 `22` |
| `DEPLOY_USER` | `deploy` |
| `DEPLOY_SSH_KEY` | `maoyu_github_actions` 私钥的完整多行内容（不是 `.pub`） |

GitHub 保存后只显示 Secret 名称，不再显示内容，这是正常现象。三个仓库最终都应看到 `DEPLOY_HOST`、`DEPLOY_PORT`、`DEPLOY_USER`、`DEPLOY_SSH_KEY`。

### 5.5 配置 production 审批环境

`production` 是 GitHub Actions 的“正式环境”开关。发布工作流中的 `Publish image and deploy production` 任务已经写了 `environment: production`；因此它在构建、测试完成后会先停在这里，**不会立即 SSH 到服务器更新容器**。审批人确认版本无误后，才允许该任务继续执行。

后端、管理端和 H5 是三个独立仓库，需要分别完成下面的设置。

1. 打开对应 GitHub 仓库，依次进入 **Settings → Environments**，点击 **New environment**。
2. 名称必须准确填写 `production`（全小写），然后点击 **Configure environment**。这个名称必须与工作流中的 `environment: production` 完全一致，否则审批规则不会生效。
3. 在 **Deployment protection rules** 中勾选 **Required reviewers**，选择负责上线确认的 GitHub 账号或团队，然后保存。只要其中一位被选中的审核人批准，发布即可继续；建议选择至少一名不是日常发版操作者的人。
   - 如果页面有 **Prevent self-review**，建议勾选：发起该次发布的人不能自己批准，避免绕过复核。
   - 若仓库为私有仓库但当前 GitHub 套餐没有显示 **Required reviewers**，这是套餐权限限制；可先保留 `production` 环境并继续发布，但本次不会有人工审批拦截。需要审批能力时，需使用支持私有仓库环境保护规则的套餐。
4. 在 **Deployment branches and tags** 选择 **Selected branches and tags**，添加两条规则：
   - Tag：`v*`，允许正常的版本标签（例如 `v0.1.0`）部署。
   - Branch：`release/**`，允许从发布分支手动执行回滚工作流；工作流仍会校验所填版本标签确实来自该发布分支。
5. 点击 **Save protection rules**（或页面的保存按钮）。不要在这个环境中重复填写第 5.4 节的 `DEPLOY_*` secrets；当前工作流读取的是仓库级 secrets。
6. 最后进入 **Settings → Actions → General → Workflow permissions**，选择 **Read and write permissions** 并保存。后端和管理端工作流需要该权限把 Docker 镜像推送到 GHCR；H5 仓库也建议保持相同设置，便于发布工作流一致运行。

配置完成后的实际发布流程如下：推送 `v0.1.0` 标签 → Actions 运行构建和测试 → `Publish image and deploy production` 显示 **Waiting** → 审批人进入该运行详情，点击 **Review deployments** → 勾选 `production` → 点击 **Approve and deploy** → 工作流才连接服务器并更新容器。若点击 **Reject**，该次工作流会失败，服务器不会更新。

GitHub 对环境保护规则和审批流程的官方说明见：[部署环境与保护规则](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments) 与 [审批部署](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/review-deployments)。

## 6. 第一次发布

先后端、再管理端；分别在两个仓库执行：

```bash
git tag v0.1.0
git push origin v0.1.0
```

打开 GitHub 的 **Actions** 页面，等待检查完成；在 `Publish image and deploy production` 等待处点 **Review deployments → Approve and deploy**。首次后端发布成功后，再发布管理端。

在服务器核查：

```bash
cd /opt/apps/mao-yu-ye
docker compose --env-file .env.production -f compose.yml ps
docker compose --env-file .env.production -f compose.yml logs --tail=100 maoyu-backend
```

## 7. 发布手机端 H5

1. 确保用户端代码已经通过 Pull Request 合并到对应的 `release/**` 分支，本地切换并更新。以下以 `release/0.x` 为例：

```bash
cd /Users/zhangmunan/project/mao-yu-ye/frontend/pet-app
git switch release/0.x
git pull --ff-only origin release/0.x
```

2. 在 HBuilderX 中打开 `pet-app`，选择 **发行 → 网站-PC Web或手机H5**。构建完成后确认存在 `unpackage/dist/build/web/index.html`。
3. 上传构建产物并创建 GitHub Release：

```bash
bash scripts/publish-h5-release.sh v0.1.0
```

脚本只上传一个 `h5-dist.tar.gz` Release 附件，不会把 `unpackage` 提交到 Git。Release 创建后，GitHub Actions 会构建 H5 Nginx 镜像；审批 `production` 后自动更新服务器 `127.0.0.1:8102`。
4. 确认宿主机 Nginx 已使用 `nginx-site.conf.example` 的同域名路径配置，然后运行 `sudo nginx -t && sudo systemctl reload nginx`。H5 访问地址为 `https://example.com/maoyu_h5/`。

## 日常发布与回滚

后端和管理端每次审核合并到 `release/**` 后创建新标签。H5 合并到 `release/**` 后由 HBuilderX 构建，再运行发布脚本创建 Release。工作流会验证版本提交确实属于远程 `release/**` 分支。只更新某一端，就只发布对应仓库。回滚时，在 GitHub **Actions → 对应工作流 → Run workflow**，在 `version` 填已发布过的旧标签，再审批即可。
