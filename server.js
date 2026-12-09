/* 作品集本地服务：静态文件 + 素材管理 API（零依赖）
 * 启动：node server.js   默认 http://127.0.0.1:5173
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn, execFile } = require('child_process');

const ROOT = __dirname;
const PORT = Number(process.env.PORT || 5173);
const HOST = process.env.HOST || '127.0.0.1';

const DATA_DIR = path.join(ROOT, 'data');
const VIDEO_DIR = path.join(ROOT, 'videos');
const THUMB_DIR = path.join(ROOT, 'thumbs');
const RESUME_DIR = path.join(ROOT, 'resume');
const ASSET_DIR = path.join(ROOT, 'assets', 'img');

const WORKS_FILE = path.join(DATA_DIR, 'works.json');
const PROFILE_FILE = path.join(DATA_DIR, 'profile.json');

/* 分类定义：与 videos/ 目录结构一一对应 */
const CATEGORIES = [
  { group: 'ai', groupLabel: 'AI 生成', cat: 'manju', label: '漫剧', dir: 'videos/ai/manju' },
  { group: 'ai', groupLabel: 'AI 生成', cat: 'ad', label: '广告', dir: 'videos/ai/ad' },
  { group: 'ai', groupLabel: 'AI 生成', cat: 'promo', label: '宣传', dir: 'videos/ai/promo' },
  { group: 'live', groupLabel: '实拍', cat: 'ae', label: 'AE', dir: 'videos/live/ae' },
  { group: 'live', groupLabel: '实拍', cat: 'shoot', label: '实拍', dir: 'videos/live/shoot' },
];
const VIDEO_EXT = new Set(['.mp4', '.mov', '.webm', '.m4v', '.mkv', '.avi']);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.pdf': 'application/pdf',
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.m4v': 'video/x-m4v',
  '.mkv': 'video/x-matroska',
  '.avi': 'video/x-msvideo',
  '.woff2': 'font/woff2',
};

/* ---------- 工具 ---------- */
function ensureDirs() {
  [DATA_DIR, THUMB_DIR, RESUME_DIR, ASSET_DIR].forEach((d) => fs.mkdirSync(d, { recursive: true }));
  CATEGORIES.forEach((c) => fs.mkdirSync(path.join(ROOT, c.dir), { recursive: true }));
  if (!fs.existsSync(WORKS_FILE)) fs.writeFileSync(WORKS_FILE, '[]\n', 'utf8');
  if (!fs.existsSync(PROFILE_FILE)) fs.writeFileSync(PROFILE_FILE, '{}\n', 'utf8');
  writeBundle();
}

function readJSON(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    return fallback;
  }
}
function writeJSON(file, data) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

/* 把 profile + works 打成一份 data/bundle.js：
 * 页面直接用 <script> 引入，双击 index.html（file://）或部署到静态托管都能正常显示 */
function writeBundle() {
  const profile = readJSON(PROFILE_FILE, {});
  const works = readJSON(WORKS_FILE, []);
  const payload = { profile, works, categories: CATEGORIES.map(({ group, groupLabel, cat, label }) => ({ group, groupLabel, cat, label })) };
  const js = '/* 自动生成，请勿手改。修改 data/profile.json 后运行 npm run build */\nwindow.__PORTFOLIO__ = ' + JSON.stringify(payload, null, 2) + ';\n';
  fs.writeFileSync(path.join(DATA_DIR, 'bundle.js'), js, 'utf8');
}

/* 把 URL 路径限制在 ROOT 内，防止目录穿越 */
function safeResolve(urlPath) {
  const decoded = decodeURIComponent(urlPath.split('?')[0]);
  const rel = decoded.replace(/^\/+/, '');
  const abs = path.resolve(ROOT, rel);
  if (abs !== ROOT && !abs.startsWith(ROOT + path.sep)) return null;
  return abs;
}

function toRel(abs) {
  return path.relative(ROOT, abs).split(path.sep).join('/');
}

function sendJSON(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function sanitizeName(name) {
  let n = String(name || 'file').replace(/[\\/:*?"<>|]/g, '_').trim();
  n = n.replace(/^\.+/, '');
  if (!n) n = 'file';
  return n;
}

function uniquePath(dir, name) {
  let target = path.join(dir, name);
  if (!fs.existsSync(target)) return target;
  const ext = path.extname(name);
  const base = path.basename(name, ext);
  let i = 1;
  while (fs.existsSync(path.join(dir, `${base}-${i}${ext}`))) i++;
  return path.join(dir, `${base}-${i}${ext}`);
}

function readBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (maxBytes && size > maxBytes) {
        reject(new Error('请求体过大'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

/* ---------- 视频扫描 ---------- */
function listVideos(dirAbs) {
  if (!fs.existsSync(dirAbs)) return [];
  return fs
    .readdirSync(dirAbs, { withFileTypes: true })
    .filter((e) => e.isFile() && VIDEO_EXT.has(path.extname(e.name).toLowerCase()))
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b, 'zh-CN'));
}

function thumbPathFor(relVideo) {
  return relVideo.replace(/^videos\//, 'thumbs/').replace(/\.[^.]+$/, '.jpg');
}

function hasFfmpeg() {
  return FFMPEG_OK;
}

function probeDuration(abs) {
  return new Promise((resolve) => {
    execFile(
      'ffprobe',
      ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', abs],
      { timeout: 20000 },
      (err, stdout) => {
        if (err) return resolve(null);
        const v = parseFloat(String(stdout).trim());
        resolve(Number.isFinite(v) ? Math.round(v) : null);
      }
    );
  });
}

function makeThumb(absVideo, absThumb) {
  return new Promise((resolve) => {
    fs.mkdirSync(path.dirname(absThumb), { recursive: true });
    const args = [
      '-y', '-v', 'error',
      '-ss', '00:00:01.000',
      '-i', absVideo,
      '-frames:v', '1',
      '-vf', 'scale=960:-2',
      '-q:v', '4',
      absThumb,
    ];
    execFile('ffmpeg', args, { timeout: 60000 }, (err) => {
      if (err) {
        // 部分视频第 1 秒没有画面，改为取 0 秒
        execFile(
          'ffmpeg',
          ['-y', '-v', 'error', '-i', absVideo, '-frames:v', '1', '-vf', 'scale=960:-2', '-q:v', '4', absThumb],
          { timeout: 60000 },
          (err2) => resolve(!err2)
        );
        return;
      }
      resolve(true);
    });
  });
}

let scanPromise = null;

async function scanWorks() {
  const existing = readJSON(WORKS_FILE, []);
  const byFile = new Map(existing.map((w) => [w.file, w]));
  const result = [];
  const seen = new Set();

  for (const c of CATEGORIES) {
    const dirAbs = path.join(ROOT, c.dir);
    for (const name of listVideos(dirAbs)) {
      const rel = `${c.dir}/${name}`;
      seen.add(rel);
      const prev = byFile.get(rel);
      const thumbRel = thumbPathFor(rel);
      const absThumb = path.join(ROOT, thumbRel);

      let item = prev
        ? { ...prev }
        : {
            file: rel,
            title: path.basename(name, path.extname(name)).replace(/[_-]+/g, ' ').trim(),
            year: String(new Date().getFullYear()),
            role: '',
            client: '',
            tools: [],
            desc: '',
            featured: false,
            order: 999,
          };
      item.group = c.group;
      item.cat = c.cat;
      item.missing = false;

      if (!item.duration) {
        const d = await probeDuration(path.join(ROOT, rel));
        if (d) item.duration = d;
      }
      if (!fs.existsSync(absThumb)) {
        const ok = await makeThumb(path.join(ROOT, rel), absThumb);
        if (!ok) item.poster = '';
        else item.poster = thumbRel;
      } else if (!item.poster) {
        item.poster = thumbRel;
      }
      result.push(item);
    }
  }

  // 保留已删除文件的元数据，避免手写说明丢失
  for (const w of existing) {
    if (!seen.has(w.file)) result.push({ ...w, missing: true });
  }

  result.sort((a, b) => {
    const oa = a.order ?? 999;
    const ob = b.order ?? 999;
    if (oa !== ob) return oa - ob;
    return String(a.file).localeCompare(String(b.file), 'zh-CN');
  });

  writeJSON(WORKS_FILE, result);
  writeBundle();
  return result;
}

function triggerScan() {
  if (!scanPromise) {
    scanPromise = scanWorks().finally(() => {
      scanPromise = null;
    });
  }
  return scanPromise;
}

/* ---------- 静态文件（支持 Range，视频可拖进度） ---------- */
function serveStatic(req, res, absPath) {
  fs.stat(absPath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404 Not Found');
      return;
    }
    const type = MIME[path.extname(absPath).toLowerCase()] || 'application/octet-stream';
    const headers = {
      'Content-Type': type,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'no-cache',
    };
    const range = req.headers.range;
    if (range) {
      const m = /bytes=(\d*)-(\d*)/.exec(range);
      let start = m && m[1] ? parseInt(m[1], 10) : 0;
      let end = m && m[2] ? parseInt(m[2], 10) : stat.size - 1;
      if (Number.isNaN(start) || start < 0) start = 0;
      if (Number.isNaN(end) || end >= stat.size) end = stat.size - 1;
      if (start > end) {
        res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
        res.end();
        return;
      }
      headers['Content-Range'] = `bytes ${start}-${end}/${stat.size}`;
      headers['Content-Length'] = end - start + 1;
      res.writeHead(206, headers);
      if (req.method === 'HEAD') return res.end();
      fs.createReadStream(absPath, { start, end }).pipe(res);
      return;
    }
    headers['Content-Length'] = stat.size;
    res.writeHead(200, headers);
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(absPath).pipe(res);
  });
}

/* ---------- API ---------- */
async function handleApi(req, res, url) {
  const p = url.pathname;

  // 能力探测：前端据此决定是否显示"上传/管理"
  if (p === '/api/ping' && req.method === 'GET') {
    return sendJSON(res, 200, { ok: true, admin: true, ffmpeg: hasFfmpeg() });
  }

  if (p === '/api/scan' && req.method === 'GET') {
    const works = await triggerScan();
    return sendJSON(res, 200, { ok: true, works });
  }

  if (p === '/api/upload' && req.method === 'POST') {
    const group = url.searchParams.get('group');
    const cat = url.searchParams.get('cat');
    const name = sanitizeName(url.searchParams.get('name'));
    const def = CATEGORIES.find((c) => c.group === group && c.cat === cat);
    if (!def) return sendJSON(res, 400, { ok: false, error: '分类不合法' });
    const ext = path.extname(name).toLowerCase();
    if (!VIDEO_EXT.has(ext)) return sendJSON(res, 400, { ok: false, error: '仅支持视频文件' });

    const dirAbs = path.join(ROOT, def.dir);
    fs.mkdirSync(dirAbs, { recursive: true });
    const target = uniquePath(dirAbs, name);
    const out = fs.createWriteStream(target);
    req.pipe(out);
    await new Promise((resolve, reject) => {
      out.on('finish', resolve);
      out.on('error', reject);
      req.on('error', reject);
    });
    const works = await triggerScan();
    const rel = toRel(target);
    return sendJSON(res, 200, { ok: true, file: rel, work: works.find((w) => w.file === rel) || null });
  }

  if (p === '/api/work' && req.method === 'POST') {
    const body = await readBody(req, 2 * 1024 * 1024);
    let payload;
    try {
      payload = JSON.parse(body.toString('utf8'));
    } catch (e) {
      return sendJSON(res, 400, { ok: false, error: 'JSON 解析失败' });
    }
    if (!payload.file) return sendJSON(res, 400, { ok: false, error: '缺少 file' });
    const works = readJSON(WORKS_FILE, []);
    const idx = works.findIndex((w) => w.file === payload.file);
    const merged = idx >= 0 ? { ...works[idx], ...payload } : payload;
    if (idx >= 0) works[idx] = merged;
    else works.push(merged);
    writeJSON(WORKS_FILE, works);
    writeBundle();
    return sendJSON(res, 200, { ok: true, work: merged });
  }

  if (p === '/api/work' && req.method === 'DELETE') {
    const file = url.searchParams.get('file') || '';
    const abs = safeResolve(file);
    if (!abs || !toRel(abs).startsWith('videos/')) return sendJSON(res, 400, { ok: false, error: '路径不合法' });
    const works = readJSON(WORKS_FILE, []);
    const target = works.find((w) => w.file === file);
    if (!target) return sendJSON(res, 404, { ok: false, error: '作品不存在' });
    if (target.missing) {
      // 文件已不在磁盘，只删元数据
      writeJSON(WORKS_FILE, works.filter((w) => w.file !== file));
      writeBundle();
      return sendJSON(res, 200, { ok: true });
    }
    const thumb = path.join(ROOT, thumbPathFor(file));
    fs.rmSync(abs, { force: true });
    fs.rmSync(thumb, { force: true });
    writeJSON(WORKS_FILE, works.filter((w) => w.file !== file));
    writeBundle();
    return sendJSON(res, 200, { ok: true });
  }

  if (p === '/api/profile' && req.method === 'POST') {
    const body = await readBody(req, 2 * 1024 * 1024);
    let payload;
    try {
      payload = JSON.parse(body.toString('utf8'));
    } catch (e) {
      return sendJSON(res, 400, { ok: false, error: 'JSON 解析失败' });
    }
    writeJSON(PROFILE_FILE, payload);
    writeBundle();
    return sendJSON(res, 200, { ok: true });
  }

  if (p === '/api/resume' && req.method === 'POST') {
    const name = sanitizeName(url.searchParams.get('name') || 'resume.pdf');
    if (path.extname(name).toLowerCase() !== '.pdf') {
      return sendJSON(res, 400, { ok: false, error: '简历请上传 PDF' });
    }
    fs.mkdirSync(RESUME_DIR, { recursive: true });
    const target = uniquePath(RESUME_DIR, name);
    const out = fs.createWriteStream(target);
    req.pipe(out);
    await new Promise((resolve, reject) => {
      out.on('finish', resolve);
      out.on('error', reject);
      req.on('error', reject);
    });
    const rel = toRel(target);
    const profile = readJSON(PROFILE_FILE, {});
    profile.resume = rel;
    writeJSON(PROFILE_FILE, profile);
    writeBundle();
    return sendJSON(res, 200, { ok: true, file: rel });
  }

  if (p === '/api/avatar' && req.method === 'POST') {
    const name = sanitizeName(url.searchParams.get('name') || 'avatar.jpg');
    const ext = path.extname(name).toLowerCase();
    if (!['.jpg', '.jpeg', '.png', '.webp'].includes(ext)) {
      return sendJSON(res, 400, { ok: false, error: '头像请上传 JPG/PNG/WebP' });
    }
    fs.mkdirSync(ASSET_DIR, { recursive: true });
    const target = uniquePath(ASSET_DIR, 'avatar' + ext);
    const out = fs.createWriteStream(target);
    req.pipe(out);
    await new Promise((resolve, reject) => {
      out.on('finish', resolve);
      out.on('error', reject);
      req.on('error', reject);
    });
    const rel = toRel(target);
    const profile = readJSON(PROFILE_FILE, {});
    profile.avatar = rel;
    writeJSON(PROFILE_FILE, profile);
    writeBundle();
    return sendJSON(res, 200, { ok: true, file: rel });
  }

  return sendJSON(res, 404, { ok: false, error: '未知接口' });
}

/* ---------- 主服务 ---------- */
let FFMPEG_OK = false;
function detectFfmpeg() {
  return new Promise((resolve) => {
    execFile('ffmpeg', ['-version'], { timeout: 8000 }, (err) => resolve(!err));
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    let pathname = url.pathname;

    if (pathname.startsWith('/api/')) {
      await handleApi(req, res, url);
      return;
    }

    if (pathname === '/') pathname = '/index.html';
    const allowed = /^\/(assets|videos|thumbs|resume|data)\//.test(pathname) || pathname === '/index.html';
    if (!allowed) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404 Not Found');
      return;
    }

    const abs = safeResolve(pathname);
    if (!abs) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }
    serveStatic(req, res, abs);
  } catch (e) {
    console.error('[error]', e);
    if (!res.headersSent) sendJSON(res, 500, { ok: false, error: String(e.message || e) });
    else res.end();
  }
});

(async () => {
  ensureDirs();
  FFMPEG_OK = await detectFfmpeg();

  // node server.js --build ：只扫描并重新生成 data/bundle.js（部署前用）
  if (process.argv.includes('--build')) {
    const works = await triggerScan();
    writeBundle();
    console.log(`已重新生成 data/bundle.js，共 ${works.filter((w) => !w.missing).length} 个作品。`);
    process.exit(0);
  }

  console.log(`ffmpeg: ${FFMPEG_OK ? '已就绪（自动抽封面/时长）' : '未安装（上传后需手动补封面）'}`);
  await triggerScan();
  server.listen(PORT, HOST, () => {
    console.log(`\n作品集已启动： http://127.0.0.1:${PORT}\n`);
    console.log('  · 浏览器打开上面的地址即可预览');
    console.log('  · 直接把视频拖进 videos/ 对应文件夹也会自动出现在页面');
    console.log('  · 页面右上角「管理素材」可拖拽上传、补全说明、换简历\n');
  });
})();
