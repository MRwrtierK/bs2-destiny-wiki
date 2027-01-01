import {
  json,
  optionsResp,
  sha256Hex,
  validatePayload,
  rowToItem,
  requireDiscordWriteAuth,
} from '../_util.js';

export async function onRequestOptions({ request }) {
  return optionsResp(request);
}

async function checkOwnership(existing, body, auth, request, env) {
  const adminKey = request.headers.get('X-Admin-Key') || '';
  if (env.ADMIN_KEY && adminKey && adminKey === env.ADMIN_KEY) return true;
  if (auth.session?.uid && existing.discord_user_id && String(existing.discord_user_id) === String(auth.session.uid)) {
    return true;
  }
  const tokenHash = await sha256Hex(String(body?.edit_token || ''));
  if (tokenHash && tokenHash === existing.edit_token_hash) return true;
  return false;
}

export async function onRequestPut({ request, env, params }) {
  if (!env.DB) return json({ error: '未绑定 D1 数据库' }, 500, request);
  const auth = await requireDiscordWriteAuth(request, env);
  if (!auth.ok) return json({ error: auth.error, code: 'DISCORD_AUTH_REQUIRED' }, auth.status, request);

  const id = String(params.id || '').trim();
  if (!id) return json({ error: '缺少投稿 ID' }, 400, request);

  let body;
  try { body = await request.json(); } catch { return json({ error: 'JSON 格式错误' }, 400, request); }

  const existing = await env.DB.prepare('SELECT * FROM submissions WHERE id = ?').bind(id).first();
  if (!existing) return json({ error: '投稿不存在或已被删除' }, 404, request);

  if (!(await checkOwnership(existing, body, auth, request, env))) {
    return json({ error: '无权修改他人的投稿' }, 403, request);
  }

  const v = validatePayload(body, false);
  if (v.error) return json({ error: v.error }, 400, request);

  const now = new Date().toISOString();
  const fieldsJson = JSON.stringify(v.data.fields);
  await env.DB.prepare(`
    UPDATE submissions
    SET author = ?, title = ?, quality = ?, fields_json = ?, updated_at = ?
    WHERE id = ?
  `).bind(v.data.author, v.data.title, v.data.quality, fieldsJson, now, id).run();

  const updated = await env.DB.prepare('SELECT * FROM submissions WHERE id = ?').bind(id).first();
  return json({ item: rowToItem(updated) }, 200, request);
}

export async function onRequestDelete({ request, env, params }) {
  if (!env.DB) return json({ error: '未绑定 D1 数据库' }, 500, request);
  const auth = await requireDiscordWriteAuth(request, env);
  if (!auth.ok) return json({ error: auth.error, code: 'DISCORD_AUTH_REQUIRED' }, auth.status, request);

  const id = String(params.id || '').trim();
  if (!id) return json({ error: '缺少投稿 ID' }, 400, request);

  let body = {};
  try { body = await request.json(); } catch {}

  const existing = await env.DB.prepare('SELECT id, edit_token_hash, discord_user_id FROM submissions WHERE id = ?').bind(id).first();
  if (!existing) return json({ error: '投稿不存在或已被删除' }, 404, request);

  if (!(await checkOwnership(existing, body, auth, request, env))) {
    return json({ error: '无权删除他人的投稿' }, 403, request);
  }

  await env.DB.prepare('DELETE FROM submissions WHERE id = ?').bind(id).run();
  return json({ ok: true, id }, 200, request);
}
