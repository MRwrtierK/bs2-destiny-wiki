import { json, optionsResp, checkRateLimit, getClientIp } from '../../_util.js';

export async function onRequestOptions({ request }) {
  return optionsResp(request);
}

export async function onRequestPost({ request, env, params }) {
  if (!env.DB) return json({ error: '未绑定 D1 数据库' }, 500, request);
  const rl = await checkRateLimit(env, 'like:ip:' + getClientIp(request), 60, 5 * 60 * 1000);
  if (!rl.allowed) return json({ error: '点赞操作过于频繁，请稍后再试' }, 429, request);

  const id = String(params.id || '').trim();
  if (!id) return json({ error: '缺少投稿 ID' }, 400, request);

  let body = {};
  try { body = await request.json(); } catch {}
  const delta = Number(body.delta) < 0 ? -1 : 1;

  const existing = await env.DB.prepare('SELECT id FROM submissions WHERE id = ?').bind(id).first();
  if (!existing) return json({ error: '投稿不存在' }, 404, request);

  await env.DB.prepare(`
    UPDATE submissions
    SET likes = CASE WHEN likes + ? < 0 THEN 0 ELSE likes + ? END
    WHERE id = ?
  `).bind(delta, delta, id).run();

  const row = await env.DB.prepare('SELECT likes FROM submissions WHERE id = ?').bind(id).first();
  return json({ ok: true, id, likes: Number(row?.likes || 0) }, 200, request);
}
