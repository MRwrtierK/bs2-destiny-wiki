import { isDiscordAuthConfigured, OAUTH_STATE_COOKIE } from '../../_util.js';

export async function onRequestGet({ request, env }) {
  if (!isDiscordAuthConfigured(env)) {
    return new Response(
      '<!doctype html><meta charset="utf-8"><body style="background:#0c0d14;color:#e6dfd1;font-family:sans-serif;padding:32px;line-height:1.8;">' +
      '<h2 style="color:#d4af63;">Discord 验证尚未配置完成</h2>' +
      '<p>请站长在 Cloudflare Pages → Settings → Environment variables 中添加以下变量并重新部署：</p>' +
      '<ul><li><code>DISCORD_CLIENT_ID</code></li><li><code>DISCORD_CLIENT_SECRET</code></li><li><code>DISCORD_GUILD_ID</code>（指定 DC 服务器 ID）</li><li><code>SESSION_SECRET</code>（随机长字符串）</li></ul>' +
      '<p><a href="/" style="color:#9fc7ff;">← 返回 Wiki</a></p></body>',
      { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
    );
  }

  const url = new URL(request.url);
  const mode = url.searchParams.get('mode') === 'popup' ? 'popup' : 'redirect';
  const stateNonce = crypto.randomUUID().replace(/-/g, '');
  const stateVal = stateNonce + ':' + mode;
  const redirectUri = url.origin + '/api/auth/discord/callback';

  const params = new URLSearchParams({
    client_id: String(env.DISCORD_CLIENT_ID).trim(),
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'identify guilds',
    state: stateVal,
    prompt: 'consent',
  });

  const cookie = `${OAUTH_STATE_COOKIE}=${encodeURIComponent(stateVal)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`;
  return new Response(null, {
    status: 302,
    headers: {
      Location: 'https://discord.com/oauth2/authorize?' + params.toString(),
      'Set-Cookie': cookie,
      'Cache-Control': 'no-store',
    },
  });
}
