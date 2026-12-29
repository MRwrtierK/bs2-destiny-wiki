import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 18787);
const HOST = process.env.HOST || '0.0.0.0';
const ADMIN_KEY = process.env.ADMIN_KEY || '';
const HTML_FILE = process.env.WIKI_HTML || path.join(__dirname, 'public', 'index.html');
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, 'data', 'submissions.json');

const ALLOWED_KINDS = new Set(['skill', 'weapon', 'armor', 'item', 'state']);
const ALLOWED_QUALITIES = new Set(['普通', '优良', '稀有', '史诗', '传说', '神话', '唯一', '增益', '减益', '特殊']);

function sha256(str) {
  return crypto.createHash('sha256').update(String(str || ''), 'utf8').digest('hex');
}

function loadRows() {
  try {
    if (!fs.existsSync(DATA_FILE)) return [];
    const arr = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    return Array.isArray(arr) ? arr : [];
  } catch { return []; }
}

function saveRows(rows) {
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  const tmp = DATA_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(rows, null, 2), 'utf8');
  fs.renameSync(tmp, DATA_FILE);
}

function toPublic(r) {
  const { edit_token_hash, ...rest } = r;
  return rest;
}

function sanitizeFields(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const k of Object.keys(raw).slice(0, 20)) {
    if (!/^[a-z0-9_]{1,32}$/i.test(k)) continue;
    const v = String(raw[k] ?? '').trim();
    if (v) out[k] = v.slice(0, 4000);
  }
  return out;
}

function validate(body, isCreate) {
  if (!body || typeof body !== 'object') return { error: '请求体必须为 JSON 对象' };
  const author = String(body.author || '').trim().slice(0, 32);
  const title = String(body.title || '').trim().slice(0, 60);
  const quality = String(body.quality || '').trim().slice(0, 16);
  const fields = sanitizeFields(body.fields);
  if (!author) return { error: '投稿用户名不能为空' };
  if (!title) return { error: '命定化名称不能为空' };
  if (!ALLOWED_QUALITIES.has(quality)) return { error: '不支持的品质或状态类型' };
  if (!fields.effects) return { error: '请填写命定化效果内容' };
  const data = { author, title, quality, fields };
  if (isCreate) {
    const kind = String(body.kind || '').trim();
    const entry_id = Number(body.entry_id);
    if (!ALLOWED_KINDS.has(kind)) return { error: '该条目类型不支持投稿' };
    if (!Number.isInteger(entry_id) || entry_id <= 0 || entry_id > 99999) return { error: '无效的条目 ID' };
    data.kind = kind;
    data.entry_id = entry_id;
  }
  return { data };
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', chunk => {
      raw += chunk;
      if (raw.length > 256 * 1024) {
        reject(new Error('请求体过大'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try { resolve(JSON.parse(raw)); } catch { reject(new Error('JSON 格式错误')); }
    });
    req.on('error', reject);
  });
}

function sendJson(res, data, status = 200) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Admin-Key',
  });
  res.end(JSON.stringify(data));
}

export function createWikiServer() {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, X-Admin-Key',
      });
      return res.end();
    }

    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html' || url.pathname === '/BlackSouls2_Wiki.html')) {
      if (!fs.existsSync(HTML_FILE)) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end('未找到 Wiki HTML 文件: ' + HTML_FILE);
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return fs.createReadStream(HTML_FILE).pipe(res);
    }

    if (url.pathname === '/api/health' && req.method === 'GET') {
      const rows = loadRows();
      return sendJson(res, { ok: true, backend: 'local-node-json', count: rows.length });
    }

    if (url.pathname === '/api/submissions' && req.method === 'GET') {
      let rows = loadRows();
      const kind = url.searchParams.get('kind') || '';
      const entryId = url.searchParams.get('entry_id');
      if (kind) rows = rows.filter(r => r.kind === kind);
      if (entryId !== null && entryId !== '') rows = rows.filter(r => Number(r.entry_id) === Number(entryId));
      rows.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
      return sendJson(res, { items: rows.map(toPublic) });
    }

    if (url.pathname === '/api/submissions' && req.method === 'POST') {
      try {
        const body = await readBody(req);
        const v = validate(body, true);
        if (v.error) return sendJson(res, { error: v.error }, 400);
        const rawToken = String(body.edit_token || '').trim();
        if (rawToken.length < 8 || rawToken.length > 128) return sendJson(res, { error: '缺少有效编辑凭证' }, 400);
        const now = new Date().toISOString();
        const row = {
          id: 'sub_' + crypto.randomBytes(8).toString('hex'),
          kind: v.data.kind,
          entry_id: v.data.entry_id,
          author: v.data.author,
          title: v.data.title,
          quality: v.data.quality,
          fields: v.data.fields,
          likes: 0,
          edit_token_hash: sha256(rawToken),
          created_at: now,
          updated_at: now,
        };
        const rows = loadRows();
        rows.unshift(row);
        saveRows(rows);
        return sendJson(res, { item: toPublic(row) }, 201);
      } catch (err) {
        return sendJson(res, { error: err.message }, 400);
      }
    }

    const likeMatch = url.pathname.match(/^\/api\/submissions\/([^/]+)\/like$/);
    if (likeMatch && req.method === 'POST') {
      try {
        const id = decodeURIComponent(likeMatch[1]);
        const body = await readBody(req);
        const delta = Number(body.delta) < 0 ? -1 : 1;
        const rows = loadRows();
        const row = rows.find(r => r.id === id);
        if (!row) return sendJson(res, { error: '投稿不存在' }, 404);
        row.likes = Math.max(0, Number(row.likes || 0) + delta);
        saveRows(rows);
        return sendJson(res, { ok: true, id, likes: row.likes });
      } catch (err) {
        return sendJson(res, { error: err.message }, 400);
      }
    }

    const idMatch = url.pathname.match(/^\/api\/submissions\/([^/]+)$/);
    if (idMatch && (req.method === 'PUT' || req.method === 'DELETE')) {
      try {
        const id = decodeURIComponent(idMatch[1]);
        const body = await readBody(req);
        const rows = loadRows();
        const idx = rows.findIndex(r => r.id === id);
        if (idx === -1) return sendJson(res, { error: '投稿不存在或已被删除' }, 404);
        const adminHeader = req.headers['x-admin-key'] || '';
        const isAdmin = Boolean(ADMIN_KEY && adminHeader === ADMIN_KEY);
        if (!isAdmin && sha256(body.edit_token || '') !== rows[idx].edit_token_hash) {
          return sendJson(res, { error: '无权操作他人的投稿' }, 403);
        }
        if (req.method === 'DELETE') {
          rows.splice(idx, 1);
          saveRows(rows);
          return sendJson(res, { ok: true, id });
        }
        const v = validate(body, false);
        if (v.error) return sendJson(res, { error: v.error }, 400);
        rows[idx] = {
          ...rows[idx],
          author: v.data.author,
          title: v.data.title,
          quality: v.data.quality,
          fields: v.data.fields,
          updated_at: new Date().toISOString(),
        };
        saveRows(rows);
        return sendJson(res, { item: toPublic(rows[idx]) });
      } catch (err) {
        return sendJson(res, { error: err.message }, 400);
      }
    }

    sendJson(res, { error: 'Not Found' }, 404);
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const srv = createWikiServer();
  srv.listen(PORT, HOST, () => {
    console.log(`[BS2 Wiki 多人投稿服务] 已启动：http://127.0.0.1:${PORT}/`);
    console.log(`[数据文件] ${DATA_FILE}`);
  });
}
