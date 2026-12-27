# Chronos 后端

这个 Worker 处理邮箱验证码登录、设备间同步、反馈和版本查询。账号和同步记录存在 Cloudflare D1，验证码邮件由 Resend 发送。只在本机排计划和计时的话，不需要运行后端。

## 本地运行

在 `backend/` 目录下使用 Node.js 22 运行：

```bash
npm ci
npm run db:migrate:local
```

要测试邮箱登录，在同一目录建一个 `.dev.vars`，填写自己的密钥：

```dotenv
JWT_SECRET=your-local-signing-secret
RESEND_API_KEY=your-resend-api-key
```

在 [wrangler.jsonc](wrangler.jsonc) 里把 `RESEND_FROM_EMAIL` 改成 Resend 已验证域名下的发件地址。`.dev.vars` 留在本机。

运行 `npm run dev` 后，本地地址默认为 `http://localhost:8787`。要连到本地服务，把前端 [cloud-config.js](../app/src/main/assets/www/cloud-config.js) 中的 API 地址换成这个地址，`APP_ORIGIN` 则设为加载前端的网页地址。

前后端测试也从这个目录运行：

```bash
npm run test:all
```

## 部署到自己的账号

1. 用 Wrangler 登录自己的 Cloudflare 账号。需要新建 D1 时，运行 `npx wrangler d1 create chronos-db --location apac`。
2. 编辑 [wrangler.jsonc](wrangler.jsonc)，将 `DB` 绑定里的 `database_name` 和 `database_id` 换成自己的数据库，再填好 `APP_ORIGIN` 和 `RESEND_FROM_EMAIL`。
3. 核对数据库后，运行迁移，设置密钥并部署。

```bash
npm run db:migrate:remote
npx wrangler secret put JWT_SECRET
npx wrangler secret put RESEND_API_KEY
npm run deploy
```

网页发布或 APK 打包前，把部署后的 Worker 地址填进 [cloud-config.js](../app/src/main/assets/www/cloud-config.js)。

## 接口在哪

- `/v1/auth/` 下是验证码、登录、续期和退出。
- `/v1/sync/` 下是快照、同步事件和设备管理。
- `/v1/account/` 下是个人资料和账号删除。
- 反馈用 `POST /v1/feedback`，版本查询用 `GET /v1/app/latest`。

[路由和处理逻辑](src/index.js) · [数据库迁移](migrations/) · [返回项目首页](../README.md)
