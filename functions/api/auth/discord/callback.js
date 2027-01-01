import {
  isDiscordAuthConfigured, getAllowedGuildIds,
  OAUTH_STATE_COOKIE,
  parseCookies,
  signSessionToken,
  makeSessionCookie,
} from '../../_util.js';

function htmlResp(title, bodyHtml, status = 200, extraHeaders = {}) {
  const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>${title}</title><link rel="icon" type="image/png" href="/favicon.png">
<style>body{background:#0b0c12;color:#e6dfd1;font-family:"Microsoft YaHei",sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:20px;}
.box{max-width:520px;background:#141722;border:1px solid #2e344b;border-radius:12px;padding:24px;line-height:1.7;}
h2{margin:0 0 10px;color:#d4af63;font-size:18px;} a.btn{display:inline-block;margin-top:12px;padding:8px 16px;border-radius:6px;background:#2a3552;color:#e8f0ff;text-decoration:none;border:1px solid #4c6496;}
code{background:#0a0c12;padding:2px 6px;border-radius:4px;color:#9fc7ff;}</style></head>
<body><div class="box">${bodyHtml}</div></body></html>`;
  return new Response(html, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

function escapeHtml(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export async function onRequestGet({ request, env }) {
  if (!isDiscordAuthConfigured(env)) {
    return htmlResp('未配置', '<h2>Discord 验证尚未配置</h2><p>请站长先配置环境变量。</p><a class="btn" href="/">返回 Wiki</a>', 503);
  }

  const url = new URL(request.url);
  const code = url.searchParams.get('code') || '';
  const state = url.searchParams.get('state') || '';
  const errParam = url.searchParams.get('error') || '';
  const cookies = parseCookies(request);
  const savedState = cookies[OAUTH_STATE_COOKIE] || '';
  const clearStateCookie = `${OAUTH_STATE_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;

  if (errParam) {
    return htmlResp('取消授权', '<h2>已取消 Discord 授权</h2><p>你可以随时再次点击验证。</p><a class="btn" href="/">返回 Wiki</a>', 400, { 'Set-Cookie': clearStateCookie });
  }
  if (!code || !state || !savedState || state !== savedState) {
    return htmlResp('验证失效', '<h2>验证状态已过期或不匹配</h2><p>请关闭本页后重新点击「Discord 群成员验证」。</p><a class="btn" href="/">返回 Wiki</a>', 400, { 'Set-Cookie': clearStateCookie });
  }

  const mode = state.endsWith(':popup') ? 'popup' : 'redirect';
  const redirectUri = url.origin + '/api/auth/discord/callback';

  // 1. Exchange code for access token
  const tokenResp = await fetch('https://discord.com/api/oauth2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: String(env.DISCORD_CLIENT_ID).trim(),
      client_secret: String(env.DISCORD_CLIENT_SECRET).trim(),
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
    }),
  });
  if (!tokenResp.ok) {
    return htmlResp('登录失败', '<h2>Discord 授权令牌交换失败</h2><p>请检查 Redirect URI 是否已在 Discord 开发者后台登记为 <code>' + escapeHtml(redirectUri) + '</code>。</p><a class="btn" href="/">返回 Wiki</a>', 400, { 'Set-Cookie': clearStateCookie });
  }
  const tokenData = await tokenResp.json();
  const accessToken = tokenData.access_token;
  if (!accessToken) {
    return htmlResp('登录失败', '<h2>未获取到 Discord 令牌</h2><a class="btn" href="/">返回 Wiki</a>', 400, { 'Set-Cookie': clearStateCookie });
  }

  // 2. Fetch user identity and guild list in parallel
  const [userResp, guildsResp] = await Promise.all([
    fetch('https://discord.com/api/users/@me', { headers: { Authorization: 'Bearer ' + accessToken } }),
    fetch('https://discord.com/api/users/@me/guilds?limit=200', { headers: { Authorization: 'Bearer ' + accessToken } }),
  ]);
  if (!userResp.ok || !guildsResp.ok) {
    return htmlResp('读取失败', '<h2>读取 Discord 账号或群列表失败</h2><p>请重试登录。</p><a class="btn" href="/">返回 Wiki</a>', 502, { 'Set-Cookie': clearStateCookie });
  }

  const user = await userResp.json();
  const guilds = await guildsResp.json();
  const allowedGuilds = getAllowedGuildIds(env);
  const matchedGuild = Array.isArray(guilds)
    ? guilds.find(g => allowedGuilds.includes(String(g.id)))
    : null;

  if (!matchedGuild) {
    const inviteHtml = env.DISCORD_INVITE_URL
      ? `<p>请先加入指定 Discord 服务器：<a class="btn" href="${escapeHtml(env.DISCORD_INVITE_URL)}" target="_blank" rel="noopener noreferrer">前往加入 DC 群</a></p>`
      : '';
    return htmlResp(
      '非指定群成员',
      `<h2>⚠ 未检测到你加入指定的 Discord 群</h2>
       <p>当前登录账号：<code>${escapeHtml(user.global_name || user.username)}</code>（ID: ${escapeHtml(user.id)}）</p>
       <p>本站投稿功能仅对指定 Discord 服务器成员开放。浏览 Wiki 内容不受限制。</p>
       ${inviteHtml}
       <a class="btn" href="/">返回 Wiki</a>`,
      403,
      { 'Set-Cookie': clearStateCookie }
    );
  }

  // 3. Sign 7-day session token
  const displayName = String(user.global_name || user.username || '').slice(0, 32);
  const avatarUrl = user.avatar
    ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=64`
    : '';
  const sessionPayload = {
    uid: String(user.id),
    username: String(user.username || '').slice(0, 32),
    display_name: displayName,
    avatar: avatarUrl,
    guild_id: String(matchedGuild.id),
    iat: Date.now(),
    exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
  };
  const sessionToken = await signSessionToken(sessionPayload, env);

  const headers = new Headers();
  headers.append('Set-Cookie', clearStateCookie);
  headers.append('Set-Cookie', makeSessionCookie(sessionToken));
  headers.set('Cache-Control', 'no-store');

  if (mode === 'popup') {
    headers.set('Content-Type', 'text/html; charset=utf-8');
    // Post token back to opener (supports local file:// HTML as well as web origin)
    const msgPayload = JSON.stringify({
      type: 'bs2-dc-auth-ok',
      token: sessionToken,
      user: {
        id: sessionPayload.uid,
        username: sessionPayload.username,
        display_name: sessionPayload.display_name,
        avatar: sessionPayload.avatar,
      },
    }).replace(/</g, '\u003c');
    return new Response(
      `<!doctype html><meta charset="utf-8"><body style="background:#0b0c12;color:#8be0aa;font-family:sans-serif;padding:30px;text-align:center;">
      <h2>✓ Discord 群成员验证成功</h2><p>欢迎，${escapeHtml(displayName)}！正在返回 Wiki...</p>
      <script>try{if(window.opener){window.opener.postMessage(${msgPayload},'*');}setTimeout(function(){window.close();},450);}catch(e){}</script>
      <p><a href="/" style="color:#9fc7ff;">若窗口未自动关闭，点此返回</a></p></body>`,
      { status: 200, headers }
    );
  }

  headers.set('Location', '/?dc_auth=ok');
  return new Response(null, { status: 302, headers });
}
