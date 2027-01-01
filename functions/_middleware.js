import {
  isDiscordAuthConfigured,
  getAllowedGuildIds,
  getAuthSession,
  json,
} from './api/_util.js';

function renderGatePage(env) {
  const guildName = String(env.DISCORD_GUILD_NAME || '').trim();
  const groupLabel = guildName
    ? `指定 Discord 群「${guildName}」成员`
    : '指定 Discord 服务器群成员';
  const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>BLACK SOULS II · 命定图鉴 · Discord 群验证</title>
<link rel="icon" type="image/png" href="/favicon.png">
<link rel="apple-touch-icon" href="/alice-icon.webp">
<style>
  * { box-sizing: border-box; }
  body {
    margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
    padding: 20px; background: radial-gradient(circle at 50% 20%, #191d2e 0%, #0b0c10 70%);
    color: #e6e2d8; font-family: "Microsoft YaHei", "PingFang SC", system-ui, sans-serif;
  }
  .gate-card {
    width: 100%; max-width: 460px; background: rgba(20, 23, 34, 0.94);
    border: 1px solid #353b52; border-radius: 16px; padding: 32px 28px 26px;
    text-align: center; box-shadow: 0 24px 64px rgba(0,0,0,0.65);
  }
  .alice-wrap {
    width: 112px; height: 112px; margin: 0 auto 16px; border-radius: 50%;
    padding: 3px; background: linear-gradient(135deg, #d4af63, #5865f2);
    box-shadow: 0 0 28px rgba(88, 101, 242, 0.35);
  }
  .alice-wrap img {
    width: 100%; height: 100%; border-radius: 50%; object-fit: cover; display: block;
    background: #0d0f17;
  }
  h1 { margin: 0 0 8px; font-size: 20px; color: #f1dfb4; letter-spacing: 0.4px; }
  .sub { margin: 0 0 20px; font-size: 13px; color: #9ea3b4; line-height: 1.7; }
  .dc-btn {
    display: inline-flex; align-items: center; justify-content: center; gap: 10px;
    width: 100%; padding: 13px 18px; border-radius: 10px; border: 1px solid #7289da;
    background: linear-gradient(135deg, #5865f2, #4752c4); color: #ffffff;
    font-size: 15px; font-weight: 700; text-decoration: none; cursor: pointer;
    box-shadow: 0 8px 22px rgba(88,101,242,0.35); transition: transform .12s, filter .15s;
  }
  .dc-btn:hover { filter: brightness(1.1); transform: translateY(-1px); }
  .tips {
    margin-top: 18px; padding-top: 14px; border-top: 1px solid #262b3d;
    font-size: 11.5px; color: #8c91a3; line-height: 1.7; text-align: left;
  }
  .tips b { color: #d8d3c8; }
</style>
</head>
<body>
  <main class="gate-card">
    <div class="alice-wrap">
      <img src="/alice-icon.webp" alt="Alice">
    </div>
    <h1>BLACK SOULS II · 命定图鉴</h1>
    <p class="sub">本站仅对 <b>${groupLabel}</b> 开放访问。<br>请先完成 Discord 身份与群成员验证后进入。</p>
    <a class="dc-btn" href="/api/auth/discord/login?mode=redirect">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028z"/></svg>
      <span>使用 Discord 验证并进入图鉴</span>
    </a>
    <div class="tips">
      • 仅读取基础账号标识与你所在的服务器列表用于核验群成员身份。<br>
      • 验证通过后 <b>7 天内免重复登录</b>，可直接浏览全图鉴、使用 AI 生成与投稿。
    </div>
  </main>
</body>
</html>`;
  return new Response(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
    },
  });
}

const PUBLIC_PATHS = new Set([
  '/favicon.png',
  '/favicon-64.png',
  '/alice-icon.webp',
  '/favicon.ico',
  '/api/health',
  '/api/auth/me',
  '/api/auth/logout',
  '/api/auth/discord/login',
  '/api/auth/discord/callback',
]);

export async function onRequest(context) {
  const { request, env, next } = context;
  const url = new URL(request.url);
  const p = url.pathname;

  // Always allow public icon assets, health check, OAuth endpoints, and CORS preflight
  if (request.method === 'OPTIONS' || PUBLIC_PATHS.has(p)) {
    return next();
  }

  // Only enforce entry gate when Discord OAuth env vars are configured
  if (!isDiscordAuthConfigured(env)) {
    return next();
  }

  const session = await getAuthSession(request, env);
  const allowedGuilds = getAllowedGuildIds(env);
  const isAuthed = Boolean(session && allowedGuilds.includes(String(session.guild_id || '')));

  if (!isAuthed) {
    if (p.startsWith('/api/')) {
      return json({ error: '请先完成 Discord 指定群成员验证' }, 401, request);
    }
    return renderGatePage(env);
  }

  const resp = await next();
  // Enable private browser caching for the large single-file Wiki HTML so reloads are instant
  // (private + Vary: Cookie guarantees CDN/shared caches never leak it to unauthenticated visitors)
  if (request.method === 'GET' && !p.startsWith('/api/') && resp.status === 200) {
    const newHeaders = new Headers(resp.headers);
    const isLongStatic = /^\/worldmap-/.test(p);
    newHeaders.set(
      'Cache-Control',
      isLongStatic
        ? 'private, max-age=86400, stale-while-revalidate=604800'
        : 'private, max-age=1800, stale-while-revalidate=86400'
    );
    newHeaders.set('Vary', 'Cookie');
    return new Response(resp.body, {
      status: resp.status,
      statusText: resp.statusText,
      headers: newHeaders,
    });
  }
  return resp;
}
