import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const src = 'D:\\dolwand\\BlackSouls2_Wiki.html';
const publicDir = path.join(__dirname, 'public');
const dst = path.join(publicDir, 'index.html');

fs.mkdirSync(publicDir, { recursive: true });

const rawHtml = fs.readFileSync(src, 'utf8');
const nl = rawHtml.includes('\r\n') ? '\r\n' : '\n';
const html = rawHtml.replace(/\r\n/g, '\n');

const dbMarker = 'const DB = ';
const dbStart = html.indexOf(dbMarker);
if (dbStart < 0) throw new Error('未找到 const DB =');
const dbLineEnd = html.indexOf('\n', dbStart);
if (dbLineEnd < 0) throw new Error('DB 行结构异常');

const dbLine = html.slice(dbStart + dbMarker.length, dbLineEnd).trim();
const hasSemi = dbLine.endsWith(';');
const dbObj = JSON.parse(hasSemi ? dbLine.slice(0, -1) : dbLine);

if (dbObj.worldmap && !dbObj.worldmap._lazy) {
  const wm = dbObj.worldmap;

  function extractDataUri(dataUri, baseName) {
    const m = /^data:image\/(png|webp|jpeg|jpg);base64,(.+)$/i.exec(String(dataUri || ''));
    if (!m) return null;
    const ext = m[1].toLowerCase() === 'jpeg' ? 'jpg' : m[1].toLowerCase();
    const fileName = baseName + '.' + ext;
    const buf = Buffer.from(m[2], 'base64');
    fs.writeFileSync(path.join(publicDir, fileName), buf);
    return { url: '/' + fileName, bytes: buf.length };
  }

  const ingame = extractDataUri(wm.map_ingame_b64, 'worldmap-ingame');
  const mira = extractDataUri(wm.map_mira_b64, 'worldmap-mira');

  const lazyPayload = {
    regions: wm.regions || [],
    edges: wm.edges || [],
    progression: wm.progression || [],
    mira_audit_notes: wm.mira_audit_notes || [],
    map_ingame_url: ingame ? ingame.url : undefined,
    map_mira_url: mira ? mira.url : undefined,
    map_ingame_b64: ingame ? undefined : wm.map_ingame_b64,
    map_mira_b64: mira ? undefined : wm.map_mira_b64,
  };

  const wmJsonPath = path.join(publicDir, 'worldmap-data.json');
  const wmJsonStr = JSON.stringify(lazyPayload);
  fs.writeFileSync(wmJsonPath, wmJsonStr, 'utf8');

  // Keep only tiny stub (~1KB) inside cloud index.html so audit notes still show & worldmap loads on demand
  dbObj.worldmap = {
    _lazy: true,
    _dataUrl: '/worldmap-data.json',
    mira_audit_notes: wm.mira_audit_notes || [],
    regions: [],
    edges: [],
    progression: [],
  };

  const slimHtml = html.slice(0, dbStart + dbMarker.length)
    + JSON.stringify(dbObj)
    + (hasSemi ? ';' : '')
    + html.slice(dbLineEnd);

  fs.writeFileSync(dst, slimHtml.replace(/\n/g, nl), 'utf8');

  const origKB = Math.round(Buffer.byteLength(rawHtml, 'utf8') / 1024);
  const slimKB = Math.round(Buffer.byteLength(slimHtml, 'utf8') / 1024);
  const wmJsonKB = Math.round(Buffer.byteLength(wmJsonStr, 'utf8') / 1024);
  console.log(`已拆分大地图并同步到 public/：`);
  console.log(`  index.html: ${origKB} KB -> ${slimKB} KB（减少 ${origKB - slimKB} KB）`);
  console.log(`  worldmap-data.json: ${wmJsonKB} KB（按需拉取）`);
  if (ingame) console.log(`  ${ingame.url}: ${Math.round(ingame.bytes / 1024)} KB（点击大地图时加载）`);
  if (mira) console.log(`  ${mira.url}: ${Math.round(mira.bytes / 1024)} KB（切换 Miraheze 对照图时加载）`);
} else {
  fs.copyFileSync(src, dst);
  console.log('已同步最新 Wiki 页面到:', dst);
}
