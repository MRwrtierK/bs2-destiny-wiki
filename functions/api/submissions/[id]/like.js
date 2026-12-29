import { json, optionsResp } from '../../_util.js';

export async function onRequestOptions() {
  return optionsResp();
}

export async function onRequestPost({ request, env, params }) {
  if (!env.DB) return json({ error: '未绑定 D1 数据库' }, 500);
  const id = String(params.id || '').trim();
  if (!id) return json({ error: '缺少投稿 ID' }, 400);

  let body = {};
  try { body = await request.json(); } catch {}
  const delta = Number(body.delta) < 0 ? -1 : 1;

  const existing = await env.DB.prepare('SELECT id FROM submissions WHERE id = ?').bind(id).first();
  if (!existing) return json({ error: '投稿不存在' }, 404);

  await env.DB.prepare(`
    UPDATE submissions
    SET likes = CASE WHEN likes + ? < 0 THEN 0 ELSE likes + ? END
    WHERE id = ?
  `).bind(delta, delta, id).run();

  const row = await env.DB.prepare('SELECT likes FROM submissions WHERE id = ?').bind(id).first();
  return json({ ok: true, id, likes: Number(row?.likes || 0) });
}
