import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const src = 'D:\\dolwand\\BlackSouls2_Wiki.html';
const dst = path.join(__dirname, 'public', 'index.html');
fs.mkdirSync(path.dirname(dst), { recursive: true });
fs.copyFileSync(src, dst);
console.log('已同步最新 Wiki 页面到:', dst);
