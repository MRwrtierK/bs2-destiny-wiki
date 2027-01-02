export const ALLOWED_KINDS = new Set(['skill', 'weapon', 'armor', 'item', 'state']);
export const ALLOWED_QUALITIES = new Set(['普通', '优良', '稀有', '史诗', '传说', '神话', '唯一', '增益', '减益', '特殊']);
export const SESSION_COOKIE_NAME = 'bs2_dc_session';
export const OAUTH_STATE_COOKIE = 'bs2_dc_state';

export function buildCorsHeaders(request) {
  const origin = request ? (request.headers.get('Origin') || '') : '';
  // Allow same-origin / pages.dev / localhost / null(file://) cleanly
  const allowOrigin = origin && origin !== 'null' ? origin : '*';
  const h = {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Admin-Key',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  };
  if (allowOrigin !== '*') {
    h['Access-Control-Allow-Credentials'] = 'true';
  }
  return h;
}

export function json(data, status = 200, request = null, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...buildCorsHeaders(request),
      ...extraHeaders,
    },
  });
}

export function optionsResp(request = null) {
  return new Response(null, { status: 204, headers: buildCorsHeaders(request) });
}

export async function sha256Hex(str) {
  const bytes = new TextEncoder().encode(String(str || ''));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

function b64urlEncode(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlDecode(str) {
  const pad = '='.repeat((4 - (str.length % 4)) % 4);
  const bin = atob(str.replace(/-/g, '+').replace(/_/g, '/') + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function getAllowedGuildIds(env) {
  return String(env?.DISCORD_GUILD_ID || '')
    .split(/[,;\s]+/)
    .map(s => s.trim())
    .filter(Boolean);
}

export function isDiscordAuthConfigured(env) {
  return Boolean(
    env &&
    String(env.DISCORD_CLIENT_ID || '').trim() &&
    String(env.DISCORD_CLIENT_SECRET || '').trim() &&
    String(env.DISCORD_GUILD_ID || '').trim()
  );
}

function getSessionSecret(env) {
  return String(env?.SESSION_SECRET || env?.DISCORD_CLIENT_SECRET || '').trim();
}

export async function signSessionToken(payload, env) {
  const secret = getSessionSecret(env);
  if (!secret) throw new Error('SESSION_SECRET 未配置');
  const body = b64urlEncode(new TextEncoder().encode(JSON.stringify(payload)));
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body));
  return body + '.' + b64urlEncode(new Uint8Array(sig));
}

export async function verifySessionToken(token, env) {
  const secret = getSessionSecret(env);
  if (!secret || !token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sigStr] = parts;
  try {
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify']
    );
    const sigBytes = b64urlDecode(sigStr);
    const ok = await crypto.subtle.verify('HMAC', key, sigBytes, new TextEncoder().encode(body));
    if (!ok) return null;
    const payload = JSON.parse(new TextDecoder().decode(b64urlDecode(body)));
    if (!payload || typeof payload !== 'object') return null;
    if (payload.exp && Date.now() > Number(payload.exp)) return null;
    return payload;
  } catch {
    return null;
  }
}

export function parseCookies(request) {
  const raw = request.headers.get('Cookie') || '';
  const map = {};
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) { try { map[k] = decodeURIComponent(v); } catch { map[k] = v; } }
  }
  return map;
}

export function makeSessionCookie(token, maxAgeSeconds = 60 * 60 * 24 * 7) {
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAgeSeconds}`;
}

export function clearSessionCookie() {
  return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

export async function getAuthSession(request, env) {
  // 1. Authorization: Bearer <token> (for cross-origin / file:// local HTML)
  const authHeader = request.headers.get('Authorization') || '';
  if (authHeader.startsWith('Bearer ')) {
    const tk = authHeader.slice(7).trim();
    const payload = await verifySessionToken(tk, env);
    if (payload) return payload;
  }
  // 2. HttpOnly cookie (primary for web origin)
  const cookies = parseCookies(request);
  const ck = cookies[SESSION_COOKIE_NAME];
  if (ck) {
    const payload = await verifySessionToken(ck, env);
    if (payload) return payload;
  }
  return null;
}

export async function requireDiscordWriteAuth(request, env) {
  const configured = isDiscordAuthConfigured(env);
  const session = await getAuthSession(request, env);
  if (!configured) {
    // Graceful notice before admin finishes setting Discord secrets in CF dashboard
    // If REQUIRE_DISCORD_AUTH=true is explicitly set, block even when unconfigured
    if (String(env?.REQUIRE_DISCORD_AUTH || '').toLowerCase() === 'true') {
      return { ok: false, status: 503, error: '站长尚未在 Cloudflare 后台配置 Discord OAuth 环境变量（DISCORD_CLIENT_ID / DISCORD_CLIENT_SECRET / DISCORD_GUILD_ID）' };
    }
    return { ok: true, enforced: false, session: null };
  }
  if (!session || !session.uid) {
    return { ok: false, status: 401, error: '请先完成 Discord 指定群成员验证后再投稿或修改' };
  }
  const allowedGuilds = getAllowedGuildIds(env);
  if (!allowedGuilds.includes(String(session.guild_id || ''))) {
    return { ok: false, status: 403, error: '你的 Discord 验证已失效，请重新登录验证群成员身份' };
  }
  return { ok: true, enforced: true, session };
}

export function getClientIp(request) {
  return (
    request.headers.get('CF-Connecting-IP') ||
    request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
    'unknown'
  );
}

export async function checkRateLimit(env, bucketKey, maxHits, windowMs) {
  if (!env?.DB) return { allowed: true };
  const now = Date.now();
  try {
    const row = await env.DB.prepare('SELECT count, reset_at FROM rate_limits WHERE bucket = ?')
      .bind(bucketKey)
      .first();
    if (!row || Number(row.reset_at) <= now) {
      await env.DB.prepare(
        'INSERT INTO rate_limits (bucket, count, reset_at) VALUES (?, 1, ?) ON CONFLICT(bucket) DO UPDATE SET count = 1, reset_at = excluded.reset_at'
      ).bind(bucketKey, now + windowMs).run();
      return { allowed: true, remaining: maxHits - 1 };
    }
    const nextCount = Number(row.count) + 1;
    if (nextCount > maxHits) {
      const retrySec = Math.max(1, Math.ceil((Number(row.reset_at) - now) / 1000));
      return { allowed: false, retrySec };
    }
    await env.DB.prepare('UPDATE rate_limits SET count = ? WHERE bucket = ?')
      .bind(nextCount, bucketKey)
      .run();
    return { allowed: true, remaining: maxHits - nextCount };
  } catch {
    // Do not block valid users if rate_limits table has not been migrated yet
    return { allowed: true };
  }
}

export function sanitizeFields(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  const keys = Object.keys(raw).slice(0, 20);
  for (const k of keys) {
    if (!/^[a-z0-9_]{1,32}$/i.test(k)) continue;
    const v = String(raw[k] ?? '').replace(/\u0000/g, '').trim();
    if (!v) continue;
    out[k] = v.slice(0, 4000);
  }
  return out;
}

export function validatePayload(body, isCreate = true) {
  if (!body || typeof body !== 'object') return { error: '请求体必须为 JSON 对象' };
  const author = String(body.author || '').replace(/\u0000/g, '').trim().slice(0, 32);
  const title = String(body.title || '').replace(/\u0000/g, '').trim().slice(0, 60);
  const quality = String(body.quality || '').trim().slice(0, 16);
  const fields = sanitizeFields(body.fields);

  if (!author) return { error: '投稿用户名不能为空' };
  if (!title) return { error: '命定化名称不能为空' };
  if (!ALLOWED_QUALITIES.has(quality)) return { error: '不支持的品质或状态类型' };
  if (!fields.effects) return { error: '请填写命定化效果内容' };

  const out = { author, title, quality, fields };
  if (isCreate) {
    const kind = String(body.kind || '').trim();
    const entry_id = Number(body.entry_id);
    if (!ALLOWED_KINDS.has(kind)) return { error: '该条目类型不支持投稿（仅支持技能/武器/防具/道具/状态）' };
    if (!Number.isInteger(entry_id) || entry_id <= 0 || entry_id > 99999) return { error: '无效的条目 ID' };
    out.kind = kind;
    out.entry_id = entry_id;
  }
  return { data: out };
}

export function rowToItem(row) {
  let fields = {};
  try { fields = JSON.parse(row.fields_json || '{}'); } catch {}
  return {
    id: row.id,
    kind: row.kind,
    entry_id: Number(row.entry_id),
    author: row.author,
    title: row.title,
    quality: row.quality,
    fields,
    likes: Number(row.likes || 0),
    discord_user_id: row.discord_user_id || '',
    discord_username: row.discord_username || '',
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}
