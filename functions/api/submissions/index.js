import {
  ALLOWED_KINDS,
  json,
  optionsResp,
  sha256Hex,
  validatePayload,
  rowToItem,
  requireDiscordWriteAuth,
  checkRateLimit,
  getClientIp,
} from '../_util.js';

export async function onRequestOptions({ request }) {
  return optionsResp(request);
}

export async function onRequestGet({ request, env }) {
  if (!env.DB) return json({ error: '未绑定 D1 数据库' }, 500, request);
  const url = new URL(request.url);
  const kind = url.searchParams.get('kind') || '';
  const entryId = url.searchParams.get('entry_id');
  const limit = Math.min(2000, Math.max(1, Number(url.searchParams.get('limit') || 1000)));

  const where = [];
  const params = [];
  if (kind) {
    if (!ALLOWED_KINDS.has(kind)) return json({ items: [] }, 200, request);
    where.push('kind = ?');
    params.push(kind);
  }
  if (entryId !== null && entryId !== '') {
    where.push('entry_id = ?');
    params.push(Number(entryId));
  }
  const sql = `SELECT id, kind, entry_id, author, title, quality, fields_json, likes, discord_user_id, discord_username, created_at, updated_at
    FROM submissions ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY created_at DESC LIMIT ?`;
  params.push(limit);

  const { results } = await env.DB.prepare(sql).bind(...params).all();
  return json({ items: (results || []).map(rowToItem) }, 200, request);
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) return json({ error: '未绑定 D1 数据库' }, 500, request);

  // 1. Discord guild member auth check
  const auth = await requireDiscordWriteAuth(request, env);
  if (!auth.ok) return json({ error: auth.error, code: 'DISCORD_AUTH_REQUIRED' }, auth.status, request);

  // 2. Anti-spam rate limit: 25 creates per 10 minutes per DC user or IP
  const actorKey = auth.session?.uid ? ('post:dc:' + auth.session.uid) : ('post:ip:' + getClientIp(request));
  const rl = await checkRateLimit(env, actorKey, 25, 10 * 60 * 1000);
  if (!rl.allowed) {
    return json({ error: `提交过于频繁，请 ${rl.retrySec} 秒后再试` }, 429, request);
  }

  let body;
  try { body = await request.json(); } catch { return json({ error: 'JSON 格式错误' }, 400, request); }

  const v = validatePayload(body, true);
  if (v.error) return json({ error: v.error }, 400, request);

  const rawToken = String(body.edit_token || '').trim();
  if (rawToken.length < 8 || rawToken.length > 128) {
    return json({ error: '缺少有效的客户端编辑凭证' }, 400, request);
  }
  const tokenHash = await sha256Hex(rawToken);
  const id = 'sub_' + crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  const now = new Date().toISOString();
  const fieldsJson = JSON.stringify(v.data.fields);
  const dcUid = auth.session?.uid ? String(auth.session.uid) : '';
  const dcName = auth.session?.display_name ? String(auth.session.display_name).slice(0, 32) : '';

  await env.DB.prepare(`
    INSERT INTO submissions (id, kind, entry_id, author, title, quality, fields_json, likes, edit_token_hash, discord_user_id, discord_username, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)
  `).bind(
    id, v.data.kind, v.data.entry_id, v.data.author, v.data.title,
    v.data.quality, fieldsJson, tokenHash, dcUid, dcName, now, now
  ).run();

  return json({
    item: {
      id,
      kind: v.data.kind,
      entry_id: v.data.entry_id,
      author: v.data.author,
      title: v.data.title,
      quality: v.data.quality,
      fields: v.data.fields,
      likes: 0,
      discord_user_id: dcUid,
      discord_username: dcName,
      created_at: now,
      updated_at: now,
    }
  }, 201, request);
}
