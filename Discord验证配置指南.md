# Discord 群成员验证（OAuth2）开启指南

当前网站（`https://bs2-destiny-wiki.pages.dev`）已内置完整的 **Discord 指定服务器成员验证 + 防刷限流 + CSP 安全头 + 纯前端直连 BYOK AI 生成器**。

目前因尚未填写你的 Discord 应用密钥，系统暂时处于「**安全降级兼容模式**」（可正常浏览与测试投稿）。只需 3 分钟按下面步骤配置 4 个环境变量，即可立刻强制开启「仅指定 Discord 群成员可投稿/修改/删除」：

## 第 1 步：创建 Discord 应用
1. 打开 [Discord Developer Portal](https://discord.com/developers/applications)，点击右上角 **New Application**，起名如 `BS2 命定百科验证`。
2. 左侧进入 **OAuth2** 页面：
   - 复制 **Client ID**（记为 `DISCORD_CLIENT_ID`）
   - 点击 **Reset Secret** 获取 **Client Secret**（记为 `DISCORD_CLIENT_SECRET`）
   - 在 **Redirects** 中添加以下回调地址并保存（Save Changes）：
     `https://bs2-destiny-wiki.pages.dev/api/auth/discord/callback`

## 第 2 步：获取你的 Discord 服务器（群）ID
1. 打开 Discord 客户端 → 设置 → 高级 → 开启 **开发者模式（Developer Mode）**。
2. 右键点击你的服务器图标 → **复制服务器 ID**（一串 18~19 位数字，记为 `DISCORD_GUILD_ID`）。

## 第 3 步：在 Cloudflare Pages 填入环境变量
打开 Cloudflare 控制台 → **Workers & Pages** → **bs2-destiny-wiki** → **Settings** → **Environment variables**（Production），添加以下 4 项（均建议勾选 Encrypt 加密）：

| 变量名 | 填什么 |
|---|---|
| `DISCORD_CLIENT_ID` | 第 1 步的 Client ID |
| `DISCORD_CLIENT_SECRET` | 第 1 步的 Client Secret |
| `DISCORD_GUILD_ID` | 第 2 步的服务器（群）ID（支持逗号分隔多个群 ID） |
| `SESSION_SECRET` | 任意 32 位以上随机字符串（用于给登录 Cookie 做 HMAC-SHA256 签名） |

> 可选：如需自定义提示里的服务器名称，可额外添加 `DISCORD_GUILD_NAME`（如 `黑魂命定交流群`）。

## 第 4 步：重新部署或等待生效
添加环境变量后，在 Cloudflare Pages 的 **Deployments** 点一下最新版本的 **Retry deployment**，即可立即生效！

生效后：
- 任何人仍可自由浏览百科、使用「✨ AI 一键生成」与「⚡ 解析命定 JSON」；
- 发布投稿 / 修改 / 删除将强制验证是否为指定 Discord 群成员，并自动给投稿打上 `DC已验证` 徽章，支持同 Discord 账号跨设备编辑/删除自己的投稿。
