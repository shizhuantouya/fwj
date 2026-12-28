'use strict';

// Turso 同步模块：
// - bootstrap()：启动时若 Turso 有数据则下载到本地 data；若 Turso 为空则把本地 data 上传上去。
// - startWatcher()：运行中监视 data 目录，文件有增删改就自动同步回 Turso。
// - flush(snapshot)：启动完成后，把启动阶段（迁移等）产生的差异补齐。
// 所有数据库连接信息都从环境变量读取，绝不写死在代码里。

const fs = require('fs');
const path = require('path');
const { createClient } = require('@libsql/client');

const DATA_DIR = path.join(__dirname, 'data');
const SYNC_DEBOUNCE_MS = 800;

function getClient() {
  const url = process.env.TURSO_DATABASE_URL;
  const token = process.env.TURSO_AUTH_TOKEN;
  if (!url) return null;
  return createClient({ url, authToken: token || undefined });
}

function ensureDataDir() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

// 把绝对路径转成相对 data 目录的、用 / 分隔的键
function relPath(absPath) {
  return path.relative(DATA_DIR, absPath).split(path.sep).join('/');
}

// 把 Turso 里存的相对键还原成绝对路径，并做目录穿越防护
function absFromRel(rel) {
  const abs = path.resolve(DATA_DIR, rel);
  const base = DATA_DIR + path.sep;
  if (abs !== DATA_DIR && !abs.startsWith(base)) {
    throw new Error('非法路径: ' + rel);
  }
  return abs;
}

function isTemp(absPath) {
  return path.basename(absPath).endsWith('.tmp');
}

function readBase64(absPath) {
  return fs.readFileSync(absPath).toString('base64');
}

// 递归收集 data 目录下所有普通文件（跳过 .tmp 临时文件）
function walkFiles(dir, out) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (e) {
    return;
  }
  for (const ent of entries) {
    const abs = path.join(dir, ent.name);
    if (ent.isDirectory()) walkFiles(abs, out);
    else if (ent.isFile() && !isTemp(abs)) out.push(abs);
  }
}

function snapshotLocal() {
  const map = new Map();
  const files = [];
  walkFiles(DATA_DIR, files);
  for (const abs of files) map.set(relPath(abs), readBase64(abs));
  return map;
}

async function ensureSchema(db) {
  await db.execute(
    `CREATE TABLE IF NOT EXISTS files (
       path TEXT PRIMARY KEY,
       content TEXT NOT NULL,
       updated_at INTEGER NOT NULL
     )`
  );
}

async function countRemote(db) {
  const rs = await db.execute(`SELECT COUNT(*) AS c FROM files`);
  const row = rs.rows[0] || {};
  return Number(row.c || 0);
}

async function upsertFile(db, abs) {
  const rel = relPath(abs);
  const content = readBase64(abs);
  await db.execute({
    sql: `INSERT INTO files (path, content, updated_at) VALUES (?, ?, ?)
          ON CONFLICT(path) DO UPDATE SET content = excluded.content, updated_at = excluded.updated_at`,
    args: [rel, content, Date.now()],
  });
  return rel;
}

async function removeFile(db, rel) {
  await db.execute({ sql: `DELETE FROM files WHERE path = ?`, args: [rel] });
}

async function downloadAll(db) {
  ensureDataDir();
  const rs = await db.execute(`SELECT path, content FROM files`);
  let n = 0;
  for (const row of rs.rows) {
    const rel = String(row.path);
    const abs = absFromRel(rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, Buffer.from(String(row.content), 'base64'));
    n++;
  }
  console.log(`[sync] 已从 Turso 下载 ${n} 个文件到本地 data 目录`);
}

async function uploadAll(db) {
  ensureDataDir();
  const files = [];
  walkFiles(DATA_DIR, files);
  for (const abs of files) await upsertFile(db, abs);
  console.log(`[sync] Turso 为空，已把本地 ${files.length} 个文件上传到 Turso`);
}

async function bootstrap() {
  const db = getClient();
  if (!db) {
    console.log('[sync] 未设置 TURSO_DATABASE_URL，跳过 Turso 同步（仅本地模式）');
    return snapshotLocal();
  }
  await ensureSchema(db);
  const n = await countRemote(db);
  if (n > 0) {
    await downloadAll(db);
  } else {
    await uploadAll(db);
  }
  return snapshotLocal();
}

// 启动完成后补齐差异：迁移、首次写入等场景保证数据不丢
async function flush(snapshot) {
  const db = getClient();
  if (!db) return;
  const files = [];
  walkFiles(DATA_DIR, files);
  const seen = new Set();
  for (const abs of files) {
    const rel = relPath(abs);
    seen.add(rel);
    const content = readBase64(abs);
    if (!snapshot.has(rel) || snapshot.get(rel) !== content) {
      await db.execute({
        sql: `INSERT INTO files (path, content, updated_at) VALUES (?, ?, ?)
              ON CONFLICT(path) DO UPDATE SET content = excluded.content, updated_at = excluded.updated_at`,
        args: [rel, content, Date.now()],
      });
      console.log('[sync] 启动后同步差异：' + rel);
    }
  }
  for (const rel of snapshot.keys()) {
    if (!seen.has(rel)) {
      await removeFile(db, rel);
      console.log('[sync] 启动后同步删除：' + rel);
    }
  }
}

function startWatcher() {
  const db = getClient();
  if (!db) return null;
  ensureDataDir();
  const timers = new Map();
  const watched = new Set();

  function schedule(abs) {
    const rel = relPath(abs);
    const t = timers.get(rel);
    if (t) clearTimeout(t);
    timers.set(rel, setTimeout(() => {
      timers.delete(rel);
      fs.stat(abs, (err, st) => {
        if (err || !st.isFile()) {
          removeFile(db, rel).catch(e => console.error('[sync] 删除同步失败', rel, e));
        } else {
          upsertFile(db, abs)
            .then(() => console.log('[sync] 已同步', rel))
            .catch(e => console.error('[sync] 上传同步失败', rel, e));
        }
      });
    }, SYNC_DEBOUNCE_MS));
  }

  function watchDir(dir) {
    if (watched.has(dir)) return;
    watched.add(dir);
    try {
      fs.watch(dir, (event, filename) => {
        if (!filename) { rescanDir(dir); return; }
        const name = filename.toString();
        if (name.endsWith('.tmp')) return;
        const abs = path.join(dir, name);
        fs.stat(abs, (err, st) => {
          if (!err && st.isDirectory()) { watchDir(abs); return; }
          schedule(abs);
        });
      });
    } catch (e) {
      watched.delete(dir);
    }
  }

  function rescanDir(dir) {
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (e) {
      return;
    }
    for (const ent of entries) {
      if (ent.name.endsWith('.tmp')) continue;
      const abs = path.join(dir, ent.name);
      if (ent.isDirectory()) watchDir(abs);
      else if (ent.isFile()) schedule(abs);
    }
  }

  watchDir(DATA_DIR);
  rescanDir(DATA_DIR); // 覆盖 uploads、images 等已存在的子目录
  console.log('[sync] 已开始监视 data 目录变化');
  return { timers, watched };
}

module.exports = { bootstrap, flush, startWatcher, getClient };
