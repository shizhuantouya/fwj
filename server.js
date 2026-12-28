const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const readline = require('readline');

const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, 'data');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR);

const F_USERS = path.join(DATA_DIR, 'users.json');
const F_POSTS = path.join(DATA_DIR, 'posts.json');
const F_NOTICES = path.join(DATA_DIR, 'notices.json');
const F_GROUPS = path.join(DATA_DIR, 'groups.json');
const F_MESSAGES = path.join(DATA_DIR, 'messages.json');
const F_MAP_LEGACY = path.join(ROOT, 'map.txt');            
const F_MAP_JSON = path.join(DATA_DIR, 'map-entries.json'); 
const F_GEO = path.join(ROOT, 'provinces.json');
const F_SETTINGS = path.join(DATA_DIR, 'settings.json');

const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const MAX_BODY = 2 * 1024 * 1024;

const PROVINCE_SHORT = {
  '北京市': '北京', '天津市': '天津', '上海市': '上海', '重庆市': '重庆',
  '河北省': '河北', '山西省': '山西', '辽宁省': '辽宁', '吉林省': '吉林',
  '黑龙江省': '黑龙江', '江苏省': '江苏', '浙江省': '浙江', '安徽省': '安徽',
  '福建省': '福建', '江西省': '江西', '山东省': '山东', '河南省': '河南',
  '湖北省': '湖北', '湖南省': '湖南', '广东省': '广东', '海南省': '海南',
  '四川省': '四川', '贵州省': '贵州', '云南省': '云南', '陕西省': '陕西',
  '甘肃省': '甘肃', '青海省': '青海', '台湾省': '台湾',
  '内蒙古自治区': '内蒙古', '广西壮族自治区': '广西', '西藏自治区': '西藏',
  '宁夏回族自治区': '宁夏', '新疆维吾尔自治区': '新疆',
  '香港特别行政区': '香港', '澳门特别行政区': '澳门'
};

function parseMapText(text) {
  let t = String(text || '').trim();
  let cancelled = false;
  if (t.indexOf('已注销') !== -1) {
    cancelled = true;
    t = t.replace(/\s*已注销\s*/, ' ').trim();
  }
  let name = t, info = '';
  const sp = t.indexOf(' ');
  if (sp !== -1) {
    name = t.slice(0, sp);
    info = t.slice(sp + 1).trim();
  }
  return { name: name, info: info, cancelled: cancelled };
}

function migrateMapIfNeeded() {
  if (fs.existsSync(F_MAP_JSON)) return;
  let lines = [];
  try {
    const txt = fs.readFileSync(F_MAP_LEGACY, 'utf8');
    lines = txt.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  } catch (e) { lines = []; }
  const entries = lines.map(function (line) {
    const p = parseMapText(line);
    return { id: newId(), name: p.name, info: p.info, cancelled: p.cancelled, createdAt: Date.now() };
  });
  fs.writeFileSync(F_MAP_JSON, JSON.stringify(entries, null, 2));
}

function loadMapEntries() { migrateMapIfNeeded(); return rJSON(F_MAP_JSON, []); }
function saveMapEntries(entries) { wJSON(F_MAP_JSON, entries); }

function countProvinces() {
  const entries = loadMapEntries();
  function count(list) {
    const result = {};
    Object.keys(PROVINCE_SHORT).forEach(function (full) { result[full] = 0; });
    list.forEach(function (e) {
      const hay = e.name + ' ' + e.info;
      Object.keys(PROVINCE_SHORT).forEach(function (full) {
        const short = PROVINCE_SHORT[full];
        if (hay.indexOf(short) !== -1) {
          const m = hay.match(new RegExp(short, 'g'));
          if (m) result[full] += m.length;
        }
      });
    });
    return result;
  }
  return { all: count(entries), active: count(entries.filter(e => !e.cancelled)) };
}

function appendToMap(name, info, cancelled) {
  const n = String(name || '').trim();
  if (!n) return false;
  try {
    const entries = loadMapEntries();
    entries.push({ id: newId(), name: n, info: String(info || '').trim(), cancelled: !!cancelled, createdAt: Date.now() });
    saveMapEntries(entries);
    return true;
  } catch (e) { return false; }
}

const SUPER_USER = 'shizhuantouya';
const SYSTEM_USER = '系统';
const GUEST_USER = '游客';
const GUEST_TOKEN = 'guest-token';

const DEFAULT_TAGS = ['求助', '信息', '疑问', '声明'];
const SYSTEM_TAGS = ['系统', '打卡器'];
function getTags() { const s = rJSON(F_SETTINGS, {}); if (Array.isArray(s.postTags) && s.postTags.length) return s.postTags; return DEFAULT_TAGS.slice(); }
function setTags(tags) { const s = rJSON(F_SETTINGS, {}); s.postTags = tags; wJSON(F_SETTINGS, s); }

function rJSON(f, d) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return d; } }
function wJSON(f, d) {
  const tmp = f + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(d, null, 2));
  fs.renameSync(tmp, f);
}
function newId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
function newSalt() { return crypto.randomBytes(16).toString('hex'); }
function hashPassword(pwd) { const salt = newSalt(); const h = crypto.scryptSync(pwd, salt, 64).toString('hex'); return 'scrypt$' + salt + '$' + h; }
function verifyPassword(pwd, stored) {
  if (!stored) return false;
  if (stored.indexOf('scrypt$') !== 0) return stored === pwd;
  const parts = stored.split('$');
  const h = crypto.scryptSync(pwd, parts[1], 64).toString('hex');
  return h === parts[2];
}
function migratePasswords() {
  const users = rJSON(F_USERS, []);
  let changed = 0;
  users.forEach(function (u) {
    if (u.password && u.password.indexOf('scrypt$') !== 0) { u.password = hashPassword(u.password); changed++; }
  });
  if (changed) wJSON(F_USERS, users);
}
function migrateVerifyReqs() {
  const users = rJSON(F_USERS, []);
  let changed = false;
  users.forEach(function (u) {
    if (!u.verifyReqs && u.verifyReq) {
      const type = u.verifyReq.verifyType || '亲历者';
      u.verifyReqs = {};
      u.verifyReqs[type] = u.verifyReq;
      changed = true;
    }
  });
  if (changed) wJSON(F_USERS, users);
}
function migrateUserIds() {
  const users = rJSON(F_USERS, []);
  let changed = false;
  let maxId = 0;
  users.forEach(function (u) { var n = parseInt(u.id, 10) || 0; if (n > maxId) maxId = n; });
  users.forEach(function (u) { if (!u.id) { maxId++; u.id = maxId; changed = true; } });
  if (changed) wJSON(F_USERS, users);
}

const sessions = new Map(); 
const TOKEN_TTL = 7 * 24 * 3600 * 1000;
function setSession(token, username) { sessions.set(token, { username: username, expire: Date.now() + TOKEN_TTL }); }

const loginFails = new Map();
const LOGIN_LIMIT = 5;
const LOGIN_WINDOW = 5 * 60 * 1000;
const rateLimits = new Map();
const RATE_LIMIT = 120;
const RATE_WINDOW = 60 * 1000;

function getClientIP(req) {
  const cf = req.headers['cf-connecting-ip'];
  if (cf) return String(cf).trim();
  const xr = req.headers['x-real-ip'];
  if (xr) return String(xr).trim();
  const xff = req.headers['x-forwarded-for'];
  if (xff) return String(xff).split(',')[0].trim();
  return req.socket.remoteAddress || 'unknown';
}

function checkRate(ip) {
  const now = Date.now();
  let rec = rateLimits.get(ip);
  if (!rec || now - rec.start > RATE_WINDOW) { rec = { count: 1, start: now }; rateLimits.set(ip, rec); return true; }
  rec.count++;
  return rec.count <= RATE_LIMIT;
}

setInterval(function () {
  const now = Date.now();
  rateLimits.forEach(function (rec, ip) { if (now - rec.start > RATE_WINDOW * 2) rateLimits.delete(ip); });
  sessions.forEach(function (s, token) { if (now > s.expire) sessions.delete(token); });
}, 5 * 60 * 1000);

function getAuthUser(req) {
  const h = req.headers['authorization'] || '';
  if (!h.startsWith('Bearer ')) return null;
  const token = h.slice(7);
  if (token === GUEST_TOKEN) return { username: GUEST_USER, role: 'guest' };
  const s = sessions.get(token);
  if (!s) return null;
  if (Date.now() > s.expire) { sessions.delete(token); return null; }
  const u = rJSON(F_USERS, []).find(x => x.username === s.username);
  if (!u) return null;
  return { username: u.username, role: u.role };
}

function getVerifyReqs(u) { return (u && u.verifyReqs && typeof u.verifyReqs === 'object') ? u.verifyReqs : {}; }
function isTrustedUser(u) {
  if (!u) return false;
  if (u.role === 'admin' || u.role === 'super') return true;
  if (u.trusted) return true;
  if (Array.isArray(u.verified) && (u.verified.indexOf('亲历者') !== -1 || u.verified.indexOf('线下志愿者') !== -1)) return true;
  return false;
}
function isVolunteer(u) {
  if (!u) return false;
  if (u.role === 'admin' || u.role === 'super') return true;
  return Array.isArray(u.verified) && u.verified.indexOf('线下志愿者') !== -1;
}
function isSuperName(username) {
  const u = rJSON(F_USERS, []).find(x => x.username === username);
  return !!(u && u.role === 'super');
}
function getPostVisibility(post) {
  const v = post && post.visibility;
  if (v === 'trusted' || v === 'volunteer') return v;
  return 'all';
}
function canReadPost(me, post) {
  if (!post) return false;
  if (me.role === 'admin' || me.role === 'super') return true;
  if (post.author === me.username) return true;
  const v = getPostVisibility(post);
  if (v === 'all') return true;
  const u = rJSON(F_USERS, []).find(x => x.username === me.username);
  if (v === 'trusted') return isTrustedUser(u);
  if (v === 'volunteer') return isVolunteer(u);
  return true;
}
function emptyTrustedInfo() { return { wechat: '', qq: '', phone: '', age: '', note: '' }; }
function getTrustedInfo(u) {
  const t = (u && u.trustedInfo && typeof u.trustedInfo === 'object') ? u.trustedInfo : {};
  const d = emptyTrustedInfo();
  d.wechat = typeof t.wechat === 'string' ? t.wechat : '';
  d.qq = typeof t.qq === 'string' ? t.qq : '';
  d.phone = typeof t.phone === 'string' ? t.phone : '';
  d.age = typeof t.age === 'string' ? t.age : '';
  d.note = typeof t.note === 'string' ? t.note : '';
  return d;
}
function pubUser(u) {
  return {
    username: u.username, role: u.role, id: u.id || '', deleted: !!u.deleted, createdAt: u.createdAt, lastActive: u.lastActive, bio: u.bio || '', avatar: u.avatar || '', region: u.region || '',
    age: u.age || '', verified: u.verified || [], verifyStatus: (function () { var r = getVerifyReqs(u); for (var k in r) { if (r[k] && r[k].status === 'pending') return 'pending'; } return ''; })(),
    title: u.title || '',
    trusted: isTrustedUser(u)
  };
}
function pubPost(p) {
  if (!p || !p.checkin) return p;
  const c = Object.assign({}, p.checkin);
  delete c.cancelHash; delete c.cancelSalt;
  return Object.assign({}, p, { checkin: c });
}

function getVreqInstitutions(vreq) {
  if (!vreq) return [];
  if (Array.isArray(vreq.institutions)) return vreq.institutions.filter(x => x && x.name).map(x => ({ name: String(x.name).trim(), public: !!x.public }));
  if (vreq.institution) return [{ name: String(vreq.institution).trim(), public: true }];
  return [];
}
function getPostInstitutions(post) {
  if (!post) return [];
  if (Array.isArray(post.institutions)) return post.institutions.filter(x => typeof x === 'string' && x.trim()).map(x => x.trim());
  if (post.institution) return [String(post.institution).trim()];
  return [];
}
function parseVreqInstitutions(raw, fallbackStr) {
  const arr = [];
  if (Array.isArray(raw)) {
    raw.forEach(function (it) {
      if (!it) return;
      const name = typeof it === 'string' ? it : (it.name ? String(it.name) : '');
      const pub = (typeof it === 'object' && it !== null && it.public !== undefined) ? !!it.public : true;
      const nm = name.trim().slice(0, 100);
      if (nm) arr.push({ name: nm, public: !!pub });
    });
  } else if (fallbackStr) {
    arr.push({ name: String(fallbackStr).trim().slice(0, 100), public: true });
  }
  const seen = {}; const out = [];
  arr.forEach(function (x) { if (seen[x.name]) return; seen[x.name] = 1; out.push(x); });
  return out.slice(0, 20);
}
function parsePostInstitutions(raw, fallbackStr) {
  const names = [];
  if (Array.isArray(raw)) {
    raw.forEach(function (it) { const n = typeof it === 'string' ? it : (it && it.name ? String(it.name) : ''); const nm = n.trim().slice(0, 100); if (nm) names.push(nm); });
  } else if (fallbackStr) {
    names.push(String(fallbackStr).trim().slice(0, 100));
  }
  const seen = {}; const out = [];
  names.forEach(function (n) { if (seen[n]) return; seen[n] = 1; out.push(n); });
  return out.slice(0, 20);
}

function renameUserEverywhere(oldName, newName) {
  // 帖子与评论作者
  const posts = rJSON(F_POSTS, []);
  let pChanged = false;
  posts.forEach(function (p) {
    if (p.author === oldName) { p.author = newName; pChanged = true; }
    if (Array.isArray(p.comments)) p.comments.forEach(function (c) { if (c.author === oldName) { c.author = newName; pChanged = true; } });
  });
  if (pChanged) wJSON(F_POSTS, posts);

  // 通知收发人与关联字段
  const notices = rJSON(F_NOTICES, []);
  let nChanged = false;
  notices.forEach(function (n) {
    if (n.toUser === oldName) { n.toUser = newName; nChanged = true; }
    if (n.fromUser === oldName) { n.fromUser = newName; nChanged = true; }
    ['applicant', 'submitter', 'postAuthor', 'reviewer'].forEach(function (k) { if (n[k] === oldName) { n[k] = newName; nChanged = true; } });
  });
  if (nChanged) wJSON(F_NOTICES, notices);

  // 私信收发人
  const msgs = rJSON(F_MESSAGES, []);
  let mChanged = false;
  msgs.forEach(function (m) { if (m.from === oldName) { m.from = newName; mChanged = true; } if (m.to === oldName) { m.to = newName; mChanged = true; } });
  if (mChanged) wJSON(F_MESSAGES, msgs);

  // 组织：创建者、成员、群聊消息
  const groups = rJSON(F_GROUPS, []);
  let gChanged = false;
  groups.forEach(function (g) {
    if (g.creator === oldName) { g.creator = newName; gChanged = true; }
    if (Array.isArray(g.members)) for (let i = 0; i < g.members.length; i++) if (g.members[i] === oldName) { g.members[i] = newName; gChanged = true; }
    if (Array.isArray(g.messages)) g.messages.forEach(function (m) { if (m.from === oldName) { m.from = newName; gChanged = true; } });
  });
  if (gChanged) wJSON(F_GROUPS, groups);
}

function getBan(username) {
  const users = rJSON(F_USERS, []);
  const u = users.find(x => x.username === username);
  if (!u || !u.ban) return null;
  if (u.ban.until && Date.now() > u.ban.until) { u.ban = null; wJSON(F_USERS, users); return null; }
  return u.ban;
}
function setBan(username, until) {
  const users = rJSON(F_USERS, []);
  const u = users.find(x => x.username === username);
  if (!u) return;
  u.ban = { until: until || 0, time: Date.now() };
  wJSON(F_USERS, users);
}
function removeBan(username) {
  const users = rJSON(F_USERS, []);
  const u = users.find(x => x.username === username);
  if (!u) return;
  u.ban = null;
  wJSON(F_USERS, users);
}

function addNotice(toUser, fromUser, type, postId, postTitle, text, extra) {
  if (!toUser || toUser === fromUser || toUser === GUEST_USER || toUser === SYSTEM_USER) return;
  const notices = rJSON(F_NOTICES, []);
  const n = { id: newId(), toUser, fromUser, type, postId: postId || '', postTitle: postTitle || '', text: text || '', time: Date.now(), read: false };
  if (extra) Object.assign(n, extra);
  notices.unshift(n);
  const perUser = {}; const kept = [];
  for (let i = 0; i < notices.length; i++) {
    const tu = notices[i].toUser; perUser[tu] = perUser[tu] || 0;
    if (perUser[tu] < 100) { kept.push(notices[i]); perUser[tu]++; }
  }
  wJSON(F_NOTICES, kept);
}

function checkCheckins() {
  const posts = rJSON(F_POSTS, []);
  const now = Date.now();
  let changed = false;
  const toAdd = []; const noticesToAdd = [];
  for (const p of posts) {
    if (p.tag === '打卡器' && p.checkin && p.checkin.status === 'active' && p.checkin.nextDueAt && now >= p.checkin.nextDueAt) {
      p.checkin.status = 'interrupted'; p.checkin.interruptedAt = now; changed = true;
      const sysPost = { id: newId(), author: p.author, title: '[打卡中断] ' + p.title, body: p.checkin.alertText || '打卡已中断', tag: '系统', time: now, comments: [], refPostId: p.id };
      toAdd.push(sysPost); noticesToAdd.push({ user: p.author, sysId: sysPost.id, sysTitle: sysPost.title, origTitle: p.title });
    }
  }
  if (changed) {
    for (let i = 0; i < toAdd.length; i++) posts.unshift(toAdd[i]);
    wJSON(F_POSTS, posts);
    noticesToAdd.forEach(function (n) { addNotice(n.user, SYSTEM_USER, 'ban', n.sysId, n.sysTitle, '你的打卡器《' + n.origTitle + '》已中断，系统已发布警报。', {}); });
  }
}
setInterval(checkCheckins, 60 * 1000);

function sendJSON(res, code, data) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}
function sendErr(res, code, msg) { sendJSON(res, code, { error: msg }); }
function readBody(req) {
  return new Promise(resolve => {
    let chunks = []; let size = 0; let tooLarge = false;
    req.on('data', c => {
      if (tooLarge) return; size += c.length;
      if (size > MAX_BODY) { tooLarge = true; chunks = []; return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (tooLarge) { resolve({}); return; }
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch (e) { resolve({}); }
    });
    req.on('error', () => { if (!tooLarge) resolve({}); });
  });
}

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  const p = u.pathname;
  const m = req.method;

  const clientIP = getClientIP(req);
  if (!checkRate(clientIP)) {
    res.writeHead(429, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: '请求过于频繁，请稍后再试' }));
    return;
  }

  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
  if (m === 'OPTIONS') { res.writeHead(204); res.end(); return; }

  if (p.startsWith('/api/')) {
    const cl = parseInt(req.headers['content-length'] || '0', 10);
    if (cl > MAX_BODY) return sendErr(res, 413, '请求体过大');
    return handleAPI(req, res, m, p, u);
  }

  if (p.startsWith('/uploads/')) {
    const filePath = path.join(UPLOAD_DIR, p.slice('/uploads/'.length));
    if (!filePath.startsWith(UPLOAD_DIR + path.sep)) { res.writeHead(404); res.end(); return; }
    try {
      const content = fs.readFileSync(filePath);
      const ext = path.extname(filePath).slice(1).toLowerCase();
      const ct = ext === 'jpg' ? 'image/jpeg' : ('image/' + ext);
      res.writeHead(200, { 'Content-Type': ct, 'Cache-Control': 'public, max-age=31536000' });
      res.end(content);
    } catch (e) { res.writeHead(404); res.end(); }
    return;
  }

  if (p.endsWith('.css') || p.endsWith('.js')) {
    try {
      const filePath = path.join(ROOT, p);
      if (!filePath.startsWith(ROOT + path.sep)) { res.writeHead(404); res.end(); return; }
      const ext = path.extname(filePath);
      const contentType = ext === '.css' ? 'text/css; charset=utf-8' : 'text/javascript; charset=utf-8';
      const content = fs.readFileSync(filePath);
      res.writeHead(200, { 'Content-Type': contentType, 'Cache-Control': 'no-store' });
      res.end(content);
    } catch (e) { res.writeHead(404); res.end(); }
    return;
  }

  if (p === '/manifest.json') {
    try { const mf = fs.readFileSync(path.join(ROOT, 'manifest.json')); res.writeHead(200, { 'Content-Type': 'application/manifest+json; charset=utf-8' }); res.end(mf); } catch (e) { res.writeHead(404); res.end(); }
    return;
  }
  if (p === '/provinces.json') {
    try { const geo = fs.readFileSync(F_GEO); res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(geo); } catch (e) { res.writeHead(404); res.end(); }
    return;
  }
  if (p === '/favicon.svg') {
    try { const svg = fs.readFileSync(path.join(ROOT, 'favicon.svg')); res.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8' }); res.end(svg); } catch (e) { res.writeHead(404); res.end(); }
    return;
  }
  if (/\.[a-zA-Z0-9]+$/.test(p)) { res.writeHead(404); res.end('Not Found'); return; }
  try { const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'); res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(html); } catch (e) { res.writeHead(404); res.end('index.html missing'); }
});

async function handleAPI(req, res, m, p, u) {
  if (m === 'POST' && p === '/api/register') {
    const b = await readBody(req);
    const username = String(b.username || '').trim();
    const password = String(b.password || '');
    if (!/^[\w\u4e00-\u9fa5]{2,20}$/.test(username)) return sendErr(res, 400, '用户名不合法');
    if ([GUEST_USER, SUPER_USER, SYSTEM_USER].indexOf(username) !== -1) return sendErr(res, 400, '用户名不可用');
    if (password.length < 4) return sendErr(res, 400, '密码至少 4 位');
    const users = rJSON(F_USERS, []);
    if (users.find(x => x.username === username)) return sendErr(res, 400, '用户名已存在');
    const nextId = users.reduce(function (mx, x) { var n = parseInt(x.id, 10) || 0; return (n > mx) ? n : mx; }, 0) + 1;
    users.push({ username, password: hashPassword(password), role: 'user', id: nextId, createdAt: Date.now(), lastActive: Date.now(), bio: '', avatar: '', region: '', age: '', ban: null, verified: [], trusted: false });
    wJSON(F_USERS, users);
    const token = newSalt(); setSession(token, username);
    return sendJSON(res, 200, { token, user: pubUser(users.find(x => x.username === username)) });
  }

  if (m === 'POST' && p === '/api/login') {
    const b = await readBody(req);
    const useId = (b.id !== undefined && b.id !== null && String(b.id).trim() !== '');
    const account = String(useId ? b.id : (b.username || '')).trim();
    const password = String(b.password || '');
    const now = Date.now();
    let rec = loginFails.get(account);
    if (rec && now - rec.first > LOGIN_WINDOW) rec = null;
    if (rec && rec.count >= LOGIN_LIMIT) { return sendErr(res, 429, '失败次数过多'); }
    const users = rJSON(F_USERS, []);
    let uu = users.find(x => x.username === account);
    if (!uu && useId) uu = users.find(x => String(x.id) === account);
    if (uu && uu.deleted) return sendErr(res, 400, '该账号已注销');
    if (!uu || !verifyPassword(password, uu.password)) {
      if (!rec) rec = { count: 0, first: now }; rec.count++; loginFails.set(account, rec); return sendErr(res, 400, '账号或密码错误');
    }
    loginFails.delete(account); uu.lastActive = Date.now(); wJSON(F_USERS, users);
    const token = newSalt(); setSession(token, uu.username);
    return sendJSON(res, 200, { token, user: pubUser(uu) });
  }

  const me = getAuthUser(req);
  if (!me) return sendErr(res, 401, '未登录');

  if (m === 'POST' && p === '/api/logout') { sessions.delete((req.headers['authorization'] || '').slice(7)); return sendJSON(res, 200, { ok: true }); }
  if (m === 'POST' && p === '/api/account/delete') {
    if (me.username === GUEST_USER || me.username === SYSTEM_USER || me.role === 'super') return sendErr(res, 403, '该账号不可注销');
    const b = await readBody(req);
    const users = rJSON(F_USERS, []);
    const uu = users.find(x => x.username === me.username);
    if (!uu) return sendErr(res, 404, '用户不存在');
    if (!verifyPassword(String(b.password || ''), uu.password)) return sendErr(res, 400, '密码错误');
    uu.deleted = true; uu.password = ''; uu.bio = ''; uu.avatar = ''; uu.region = ''; uu.age = ''; uu.ban = null;
    wJSON(F_USERS, users);
    sessions.delete((req.headers['authorization'] || '').slice(7));
    return sendJSON(res, 200, { ok: true });
  }
  if (m === 'GET' && p === '/api/me') {
    if (me.username === GUEST_USER) return sendJSON(res, 200, { username: GUEST_USER, role: 'guest', bio: '游客', avatar: '', region: '' });
    const uu = rJSON(F_USERS, []).find(x => x.username === me.username);
    if (!uu) return sendErr(res, 401, '失效');
    const base = pubUser(uu);
    base.verifyReqs = getVerifyReqs(uu);
    base.trustedInfo = getTrustedInfo(uu);
    return sendJSON(res, 200, base);
  }

  if (m === 'POST' && p === '/api/upload') {
    if (me.username === GUEST_USER) return sendErr(res, 403, '游客无法上传');
    if (getBan(me.username)) return sendErr(res, 403, '你已被禁言');
    const b = await readBody(req);
    const dataUrl = String(b.data || '');
    const match = dataUrl.match(/^data:image\/(png|jpe?g|gif|webp);base64,([A-Za-z0-9+/=]+)$/);
    if (!match) return sendErr(res, 400, '格式无效');
    const buf = Buffer.from(match[2], 'base64');
    if (buf.length > 5 * 1024 * 1024) return sendErr(res, 400, '不能超过 5MB');
    const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
    const name = newId() + '.' + ext;
    const usersQ = rJSON(F_USERS, []);
    const meQ = usersQ.find(x => x.username === me.username);
    const QUOTA = 50 * 1024 * 1024;
    if (meQ && (meQ.uploadBytes || 0) + buf.length > QUOTA) return sendErr(res, 413, '空间已满');
    fs.writeFileSync(path.join(UPLOAD_DIR, name), buf);
    if (meQ) { meQ.uploadBytes = (meQ.uploadBytes || 0) + buf.length; wJSON(F_USERS, usersQ); }
    return sendJSON(res, 200, { url: '/uploads/' + name });
  }

  if (m === 'GET' && p === '/api/users') return sendJSON(res, 200, rJSON(F_USERS, []).map(pubUser));

  if (m === 'PATCH' && p.startsWith('/api/users/')) {
    const target = decodeURIComponent(p.slice('/api/users/'.length));
    if (target !== me.username) return sendErr(res, 403, '无权');
    if (me.username === GUEST_USER) return sendErr(res, 403, '游客无法修改');
    const b = await readBody(req);
    const users = rJSON(F_USERS, []);
    const uu = users.find(x => x.username === target);
    if (!uu) return sendErr(res, 404, '不存在');
    let renameTo = null;
    if (b.username !== undefined && b.username !== null) {
      const newName = String(b.username).trim();
      if (newName !== target) {
        if (!/^[\w\u4e00-\u9fa5]{2,20}$/.test(newName)) return sendErr(res, 400, '用户名不合法');
        if ([GUEST_USER, SUPER_USER, SYSTEM_USER].indexOf(newName) !== -1) return sendErr(res, 400, '用户名不可用');
        if (users.find(x => x.username === newName)) return sendErr(res, 400, '用户名已存在');
        renameTo = newName;
      }
    }
    if (typeof b.bio === 'string') uu.bio = b.bio.slice(0, 60);
    if (typeof b.region === 'string') uu.region = b.region.slice(0, 60);
    if (typeof b.title === 'string') uu.title = b.title.slice(0, 20);
    if (typeof b.age === 'string') uu.age = b.age.slice(0, 40);
    if (typeof b.avatar === 'string') {
      const av = b.avatar;
      if (av === '') uu.avatar = '';
      else if (/^data:image\/(png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=]+$/.test(av) && av.length <= 100000) uu.avatar = av;
      else return sendErr(res, 400, '头像无效');
    }
    if (renameTo) {
      renameUserEverywhere(target, renameTo);
      uu.username = renameTo;
      sessions.forEach(function (s, token) { if (s.username === target) s.username = renameTo; });
    }
    wJSON(F_USERS, users);
    return sendJSON(res, 200, pubUser(uu));
  }

  if (m === 'POST' && p === '/api/change-password') {
    if (me.username === GUEST_USER) return sendErr(res, 403, '游客无法修改密码');
    const b = await readBody(req);
    const oldPassword = String(b.oldPassword || '');
    const newPassword = String(b.newPassword || '');
    if (!oldPassword || !newPassword) return sendErr(res, 400, '请填写完整');
    if (newPassword.length < 4) return sendErr(res, 400, '新密码至少 4 位');
    const users = rJSON(F_USERS, []);
    const uu = users.find(x => x.username === me.username);
    if (!uu) return sendErr(res, 404, '用户不存在');
    if (!verifyPassword(oldPassword, uu.password)) return sendErr(res, 400, '旧密码不正确');
    uu.password = hashPassword(newPassword);
    wJSON(F_USERS, users);
    return sendJSON(res, 200, { ok: true });
  }

  if (m === 'POST' && p === '/api/verify/submit') {
    if (me.role === 'guest') return sendErr(res, 403, '游客无法提交认证');
    const b = await readBody(req);
    function normalizeMaterial(type, body, images) {
      const t = (type === 'text') ? 'text' : 'markdown';
      const txt = String(body || '').trim();
      let imgs = [];
      if (Array.isArray(images)) imgs = images.filter(u => typeof u === 'string' && /^\/uploads\/[\w.-]+$/.test(u)).slice(0, 9);
      if (t === 'markdown') imgs = [];
      return { type: t, body: txt, images: imgs };
    }
    const verifyType = b.verifyType === '线下志愿者' ? '线下志愿者' : '亲历者';
    const pub = normalizeMaterial(b.publicType, b.publicBody, b.publicImages);
    const priv = normalizeMaterial(b.privateType, b.privateBody, b.privateImages);
    const institutions = verifyType === '亲历者' ? parseVreqInstitutions(b.institutions, b.institution) : [];
    const publicInstitutionNames = institutions.filter(x => x.public).map(x => x.name);
    if (verifyType === '亲历者') {
      if (pub.type === 'text' ? (!pub.body && pub.images.length === 0) : !pub.body) return sendErr(res, 400, '请填写公开认证材料');
      if (priv.type === 'text' ? (!priv.body && priv.images.length === 0) : !priv.body) return sendErr(res, 400, '请填写需保密材料');
    }
    if (pub.body.length > 20000 || priv.body.length > 20000) return sendErr(res, 400, '材料过长（至多 20000 字）');
    const users = rJSON(F_USERS, []);
    const uu = users.find(x => x.username === me.username);
    if (!uu) return sendErr(res, 404, '用户不存在');
    if ((uu.verified || []).indexOf(verifyType) !== -1) return sendErr(res, 400, '你已通过' + verifyType + '认证');
    const vreqs = getVerifyReqs(uu);
    if (vreqs[verifyType] && vreqs[verifyType].status === 'pending') return sendErr(res, 400, '该认证已有待审核的申请');
    const pubMat = verifyType === '亲历者' ? pub : null;
    if (me.role === 'admin' || me.role === 'super') {
      if (!Array.isArray(uu.verified)) uu.verified = [];
      if (uu.verified.indexOf(verifyType) === -1) uu.verified.push(verifyType);
      if (!uu.verifyReqs) uu.verifyReqs = {};
      uu.verifyReqs[verifyType] = { submitId: newId(), public: pubMat, private: priv, institutions, status: 'approved', submittedAt: Date.now(), reviewedAt: Date.now(), reviewer: me.username, verifyType };
      wJSON(F_USERS, users);
      if (verifyType === '亲历者') {
        const posts = rJSON(F_POSTS, []);
        const already = posts.find(x => x.verifyPost && x.author === uu.username);
        if (already) {
          already.verifyRevoked = false; already.body = pub.body; already.time = Date.now();
          if (publicInstitutionNames.length) already.institutions = publicInstitutionNames; else { delete already.institutions; delete already.institution; }
          if (pub.type === 'text') { already.contentType = 'text'; already.images = pub.images; }
          else { already.contentType = 'markdown'; delete already.images; }
          wJSON(F_POSTS, posts);
        } else {
          const verifyPost = { id: newId(), author: uu.username, title: '亲历者认证 · ' + uu.username, body: pub.body, tag: '信息', time: Date.now(), comments: [], verifyPost: true, contentType: pub.type };
          if (publicInstitutionNames.length) verifyPost.institutions = publicInstitutionNames;
          if (pub.type === 'text' && pub.images.length) verifyPost.images = pub.images;
          posts.unshift(verifyPost); wJSON(F_POSTS, posts);
        }
      }
      return sendJSON(res, 200, { ok: true, autoApproved: true });
    }
    const submitId = newId();
    if (!uu.verifyReqs) uu.verifyReqs = {};
    uu.verifyReqs[verifyType] = { submitId, public: pubMat, private: priv, institutions, status: 'pending', submittedAt: Date.now(), verifyType };
    wJSON(F_USERS, users);
    users.filter(x => x.role === 'admin' || x.role === 'super').forEach(a => {
      if (a.username === me.username) return;
      addNotice(a.username, me.username, 'verify_submit', '', '', me.username + ' 提交了' + verifyType + '认证申请', { submitId, applicant: me.username, publicMaterial: pubMat, privateMaterial: priv, institutions, resolved: false, verifyType });
    });
    return sendJSON(res, 200, { ok: true });
  }

  if (m === 'POST' && p === '/api/verify/trusted') {
    if (me.role === 'guest') return sendErr(res, 403, '游客无法提交认证');
    const b = await readBody(req);
    const wechat = String(b.wechat || '').trim().slice(0, 60);
    const qq = String(b.qq || '').trim().slice(0, 30);
    const phone = String(b.phone || '').trim().slice(0, 30);
    const age = String(b.age || '').trim().slice(0, 40);
    const note = String(b.note || '').trim().slice(0, 500);
    if (!wechat && !qq && !phone) return sendErr(res, 400, '微信号、QQ号、手机号至少填写一项');
    if (!age) return sendErr(res, 400, '请选择年龄段');
    const users = rJSON(F_USERS, []);
    const uu = users.find(x => x.username === me.username);
    if (!uu) return sendErr(res, 404, '用户不存在');
    uu.trusted = true;
    uu.trustedInfo = { wechat, qq, phone, age, note };
    uu.age = age;
    wJSON(F_USERS, users);
    return sendJSON(res, 200, { ok: true, trusted: true, trustedInfo: uu.trustedInfo });
  }

  if (m === 'POST' && p === '/api/verify/cancel') {
    const b = await readBody(req);
    const verifyType = b.verifyType === '线下志愿者' ? '线下志愿者' : '亲历者';
    const users = rJSON(F_USERS, []);
    const uu = users.find(x => x.username === me.username);
    if (!uu) return sendErr(res, 404, '用户不存在');
    const vreqs = getVerifyReqs(uu);
    const vreq = vreqs[verifyType];
    if (!vreq || vreq.status !== 'pending') return sendErr(res, 400, '没有待审核的认证申请');
    const submitId = vreq.submitId;
    vreq.status = 'cancelled';
    vreq.cancelledAt = Date.now();
    wJSON(F_USERS, users);
    const all = rJSON(F_NOTICES, []);
    let changed = false;
    all.forEach(n => { if (n.type === 'verify_submit' && n.submitId === submitId && !n.resolved) { n.resolved = true; n.read = true; n.actionText = '已撤销'; changed = true; } });
    if (changed) wJSON(F_NOTICES, all);
    return sendJSON(res, 200, { ok: true });
  }

  if (m === 'POST' && /^\/api\/verify\/[^/]+\/action$/.test(p)) {
    if (me.role !== 'admin' && me.role !== 'super') return sendErr(res, 403, '无权处理');
    const noticeId = p.split('/')[3];
    const b = await readBody(req);
    const action = b.action;
    if (action !== 'approve' && action !== 'reject') return sendErr(res, 400, '参数错误');
    const all = rJSON(F_NOTICES, []);
    const notice = all.find(x => x.id === noticeId);
    if (!notice) return sendErr(res, 404, '通知不存在');
    if (notice.type !== 'verify_submit') return sendErr(res, 400, '不是认证申请');
    if (notice.resolved) return sendErr(res, 400, '该申请已处理');
    const users = rJSON(F_USERS, []);
    const target = users.find(x => x.username === notice.applicant);
    if (!target) return sendErr(res, 404, '申请人不存在');
    const verifyType = notice.verifyType || '亲历者';
    const targetVreqs = getVerifyReqs(target);
    const targetVreq = targetVreqs[verifyType];
    if (targetVreq && targetVreq.status !== 'pending') return sendErr(res, 400, '该申请已撤销或已处理');
    const now = Date.now();
    function toMaterial(m) {
      if (!m) return { type: 'markdown', body: '', images: [] };
      if (typeof m === 'string') return { type: 'markdown', body: m, images: [] };
      return { type: (m.type === 'text') ? 'text' : 'markdown', body: String(m.body || ''), images: Array.isArray(m.images) ? m.images.slice(0, 9) : [] };
    }
    let resultText = '';
    if (action === 'approve') {
      if (!Array.isArray(target.verified)) target.verified = [];
      if (target.verified.indexOf(verifyType) === -1) target.verified.push(verifyType);
      if (targetVreq) { targetVreq.status = 'approved'; targetVreq.reviewedAt = now; targetVreq.reviewer = me.username; }
      wJSON(F_USERS, users);
      if (verifyType === '亲历者') {
        const pubMat = toMaterial(notice.publicMaterial || (targetVreq && targetVreq.publicMaterial));
        let vreqInstitutions = [];
        if (notice.institutions && Array.isArray(notice.institutions)) vreqInstitutions = notice.institutions.filter(x => x && x.name);
        else if (notice.institution) vreqInstitutions = [{ name: String(notice.institution).trim(), public: true }];
        else vreqInstitutions = getVreqInstitutions(targetVreq);
        const publicInstitutionNames = vreqInstitutions.filter(x => x.public).map(x => x.name);
        const posts = rJSON(F_POSTS, []);
        const already = posts.find(x => x.verifyPost && x.author === target.username);
        if (already) {
          already.verifyRevoked = false; already.body = pubMat.body; already.time = Date.now();
          if (publicInstitutionNames.length) already.institutions = publicInstitutionNames; else { delete already.institutions; delete already.institution; }
          if (pubMat.type === 'text') { already.contentType = 'text'; already.images = pubMat.images; }
          else { already.contentType = 'markdown'; delete already.images; }
          wJSON(F_POSTS, posts);
        } else {
          const verifyPost = { id: newId(), author: target.username, title: '亲历者认证 · ' + target.username, body: pubMat.body, tag: '信息', time: Date.now(), comments: [], verifyPost: true, contentType: pubMat.type };
          if (publicInstitutionNames.length) verifyPost.institutions = publicInstitutionNames;
          if (pubMat.type === 'text' && pubMat.images.length) verifyPost.images = pubMat.images;
          posts.unshift(verifyPost); wJSON(F_POSTS, posts);
        }
      }
      resultText = verifyType === '亲历者' ? '你的亲历者认证已通过，标识已佩戴。系统已为你发布亲历认证帖。' : '你的线下志愿者认证已通过，标识已佩戴。';
    } else {
      if (targetVreq) { targetVreq.status = 'rejected'; targetVreq.reviewedAt = now; targetVreq.reviewer = me.username; }
      wJSON(F_USERS, users);
      resultText = verifyType === '亲历者' ? '你的亲历者认证未通过，可补充材料后重新提交。' : '你的线下志愿者认证未通过，可补充材料后重新提交。';
    }
    all.forEach(n => { if (n.type === 'verify_submit' && n.submitId === notice.submitId && !n.resolved) { n.resolved = true; n.read = true; n.actionText = action === 'approve' ? '已通过' : '已拒绝'; } });
    wJSON(F_NOTICES, all);
    addNotice(notice.applicant, me.username, 'verify_result', '', '', resultText, {});
    return sendJSON(res, 200, { ok: true });
  }

  if (m === 'GET' && p === '/api/admin/accounts') {
    if (me.role !== 'super') return sendErr(res, 403, '仅超级管理员可访问');
    return sendJSON(res, 200, rJSON(F_USERS, []).map(x => ({ username: x.username, role: x.role, createdAt: x.createdAt, lastActive: x.lastActive, ban: x.ban || null })));
  }

  if (m === 'GET' && p === '/api/admin/trusted-info') {
    if (me.role !== 'admin' && me.role !== 'super') return sendErr(res, 403, '无权访问');
    const uname = String(u.searchParams.get('username') || '').trim();
    if (!uname) return sendErr(res, 400, '缺少用户名');
    const uu = rJSON(F_USERS, []).find(x => x.username === uname);
    if (!uu) return sendErr(res, 404, '用户不存在');
    return sendJSON(res, 200, { username: uu.username, deleted: !!uu.deleted, trusted: isTrustedUser(uu), trustedInfo: getTrustedInfo(uu) });
  }

  if (m === 'GET' && p === '/api/map-data') return sendJSON(res, 200, countProvinces());
  
  if (m === 'GET' && p === '/api/map-search') {
    const q = String(u.searchParams.get('q') || '').trim();
    if (!q) return sendJSON(res, 200, { results: [], count: 0 });
    const entries = loadMapEntries();
    let kwForRequired = q;
    const excluded = [];
    let match;
    while ((match = /-\s*([^\s+-]+)/g.exec(q)) !== null) { excluded.push(match[1].toLowerCase()); kwForRequired = kwForRequired.replace(match[0], ' '); }
    const required = kwForRequired.split(/[\s+]+/).filter(Boolean).map(s => s.toLowerCase());
    const results = [];
    for (const e of entries) {
      const hay = (e.name + ' ' + e.info).toLowerCase();
      let ok = true;
      for (let i = 0; i < required.length; i++) if (hay.indexOf(required[i]) === -1) { ok = false; break; }
      if (ok) for (let j = 0; j < excluded.length; j++) if (hay.indexOf(excluded[j]) !== -1) { ok = false; break; }
      if (!ok) continue;
      results.push({ id: e.id, title: e.name, rest: e.info, cancelled: e.cancelled });
      if (results.length >= 500) break;
    }
    return sendJSON(res, 200, { results, count: results.length });
  }

  if (m === 'GET' && p === '/api/map-entries') {
    const entries = loadMapEntries();
    const posts = rJSON(F_POSTS, []).filter(x => canReadPost(me, x));
    const countMap = {};
    posts.forEach(x => { if (x.tag !== '打卡器') { getPostInstitutions(x).forEach(function (n) { countMap[n] = (countMap[n] || 0) + 1; }); } });
    const enriched = entries.map(e => { const copy = Object.assign({}, e); copy.relatedCount = countMap[e.name] || 0; return copy; });
    return sendJSON(res, 200, { entries: enriched });
  }
  if (m === 'GET' && /^\/api\/map-entries\/[^/]+$/.test(p)) {
    const id = p.split('/')[3];
    const entries = loadMapEntries();
    const e = entries.find(x => x.id === id);
    if (!e) return sendErr(res, 404, '机构不存在');
    const posts = rJSON(F_POSTS, []).filter(x => canReadPost(me, x));
    const relatedCount = posts.filter(x => x.tag !== '打卡器' && getPostInstitutions(x).indexOf(e.name) !== -1).length;
    return sendJSON(res, 200, { entry: e, relatedCount: relatedCount });
  }
  if (m === 'POST' && /^\/api\/map-entries\/[^/]+\/comments$/.test(p)) {
    const id = p.split('/')[3];
    const b = await readBody(req);
    const text = String(b.text || '').trim();
    if (!text || text.length > 2000) return sendErr(res, 400, '内容不合法');
    if (getBan(me.username)) return sendErr(res, 403, '你已被禁言');
    const entries = loadMapEntries();
    const e = entries.find(x => x.id === id);
    if (!e) return sendErr(res, 404, '机构不存在');
    if (!e.comments) e.comments = [];
    const comment = { id: newId(), author: me.username, text, time: Date.now(), parentId: b.parentId || null };
    e.comments.push(comment);
    saveMapEntries(entries);
    return sendJSON(res, 200, comment);
  }
  if (m === 'DELETE' && /^\/api\/map-entries\/[^/]+\/comments\/[^/]+$/.test(p)) {
    const parts = p.split('/');
    const id = parts[3], cid = parts[5];
    const entries = loadMapEntries();
    const e = entries.find(x => x.id === id);
    if (!e) return sendErr(res, 404, '机构不存在');
    const target = (e.comments || []).find(x => x.id === cid);
    if (!target) return sendErr(res, 404, '评论不存在');
    let ok = false;
    if (target.author === me.username || me.role === 'super') ok = true;
    else if (me.role === 'admin') { const uu = rJSON(F_USERS, []).find(x => x.username === target.author); if (!uu || (uu.role !== 'admin' && uu.role !== 'super')) ok = true; }
    if (!ok) return sendErr(res, 403, '无权删除');
    e.comments = (e.comments || []).filter(x => x.id !== cid);
    saveMapEntries(entries);
    return sendJSON(res, 200, { ok: true });
  }
  if (m === 'POST' && p === '/api/map-entries') {
    if (me.role !== 'admin' && me.role !== 'super') return sendErr(res, 403, '无权访问');
    const b = await readBody(req);
    const entries = loadMapEntries();
    const entry = { id: newId(), name: String(b.name||'').trim(), info: String(b.info||'').trim(), cancelled: !!b.cancelled, createdAt: Date.now() };
    entries.push(entry); saveMapEntries(entries);
    return sendJSON(res, 200, { ok: true, id: entry.id });
  }
  if (m === 'PATCH' && /^\/api\/map-entries\/[^/]+$/.test(p)) {
    if (me.role !== 'admin' && me.role !== 'super') return sendErr(res, 403, '无权访问');
    const id = p.split('/')[3];
    const b = await readBody(req);
    const entries = loadMapEntries();
    const e = entries.find(x => x.id === id);
    if (!e) return sendErr(res, 404, '条目不存在');
    e.name = String(b.name||'').trim(); e.info = String(b.info||'').trim(); e.cancelled = !!b.cancelled;
    saveMapEntries(entries);
    return sendJSON(res, 200, { ok: true });
  }
  if (m === 'DELETE' && /^\/api\/map-entries\/[^/]+$/.test(p)) {
    if (me.role !== 'admin' && me.role !== 'super') return sendErr(res, 403, '无权访问');
    const id = p.split('/')[3];
    const entries = loadMapEntries();
    const idx = entries.findIndex(x => x.id === id);
    if (idx < 0) return sendErr(res, 404, '条目不存在');
    entries.splice(idx, 1); saveMapEntries(entries);
    return sendJSON(res, 200, { ok: true });
  }
  if (m === 'POST' && p === '/api/map-add') {
    if (me.username === GUEST_USER) return sendErr(res, 403, '游客无法提交');
    const b = await readBody(req);
    if (me.role === 'admin' || me.role === 'super') {
      if (!appendToMap(b.name, b.info, b.cancelled)) return sendErr(res, 500, '写入失败');
      return sendJSON(res, 200, { ok: true, direct: true });
    }
    const admins = rJSON(F_USERS, []).filter(x => x.role === 'admin' || x.role === 'super');
    admins.forEach(a => addNotice(a.username, me.username, 'map_submit', '', '', me.username + ' 提交了一条地图条目', { submitId: newId(), cancelled: b.cancelled, submitName: b.name, submitInfo: b.info, submitter: me.username, resolved: false }));
    return sendJSON(res, 200, { ok: true, pending: true });
  }
  if (m === 'POST' && /^\/api\/map-notices\/[^/]+\/action$/.test(p)) {
    if (me.role !== 'admin' && me.role !== 'super') return sendErr(res, 403, '无权处理');
    const noticeId = p.split('/')[3];
    const b = await readBody(req);
    const all = rJSON(F_NOTICES, []);
    const notice = all.find(x => x.id === noticeId);
    if (!notice || notice.type !== 'map_submit' || notice.resolved) return sendErr(res, 400, '无效');
    if (b.action === 'approve') appendToMap(notice.submitName, notice.submitInfo, notice.cancelled);
    all.forEach(n => { if (n.type === 'map_submit' && n.submitId === notice.submitId && !n.resolved) { n.read = true; n.resolved = true; n.actionText = b.action === 'approve' ? '已通过' : '已拒绝'; } });
    wJSON(F_NOTICES, all);
    if (notice.submitter) addNotice(notice.submitter, me.username, 'map_result', '', '', '地图提交结果：' + (b.action === 'approve' ? '已通过' : '已拒绝'), {});
    return sendJSON(res, 200, { ok: true });
  }

  if (m === 'GET' && p === '/api/tags') return sendJSON(res, 200, getTags());
  if (m === 'POST' && p === '/api/tags') {
    if (me.role !== 'super') return sendErr(res, 403, '仅超级管理员可操作');
    const b = await readBody(req);
    const name = String(b.name || '').trim();
    if (!name) return sendErr(res, 400, '请输入类型名称');
    if (name.length > 10) return sendErr(res, 400, '类型名称最多 10 字');
    const tags = getTags();
    if (SYSTEM_TAGS.indexOf(name) !== -1 || tags.indexOf(name) !== -1) return sendErr(res, 400, '该类型已存在');
    tags.push(name); setTags(tags);
    return sendJSON(res, 200, tags);
  }
  if (m === 'DELETE' && /^\/api\/tags\/[^/]+$/.test(p)) {
    if (me.role !== 'super') return sendErr(res, 403, '仅超级管理员可操作');
    const name = decodeURIComponent(p.split('/')[3]);
    const tags = getTags();
    const idx = tags.indexOf(name);
    if (idx === -1) return sendErr(res, 404, '类型不存在');
    if (tags.length <= 1) return sendErr(res, 400, '至少保留一个类型');
    tags.splice(idx, 1); setTags(tags);
    return sendJSON(res, 200, tags);
  }

  if (m === 'GET' && p === '/api/posts') {
    const posts = rJSON(F_POSTS, []).filter(x => canReadPost(me, x));
    const pinned = posts.filter(x => x.pinned);
    const rest = posts.filter(x => !x.pinned);
    return sendJSON(res, 200, pinned.concat(rest).map(pubPost));
  }
  if (m === 'POST' && p === '/api/posts') {
    const b = await readBody(req);
    if (getBan(me.username)) return sendErr(res, 403, '你已被禁言，暂时无法发帖和评论');
    const tag = String(b.tag || '');
    if (SYSTEM_TAGS.indexOf(tag) === -1 && getTags().indexOf(tag) === -1) return sendErr(res, 400, '类型无效');
    const title = String(b.title || '').trim();
    if (!title) return sendErr(res, 400, '请填写标题');
    if (title.length > 50) return sendErr(res, 400, '标题过长（至多 50 字）');
    const post = { id: newId(), author: me.username, title, time: Date.now(), comments: [], tag };
    if (tag === '打卡器') {
      const totalMin = Math.max(0, Math.min(365, parseInt(b.intervalDays, 10) || 0)) * 1440 + Math.max(0, Math.min(23, parseInt(b.intervalHours, 10) || 0)) * 60 + Math.max(0, Math.min(59, parseInt(b.intervalMinutes, 10) || 0));
      if (totalMin <= 0) return sendErr(res, 400, '打卡间隔至少 1 分钟');
      const reason = String(b.reason || '').trim(), cancelPassword = String(b.cancelPassword || ''), alertText = String(b.alertText || '').trim();
      if (!reason || !cancelPassword || !alertText) return sendErr(res, 400, '请填写完整打卡信息');
      const salt = newSalt();
      post.body = '';
      post.checkin = { intervalMinutes: totalMin, reason, cancelSalt: salt, cancelHash: crypto.scryptSync(cancelPassword, salt, 64).toString('hex'), alertText, lastCheckinAt: Date.now(), nextDueAt: Date.now() + totalMin * 60000, status: 'active' };
    } else {
      if (b.visibility !== 'all' && b.visibility !== 'trusted' && b.visibility !== 'volunteer') return sendErr(res, 400, '请选择可见范围');
      post.visibility = b.visibility;
      const contentType = b.contentType === 'text' ? 'text' : 'markdown';
      post.contentType = contentType;
      const body = String(b.body || '').trim();
      if (body.length > 20000) return sendErr(res, 400, '正文过长');
      let images = [];
      if (Array.isArray(b.images)) images = b.images.filter(u => typeof u === 'string' && /^\/uploads\/[\w.-]+$/.test(u)).slice(0, 9);
      if (contentType === 'text' && !body && images.length === 0) return sendErr(res, 400, '请填写正文或添加图片');
      if (contentType === 'markdown' && !body) return sendErr(res, 400, '请填写正文');
      post.body = body;
      if (images.length) post.images = images;
      const institutions = parsePostInstitutions(b.institutions, b.institution);
      if (institutions.length) post.institutions = institutions;
    }
    const posts = rJSON(F_POSTS, []); posts.unshift(post); wJSON(F_POSTS, posts);
    return sendJSON(res, 200, pubPost(post));
  }
  if (m === 'GET' && /^\/api\/posts\/[^/]+$/.test(p)) {
    const post = rJSON(F_POSTS, []).find(x => x.id === p.slice('/api/posts/'.length));
    if (!post) return sendErr(res, 404, '帖子不存在');
    if (!canReadPost(me, post)) return sendErr(res, 404, '帖子不存在');
    return sendJSON(res, 200, pubPost(post));
  }
  if (m === 'DELETE' && /^\/api\/posts\/[^/]+$/.test(p)) {
    const id = p.slice('/api/posts/'.length);
    const b = await readBody(req);
    const posts = rJSON(F_POSTS, []);
    const idx = posts.findIndex(x => x.id === id);
    if (idx < 0) return sendErr(res, 404, '帖子不存在');
    const post = posts[idx];
    const isSystemAlert = (post.tag === '系统' && post.refPostId);
    if (isSystemAlert && me.role !== 'super') return sendErr(res, 403, '系统警报帖不可删除');
    let ok = false;
    if (!isSystemAlert && post.author === me.username) {
      if (post.tag === '打卡器' && me.role !== 'admin' && me.role !== 'super') {
        if (!post.checkin || !post.checkin.cancelHash) return sendErr(res, 400, '数据异常无法校验口令');
        if (crypto.scryptSync(String(b.password || ''), post.checkin.cancelSalt, 64).toString('hex') !== post.checkin.cancelHash) return sendErr(res, 400, '口令不正确');
      }
      ok = true;
    } else if (me.role === 'super') ok = true;
    else if (me.role === 'admin') { const uu = rJSON(F_USERS, []).find(x => x.username === post.author); if (!uu || (uu.role !== 'admin' && uu.role !== 'super')) ok = true; }
    if (!ok) return sendErr(res, 403, '无权删除该帖');
    posts.splice(idx, 1); wJSON(F_POSTS, posts);
    const allN = rJSON(F_NOTICES, []); let nChanged = false;
    allN.forEach(n => { if (n.postId === id) { n.postDeleted = true; nChanged = true; } });
    if (nChanged) wJSON(F_NOTICES, allN);
    return sendJSON(res, 200, { ok: true });
  }
  if (m === 'POST' && /^\/api\/posts\/[^/]+\/comments$/.test(p)) {
    const id = p.split('/')[3];
    const b = await readBody(req);
    const text = String(b.text || '').trim();
    if (!text || text.length > 2000) return sendErr(res, 400, '内容不合法');
    if (getBan(me.username)) return sendErr(res, 403, '你已被禁言');
    const posts = rJSON(F_POSTS, []);
    const post = posts.find(x => x.id === id);
    if (!post) return sendErr(res, 404, '帖子不存在');
    if (!canReadPost(me, post)) return sendErr(res, 404, '帖子不存在');
    const comment = { id: newId(), author: me.username, text, time: Date.now(), parentId: b.parentId || null };
    post.comments.push(comment); wJSON(F_POSTS, posts);
    if (comment.parentId) { const parent = post.comments.find(x => x.id === comment.parentId); if (parent) addNotice(parent.author, me.username, 'reply', post.id, post.title, text); }
    else addNotice(post.author, me.username, 'post_comment', post.id, post.title, text);
    const mentionRe = /@([\u4e00-\u9fa5A-Za-z0-9_]{1,30})/g;
    const mentioned = new Set(); let mm;
    while ((mm = mentionRe.exec(text)) !== null) mentioned.add(mm[1]);
    const mentionUsers = rJSON(F_USERS, []);
    mentioned.forEach(function (name) {
      if (name === me.username) return;
      if (!mentionUsers.find(x => x.username === name)) return;
      addNotice(name, me.username, 'mention', post.id, post.title, me.username + ' 在评论中提到了你');
    });
    return sendJSON(res, 200, comment);
  }
  if (m === 'DELETE' && /^\/api\/posts\/[^/]+\/comments\/[^/]+$/.test(p)) {
    const pid = p.split('/')[3], cid = p.split('/')[5];
    const posts = rJSON(F_POSTS, []); const post = posts.find(x => x.id === pid);
    if (!post) return sendErr(res, 404, '帖子不存在');
    const target = post.comments.find(x => x.id === cid);
    if (!target) return sendErr(res, 404, '评论不存在');
    let ok = false;
    if (target.author === me.username || me.role === 'super') ok = true;
    else if (me.role === 'admin') { const uu = rJSON(F_USERS, []).find(x => x.username === target.author); if (!uu || (uu.role !== 'admin' && uu.role !== 'super')) ok = true; }
    if (!ok) return sendErr(res, 403, '无权删除');
    const toRemove = new Set();
    (function collect(id) { toRemove.add(id); post.comments.forEach(c => { if (c.parentId === id) collect(c.id); }); })(cid);
    post.comments = post.comments.filter(c => !toRemove.has(c.id));
    wJSON(F_POSTS, posts); return sendJSON(res, 200, { ok: true });
  }
  if (m === 'POST' && /^\/api\/posts\/[^/]+\/pin$/.test(p)) {
    const id = p.split('/')[3];
    if (me.role !== 'super' && me.role !== 'admin') return sendErr(res, 403, '无权置顶');
    const posts = rJSON(F_POSTS, []);
    const post = posts.find(x => x.id === id);
    if (!post) return sendErr(res, 404, '帖子不存在');
    post.pinned = !post.pinned;
    if (post.pinned) post.pinnedAt = Date.now(); else delete post.pinnedAt;
    wJSON(F_POSTS, posts);
    return sendJSON(res, 200, { ok: true, pinned: post.pinned });
  }
  if (m === 'POST' && /^\/api\/posts\/[^/]+\/comments\/[^/]+\/pin$/.test(p)) {
    const parts = p.split('/');
    const pid = parts[3], cid = parts[5];
    const posts = rJSON(F_POSTS, []);
    const post = posts.find(x => x.id === pid);
    if (!post) return sendErr(res, 404, '帖子不存在');
    const target = post.comments.find(x => x.id === cid);
    if (!target) return sendErr(res, 404, '评论不存在');
    if (post.author !== me.username && me.role !== 'super' && me.role !== 'admin') return sendErr(res, 403, '无权置顶');
    target.pinned = !target.pinned;
    if (target.pinned) target.pinnedAt = Date.now(); else delete target.pinnedAt;
    wJSON(F_POSTS, posts);
    return sendJSON(res, 200, { ok: true, pinned: target.pinned });
  }
  if (m === 'POST' && /^\/api\/posts\/[^/]+\/checkin$/.test(p)) {
    const id = p.split('/')[3];
    const posts = rJSON(F_POSTS, []); const post = posts.find(x => x.id === id);
    if (!post || post.tag !== '打卡器' || !post.checkin || post.author !== me.username || post.checkin.status !== 'active') return sendErr(res, 400, '状态异常');
    const _now = Date.now();
    if (post.checkin.nextDueAt && _now >= post.checkin.nextDueAt) {
      post.checkin.status = 'interrupted'; post.checkin.interruptedAt = _now;
      const sysPost = { id: newId(), author: post.author, title: '[打卡中断] ' + post.title, body: post.checkin.alertText || '打卡已中断', tag: '系统', time: _now, comments: [], refPostId: post.id };
      posts.unshift(sysPost); wJSON(F_POSTS, posts);
      addNotice(post.author, SYSTEM_USER, 'ban', sysPost.id, sysPost.title, '你的打卡器已中断。', {});
      return sendErr(res, 400, '已超时');
    }
    post.checkin.lastCheckinAt = _now; post.checkin.nextDueAt = _now + post.checkin.intervalMinutes * 60000;
    wJSON(F_POSTS, posts); return sendJSON(res, 200, pubPost(post));
  }
  if (m === 'POST' && /^\/api\/posts\/[^/]+\/cancel-checkin$/.test(p)) {
    const id = p.split('/')[3]; const b = await readBody(req);
    const posts = rJSON(F_POSTS, []); const post = posts.find(x => x.id === id);
    if (!post || post.tag !== '打卡器' || !post.checkin || post.author !== me.username || post.checkin.status !== 'active') return sendErr(res, 400, '状态异常');
    if (crypto.scryptSync(String(b.password || ''), post.checkin.cancelSalt, 64).toString('hex') !== post.checkin.cancelHash) return sendErr(res, 400, '口令不正确');
    post.checkin.status = 'cancelled'; wJSON(F_POSTS, posts); return sendJSON(res, 200, pubPost(post));
  }

  if (m === 'GET' && p === '/api/notices') {
    const mine = rJSON(F_NOTICES, []).filter(n => n.toUser === me.username);
    const visible = mine.filter(function (n) {
      if (!n.postId) return true;
      if (me.role === 'admin' || me.role === 'super') return true;
      const post = rJSON(F_POSTS, []).find(x => x.id === n.postId);
      if (!post) return true;
      return canReadPost(me, post);
    });
    return sendJSON(res, 200, visible);
  }
  if (m === 'POST' && p === '/api/notices/read-all') {
    const b = await readBody(req);
    const SYSTEM_TYPES = ['report','report_result','warn','ban','admin_change','map_submit','map_result','verify_submit','verify_result','verify_revoke','group_apply','group_result'];
    const COMMUNITY_TYPES = ['post_comment','reply','dm','mention'];
    let filter = null;
    if (b.tab === 'system') filter = SYSTEM_TYPES;
    else if (b.tab === 'community') filter = COMMUNITY_TYPES;
    const all = rJSON(F_NOTICES, []);
    all.forEach(n => { if (n.toUser !== me.username) return; if (filter && filter.indexOf(n.type) === -1) return; n.read = true; });
    wJSON(F_NOTICES, all); return sendJSON(res, 200, { ok: true });
  }
  if (m === 'POST' && /^\/api\/notices\/[^/]+\/read$/.test(p)) {
    const id = p.split('/')[3]; const all = rJSON(F_NOTICES, []); const n = all.find(x => x.id === id && x.toUser === me.username);
    if (n) { n.read = true; wJSON(F_NOTICES, all); } return sendJSON(res, 200, { ok: true });
  }

  if (m === 'POST' && p === '/api/reports') {
    const b = await readBody(req);
    const reason = String(b.reason || '').trim();
    if (!reason) return sendErr(res, 400, '请填写举报原因');
    const post = rJSON(F_POSTS, []).find(x => x.id === b.postId);
    if (!post) return sendErr(res, 404, '帖子不存在');
    const postAuthorU = rJSON(F_USERS, []).find(x => x.username === post.author);
    if (post.author === me.username || (postAuthorU && postAuthorU.role === 'super') || me.role === 'super') return sendErr(res, 400, '不能举报');
    if (rJSON(F_NOTICES, []).find(n => n.type === 'report' && n.fromUser === me.username && n.postId === post.id && !n.resolved)) return sendErr(res, 400, '已举报');
    const reportId = newId();
    const superU = rJSON(F_USERS, []).find(x => x.role === 'super');
    const recipients = [superU ? superU.username : SUPER_USER];
    if (me.role !== 'admin') rJSON(F_USERS, []).forEach(x => { if (x.role === 'admin') recipients.push(x.username); });
    recipients.forEach(r => addNotice(r, me.username, 'report', post.id, post.title, reason, { reportId, postAuthor: post.author, reason, resolved: false }));
    return sendJSON(res, 200, { ok: true });
  }
  if (m === 'POST' && /^\/api\/reports\/[^/]+\/action$/.test(p)) {
    if (me.role !== 'admin' && me.role !== 'super') return sendErr(res, 403, '无权处理');
    const noticeId = p.split('/')[3]; const b = await readBody(req); const all = rJSON(F_NOTICES, []); const notice = all.find(x => x.id === noticeId);
    if (!notice) return sendErr(res, 404, '通知不存在');
    const postAuthor = notice.postAuthor || '', reporter = notice.fromUser, postTitle = notice.postTitle || '', postId = notice.postId, reportId = notice.reportId;
    const pendingNotices = []; let actionText = '';
    if (b.main === 'none') {
      actionText = '不处理';
      pendingNotices.push([reporter, me.username, 'report_result', postId, postTitle, '你举报的帖子经审查无需处理。', {}]);
    } else if (b.main === 'warn') {
      actionText = '警告';
      pendingNotices.push([postAuthor, me.username, 'warn', postId, postTitle, '你的帖子被警告，请遵守规则。', {}]);
      pendingNotices.push([reporter, me.username, 'report_result', postId, postTitle, '你举报的帖子已警告。', {}]);
    } else if (b.main === 'punish') {
      const actions = [];
      if (b.delete) { wJSON(F_POSTS, rJSON(F_POSTS, []).filter(x => x.id !== postId)); actions.push('删除帖子'); }
      if (b.mute && b.muteHours > 0 && !isSuperName(postAuthor)) { setBan(postAuthor, Date.now() + b.muteHours * 3600000); actions.push('禁言'); pendingNotices.push([postAuthor, me.username, 'ban', postId, postTitle, '你被禁言 ' + b.muteHours + ' 小时。', {}]); }
      if (b.revokeAdmin && !isSuperName(postAuthor)) { const users = rJSON(F_USERS, []); const uu = users.find(x => x.username === postAuthor); if (uu && uu.role === 'admin') { uu.role = 'user'; wJSON(F_USERS, users); actions.push('撤销管理员'); pendingNotices.push([postAuthor, me.username, 'admin_change', '', '', '你的管理员权限被撤销。', {}]); } }
      if (!actions.length) return sendErr(res, 400, '请选择处罚');
      actionText = actions.join('、');
      pendingNotices.push([reporter, me.username, 'report_result', postId, postTitle, '已处理：' + actionText, {}]);
    }
    all.forEach(n => { if (n.type === 'report' && n.reportId === reportId) { n.read = true; n.resolved = true; n.actionText = actionText; } });
    wJSON(F_NOTICES, all); pendingNotices.forEach(args => addNotice(args[0], args[1], args[2], args[3], args[4], args[5], args[6]));
    return sendJSON(res, 200, { ok: true });
  }

  if (m === 'POST' && p === '/api/admin/ban') {
    if (me.role !== 'admin' && me.role !== 'super') return sendErr(res, 403, '无权');
    const b = await readBody(req); const tu = rJSON(F_USERS, []).find(x => x.username === b.username);
    if (!tu || tu.role === 'super' || (me.role === 'admin' && tu.role === 'admin')) return sendErr(res, 403, '无权处罚');
    setBan(b.username, Date.now() + b.hours * 3600000); addNotice(b.username, me.username, 'ban', '', '', '你被禁言 ' + b.hours + ' 小时。', {});
    return sendJSON(res, 200, { ok: true });
  }
  if (m === 'POST' && p === '/api/admin/unban') {
    if (me.role !== 'admin' && me.role !== 'super') return sendErr(res, 403, '无权');
    const b = await readBody(req); const tu = rJSON(F_USERS, []).find(x => x.username === b.username);
    if (!tu || tu.role === 'super' || (me.role === 'admin' && tu.role === 'admin')) return sendErr(res, 403, '无权');
    removeBan(b.username); addNotice(b.username, me.username, 'ban', '', '', '你的处罚被解除。', {});
    return sendJSON(res, 200, { ok: true });
  }
  if (m === 'POST' && p === '/api/admin/set-role') {
    if (me.role !== 'super') return sendErr(res, 403, '仅超管');
    const b = await readBody(req); const users = rJSON(F_USERS, []); const uu = users.find(x => x.username === b.username);
    if (!uu || uu.role === 'super') return sendErr(res, 400, '无效');
    uu.role = b.role; wJSON(F_USERS, users); addNotice(b.username, me.username, 'admin_change', '', '', b.role === 'admin' ? '被设为管理员' : '权限撤销', {});
    return sendJSON(res, 200, { ok: true });
  }
  if (m === 'POST' && p === '/api/admin/revoke-verify') {
    if (me.role !== 'admin' && me.role !== 'super') return sendErr(res, 403, '无权');
    const b = await readBody(req); const users = rJSON(F_USERS, []); const target = users.find(x => x.username === b.username);
    const verifyType = b.verifyType === '线下志愿者' ? '线下志愿者' : '亲历者';
    if (!target || !target.verified || target.verified.indexOf(verifyType) === -1) return sendErr(res, 400, '无认证');
    target.verified = target.verified.filter(t => t !== verifyType);
    if (!target.verifyReqs) target.verifyReqs = {};
    target.verifyReqs[verifyType] = { status: 'revoked', reviewedAt: Date.now(), reviewer: me.username, verifyType };
    wJSON(F_USERS, users);
    if (verifyType === '亲历者') {
      const posts = rJSON(F_POSTS, []); posts.forEach(p => { if (p.verifyPost && p.author === b.username) p.verifyRevoked = true; }); wJSON(F_POSTS, posts);
    }
    addNotice(b.username, me.username, 'verify_revoke', '', '', verifyType + '认证被取消', {}); return sendJSON(res, 200, { ok: true });
  }

  // ================== 组织/团体 API ==================
  if (m === 'GET' && p === '/api/groups') {
    const groups = rJSON(F_GROUPS, []);
    groups.sort((a, b) => b.members.length - a.members.length);
    return sendJSON(res, 200, groups.map(g => {
      const copy = Object.assign({}, g);
      delete copy.messages;
      return copy;
    }));
  }

  if (m === 'POST' && p === '/api/groups') {
    const b = await readBody(req);
    const name = String(b.name || '').trim();
    if (!name) return sendErr(res, 400, '请填写名称');
    if (name.length > 10) return sendErr(res, 400, '名称不能超过 10 个字');
    const groups = rJSON(F_GROUPS, []);
    if (groups.find(x => x.name === name)) return sendErr(res, 400, '名称已存在');
    
    const descData = b.desc || { type: 'markdown', body: '', images: [] };
    const group = { 
      id: newId(), name, creator: me.username, members: [me.username], 
      desc: {
        type: descData.type === 'text' ? 'text' : 'markdown',
        body: String(descData.body || '').trim(),
        images: Array.isArray(descData.images) ? descData.images.filter(u => /^\/uploads\//.test(u)) : []
      },
      messages: [], createdAt: Date.now() 
    };
    groups.push(group); wJSON(F_GROUPS, groups);
    const ret = Object.assign({}, group); delete ret.messages;
    return sendJSON(res, 200, ret);
  }

  if (m === 'GET' && /^\/api\/groups\/[^/]+$/.test(p)) {
    const id = p.split('/')[3];
    const groups = rJSON(F_GROUPS, []);
    const g = groups.find(x => x.id === id);
    if (!g) return sendErr(res, 404, '不存在');
    const isMember = g.members.includes(me.username);
    const ret = Object.assign({}, g);
    delete ret.messages;
    return sendJSON(res, 200, ret);
  }

  if (m === 'PATCH' && /^\/api\/groups\/[^/]+\/desc$/.test(p)) {
    const id = p.split('/')[3];
    const b = await readBody(req);
    const groups = rJSON(F_GROUPS, []);
    const g = groups.find(x => x.id === id);
    if (!g) return sendErr(res, 404, '不存在');
    if (g.creator !== me.username && me.role !== 'super') return sendErr(res, 403, '仅创建人可修改');
    
    let type = b.type === 'text' ? 'text' : 'markdown';
    let body = String(b.body || '').trim();
    let images = [];
    if (type === 'text' && Array.isArray(b.images)) {
      images = b.images.filter(u => typeof u === 'string' && /^\/uploads\/[\w.-]+$/.test(u)).slice(0, 9);
    }
    g.desc = { type, body, images };
    wJSON(F_GROUPS, groups);
    return sendJSON(res, 200, { ok: true });
  }

  if (m === 'DELETE' && /^\/api\/groups\/[^/]+$/.test(p)) {
    const id = p.split('/')[3];
    const groups = rJSON(F_GROUPS, []);
    const idx = groups.findIndex(x => x.id === id);
    if (idx < 0) return sendErr(res, 404, '团体不存在');
    const g = groups[idx];
    if (g.creator !== me.username && me.role !== 'super') return sendErr(res, 403, '仅创建人可注销');
    groups.splice(idx, 1);
    wJSON(F_GROUPS, groups);
    const users = rJSON(F_USERS, []);
    let uc = false;
    users.forEach(u => { if (u.title === g.name) { u.title = ''; uc = true; } });
    if (uc) wJSON(F_USERS, users);
    return sendJSON(res, 200, { ok: true });
  }

  if (m === 'POST' && /^\/api\/groups\/[^/]+\/message$/.test(p)) {
    const id = p.split('/')[3];
    const b = await readBody(req);
    const groups = rJSON(F_GROUPS, []);
    const g = groups.find(x => x.id === id);
    if (!g || !g.members.includes(me.username)) return sendErr(res, 403, '无权限');
    
    g.messages = g.messages || [];
    const msg = {
      id: newId(),
      from: me.username,
      type: b.type === 'image' ? 'image' : 'text',
      content: String(b.content || ''),
      time: Date.now()
    };
    g.messages.push(msg);

    const LIMIT = 15 * 1024 * 1024;
    while (JSON.stringify(g.messages).length > LIMIT && g.messages.length > 0) {
      g.messages.shift();
    }

    wJSON(F_GROUPS, groups);
    return sendJSON(res, 200, { ok: true, msg });
  }

  if (m === 'POST' && /^\/api\/groups\/[^/]+\/message\/[^/]+\/revoke$/.test(p)) {
    const parts = p.split('/');
    const id = parts[3], msgId = parts[5];
    const groups = rJSON(F_GROUPS, []);
    const g = groups.find(x => x.id === id);
    if (!g) return sendErr(res, 404, '不存在');
    
    const msgIdx = g.messages.findIndex(x => x.id === msgId);
    if (msgIdx === -1) return sendErr(res, 404, '消息不存在');
    const msg = g.messages[msgIdx];
    
    if (msg.from !== me.username && g.creator !== me.username && me.role !== 'super') {
      return sendErr(res, 403, '无权撤回');
    }
    
    msg.type = 'text';
    msg.content = '[此消息已撤回]';
    msg.isRevoked = true;
    
    wJSON(F_GROUPS, groups);
    return sendJSON(res, 200, { ok: true });
  }

  if (m === 'POST' && /^\/api\/groups\/[^/]+\/apply$/.test(p)) {
    const id = p.split('/')[3];
    const groups = rJSON(F_GROUPS, []);
    const group = groups.find(x => x.id === id);
    if (!group) return sendErr(res, 404, '不存在');
    if (group.members.includes(me.username)) return sendErr(res, 400, '已经是成员');
    addNotice(group.creator, me.username, 'group_apply', '', '', me.username + ' 申请加入你的组织《' + group.name + '》', { groupId: group.id, groupName: group.name, applicant: me.username });
    return sendJSON(res, 200, { ok: true });
  }

  if (m === 'POST' && /^\/api\/groups\/notices\/[^/]+\/action$/.test(p)) {
    const noticeId = p.split('/')[4];
    const b = await readBody(req);
    const all = rJSON(F_NOTICES, []);
    const notice = all.find(x => x.id === noticeId);
    if (!notice || notice.type !== 'group_apply' || notice.resolved) return sendErr(res, 400, '无效');
    const groups = rJSON(F_GROUPS, []);
    const group = groups.find(x => x.id === notice.groupId);
    if (group && b.action === 'approve') {
      if (!group.members.includes(notice.applicant)) group.members.push(notice.applicant);
      wJSON(F_GROUPS, groups);
    }
    notice.resolved = true; notice.actionText = b.action === 'approve' ? '已通过' : '已拒绝';
    wJSON(F_NOTICES, all);
    addNotice(notice.applicant, me.username, 'group_result', '', '', '你申请加入《' + notice.groupName + '》' + (b.action === 'approve' ? '已通过' : '被拒绝'), {});
    return sendJSON(res, 200, { ok: true });
  }

  // ================== 私信 API ==================
if (m === 'POST' && /^\/api\/messages\/[^/]+\/revoke$/.test(p)) {
    const msgId = p.split('/')[3];
    const msgs = rJSON(F_MESSAGES, []);
    const m = msgs.find(x => x.id === msgId);
    if (!m) return sendErr(res, 404, '消息不存在');
    if (m.from !== me.username) return sendErr(res, 403, '无权撤回');
    m.isRevoked = true;
    m.content = '[此消息已撤回]';
    wJSON(F_MESSAGES, msgs);
    return sendJSON(res, 200, { ok: true });
}

  if (m === 'GET' && /^\/api\/messages\/[^/]+$/.test(p)) {
    const target = decodeURIComponent(p.split('/')[3]);
    const msgs = rJSON(F_MESSAGES, []);
    const chat = msgs.filter(x => (x.from === me.username && x.to === target) || (x.from === target && x.to === me.username));
    return sendJSON(res, 200, chat);
  }

  if (m === 'POST' && /^\/api\/messages\/[^/]+$/.test(p)) {
    const target = decodeURIComponent(p.split('/')[3]);
    if (target === me.username) return sendErr(res, 400, '不能给自己发送私信');
    const b = await readBody(req);
    const type = b.type === 'image' ? 'image' : 'text';
    const content = String(b.content || '').trim();
    if (!content) return sendErr(res, 400, '不能发送空消息');
    const msgs = rJSON(F_MESSAGES, []);
    msgs.push({ id: newId(), from: me.username, to: target, type, content, time: Date.now() });
    wJSON(F_MESSAGES, msgs);
    addNotice(target, me.username, 'dm', '', '', me.username + ' 给你发了一条私信', {});
    return sendJSON(res, 200, { ok: true });
  }

  return sendErr(res, 404, 'Not Found');
}

function askSuperPassword(callback) {
  const users = rJSON(F_USERS, []);
  if (users.find(u => u.role === 'super')) { callback(); return; }
  function create(pwd) {
    const users2 = rJSON(F_USERS, []);
    users2.push({ username: SUPER_USER, password: hashPassword(pwd), role: 'super', createdAt: new Date(2026, 8, 14, 16, 21).getTime(), lastActive: Date.now(), bio: '管理员', avatar: '', region: '', ban: null, verified: [] });
    wJSON(F_USERS, users2); console.log('管理员密码已保存。'); callback();
  }
  const envPwd = process.env.SUPER_PASSWORD;
  if (envPwd) { if (envPwd.length < 6) process.exit(1); create(envPwd); return; }
  if (!process.stdin.isTTY) {
    console.error('首次启动需要设置超级管理员密码。请在 Render 环境变量里添加 SUPER_PASSWORD（至少 6 位）后重启；或先在本地完成初始化并把数据同步到 Turso。');
    process.exit(1);
  }
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  console.log('\n首次启动，设置超级管理员 ' + SUPER_USER + ' 的密码');
  rl.question('密码：', function (pwd) {
    if (!pwd || pwd.length < 6) { rl.close(); process.exit(1); }
    rl.question('再输一次：', function (pwd2) {
      rl.close(); if (pwd !== pwd2) process.exit(1); create(pwd);
    });
  });
}

askSuperPassword(function () {
  migratePasswords();
  migrateVerifyReqs();
  migrateUserIds();
  server.listen(PORT, '0.0.0.0', () => { console.log('服务器已启动：http://0.0.0.0:' + PORT); checkCheckins(); });
});