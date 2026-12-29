import { json, optionsResp, sha256Hex, validatePayload, rowToItem } from '../_util.js';

export async function onRequestOptions() {
  return optionsResp();
}

export async function onRequestPut({ request, env, params }) {
  if (!env.DB) return json({ error: '未绑定 D1 数据库' }, 500);
  const id = String(params.id || '').trim();
  if (!id) return json({ error: '缺少投稿 ID' }, 400);

  let body;
  try { body = await request.json(); } catch { return json({ error: 'JSON 格式错误' }, 400); }

  const existing = await env.DB.prepare('SELECT * FROM submissions WHERE id = ?').bind(id).first();
  if (!existing) return json({ error: '投稿不存在或已被删除' }, 404);

  const adminKey = request.headers.get('X-Admin-Key') || '';
  const isAdmin = Boolean(env.ADMIN_KEY && adminKey && adminKey === env.ADMIN_KEY);
  const tokenHash = await sha256Hex(String(body.edit_token || ''));
  if (!isAdmin && tokenHash !== existing.edit_token_hash) {
    return json({ error: '无权修改他人的投稿' }, 403);
  }

  const v = validatePayload(body, false);
  if (v.error) return json({ error: v.error }, 400);

  const now = new Date().toISOString();
  const fieldsJson = JSON.stringify(v.data.fields);
  await env.DB.prepare(`
    UPDATE submissions
    SET author = ?, title = ?, quality = ?, fields_json = ?, updated_at = ?
    WHERE id = ?
  `).bind(v.data.author, v.data.title, v.data.quality, fieldsJson, now, id).run();

  const updated = await env.DB.prepare('SELECT * FROM submissions WHERE id = ?').bind(id).first();
  return json({ item: rowToItem(updated) });
}

export async function onRequestDelete({ request, env, params }) {
  if (!env.DB) return json({ error: '未绑定 D1 数据库' }, 500);
  const id = String(params.id || '').trim();
  if (!id) return json({ error: '缺少投稿 ID' }, 400);

  let body = {};
  try { body = await request.json(); } catch {}

  const existing = await env.DB.prepare('SELECT id, edit_token_hash FROM submissions WHERE id = ?').bind(id).first();
  if (!existing) return json({ error: '投稿不存在或已被删除' }, 404);

  const adminKey = request.headers.get('X-Admin-Key') || '';
  const isAdmin = Boolean(env.ADMIN_KEY && adminKey && adminKey === env.ADMIN_KEY);
  const tokenHash = await sha256Hex(String(body.edit_token || ''));
  if (!isAdmin && tokenHash !== existing.edit_token_hash) {
    return json({ error: '无权删除他人的投稿' }, 403);
  }

  await env.DB.prepare('DELETE FROM submissions WHERE id = ?').bind(id).run();
  return json({ ok: true, id });
}
