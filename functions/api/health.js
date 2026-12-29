import { json, optionsResp } from './_util.js';

export async function onRequestOptions() {
  return optionsResp();
}

export async function onRequestGet({ env }) {
  if (!env.DB) {
    return json({ ok: false, error: '未绑定 D1 数据库 (binding: DB)' }, 500);
  }
  try {
    const row = await env.DB.prepare('SELECT COUNT(*) AS cnt FROM submissions').first();
    return json({ ok: true, backend: 'cloudflare-d1', count: Number(row?.cnt || 0) });
  } catch (err) {
    return json({ ok: false, error: '数据库查询失败，请确认已导入 schema.sql：' + err.message }, 500);
  }
}
