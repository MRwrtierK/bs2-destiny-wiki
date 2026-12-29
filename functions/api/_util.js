export const ALLOWED_KINDS = new Set(['skill', 'weapon', 'armor', 'item', 'state']);
export const ALLOWED_QUALITIES = new Set(['普通', '优良', '稀有', '史诗', '传说', '神话', '唯一', '增益', '减益', '特殊']);

export const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Admin-Key',
  'Access-Control-Max-Age': '86400',
};

export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...CORS_HEADERS,
    },
  });
}

export function optionsResp() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function sha256Hex(str) {
  const bytes = new TextEncoder().encode(String(str || ''));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

export function sanitizeFields(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  const keys = Object.keys(raw).slice(0, 20);
  for (const k of keys) {
    if (!/^[a-z0-9_]{1,32}$/i.test(k)) continue;
    const v = String(raw[k] ?? '').trim();
    if (!v) continue;
    out[k] = v.slice(0, 4000);
  }
  return out;
}

export function validatePayload(body, isCreate = true) {
  if (!body || typeof body !== 'object') return { error: '请求体必须为 JSON 对象' };
  const author = String(body.author || '').trim().slice(0, 32);
  const title = String(body.title || '').trim().slice(0, 60);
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
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}
