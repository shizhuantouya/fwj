window.onerror = function (msg) {
  var d = document.createElement('div');
  d.style.cssText = 'position:fixed;left:10px;right:10px;bottom:10px;background:#ef4444;color:#fff;padding:14px;border-radius:10px;font-size:14px;z-index:9999';
  d.textContent = '页面出错：' + msg;
  document.body.appendChild(d);
};

var currentToken = '', currentUser = '', isAdmin = false, allUsers = [], allPosts = [], allNotices = [], filterTag = '', filterKeyword = '', filtered = [], renderedCount = 0, isLoading = false, observer = null, currentPostId = null, detailFromPage = 'homePage', viewingProfile = '', profileFromPage = 'homePage', noticeTab = 'system', pendingReport = null, reportTarget = null, adminKeyword = '', alertCallback = null, manageTarget = '', editorTag = '', GUEST_NAME = '游客', PAGE_SIZE = 6, PRELOAD_PX = 400, pageHistory = ['homePage'], editorMode = 'markdown', mdView = 'edit', textImages = [], allTags = [], verifyPageType = '受信任用户';

function $(id) { return document.getElementById(id); }
function el(tag, cls, text) {
  var e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined && text !== null) e.textContent = text;
  return e;
}
function safeMd(text) {
  text = text || '';
  if (typeof marked === 'undefined') { var d = document.createElement('div'); d.textContent = text; return d.innerHTML.replace(/\n/g, '<br>'); }
  var html = marked.parse(text);
  if (typeof DOMPurify !== 'undefined') { return DOMPurify.sanitize(html, { USE_PROFILES: { html: true } }); }
  var d2 = document.createElement('div'); d2.textContent = text; return d2.innerHTML.replace(/\n/g, '<br>');
}
async function api(method, path, body) {
  var opts = { method: method, headers: {} };
  if (currentToken) opts.headers['Authorization'] = 'Bearer ' + currentToken;
  if (body) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
  var r = await fetch(path, opts);
  var data = {};
  try { data = await r.json(); } catch (e) {}
  if (!r.ok) throw new Error(data.error || '请求失败');
  return data;
}

function showAlert(opts) {
  if (typeof opts === 'string') opts = { message: opts };
  var title = opts.title || '提示', message = opts.message || '', type = opts.type || 'info', icon = opts.icon || (type === 'warn' || type === 'danger' ? '!' : 'i');
  $('alertTitle').textContent = title; $('alertIcon').textContent = icon; $('alertMessage').textContent = message;
  var box = $('alertBox'); box.className = 'modal-box alert-box';
  if (type === 'warn') box.classList.add('warn');
  else if (type === 'danger') box.classList.add('danger');
  alertCallback = (typeof opts.onOk === 'function') ? opts.onOk : null;
  $('alertModal').classList.add('show');
  setTimeout(function () { try { $('alertOk').focus(); } catch (e) {} }, 50);
}
function closeAlert() {
  $('alertModal').classList.remove('show');
  var cb = alertCallback; alertCallback = null;
  if (cb) { try { cb(); } catch (e) {} }
}
if ($('alertOk')) $('alertOk').onclick = closeAlert;
document.addEventListener('keydown', function (e) {
  if (e.key === 'Escape' && $('alertModal').classList.contains('show')) closeAlert();
});

var confirmCallback = null;
function showConfirm(opts) {
  $('confirmTitle').textContent = opts.title || '确认';
  $('confirmIcon').textContent = opts.icon || '?';
  $('confirmMessage').textContent = opts.message || '';
  confirmCallback = (typeof opts.onOk === 'function') ? opts.onOk : null;
  $('confirmModal').classList.add('show');
  setTimeout(function () { try { $('confirmOk').focus(); } catch (e) {} }, 50);
}
function closeConfirm() { $('confirmModal').classList.remove('show'); confirmCallback = null; }
if ($('confirmOk')) $('confirmOk').onclick = function () { $('confirmModal').classList.remove('show'); var cb = confirmCallback; confirmCallback = null; if (cb) { try { cb(); } catch (e) {} } };
if ($('confirmCancel')) $('confirmCancel').onclick = closeConfirm;
if ($('confirmModal')) $('confirmModal').onclick = function (e) { if (e.target === $('confirmModal')) closeConfirm(); };

function getTheme() { try { var t = localStorage.getItem('theme'); if (t === 'dark' || t === 'light') return t; } catch (e) {} return 'light'; }
var ICON_SUN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.9 4.9 1.4 1.4"/><path d="m17.7 17.7 1.4 1.4"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m4.9 19.1 1.4-1.4"/><path d="m17.7 6.3 1.4-1.4"/></svg>';
var ICON_MOON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z"/></svg>';
function applyTheme(theme) {
  if (theme === 'dark') document.documentElement.setAttribute('data-theme', 'dark');
  else document.documentElement.removeAttribute('data-theme');
  var svg = theme === 'dark' ? ICON_SUN : ICON_MOON;
  var btns = document.querySelectorAll('.theme-toggle');
  for (var i = 0; i < btns.length; i++) {
    btns[i].innerHTML = svg; btns[i].setAttribute('title', theme === 'dark' ? '切换到浅色模式' : '切换到深色模式');
  }
}
function toggleTheme() {
  var n = getTheme() === 'dark' ? 'light' : 'dark';
  try { localStorage.setItem('theme', n); } catch (e) {}
  applyTheme(n);
  if (typeof renderMap === 'function') { var _mp = $('mapPage'); if (_mp && _mp.classList.contains('active')) renderMap(); }
}

var detailTimer = null;
function showPage(id, addToHistory) {
  if (addToHistory !== false) { if (pageHistory[pageHistory.length - 1] !== id) pageHistory.push(id); }
  var p = document.querySelectorAll('.page');
  for (var i = 0; i < p.length; i++) p[i].classList.remove('active');
  if ($(id)) $(id).classList.add('active');
  window.scrollTo(0, 0);
  if (addToHistory !== false && !routingSuppressPush) pushRoute(id);
  if (typeof updateSideMenu === 'function') updateSideMenu(id);
  if (detailTimer) { clearInterval(detailTimer); detailTimer = null; }
  if (id === 'detailPage') {
    detailTimer = setInterval(function () {
      var dp = document.getElementById('detailPage');
      if (!dp || !dp.classList.contains('active')) { clearInterval(detailTimer); detailTimer = null; return; }
      var spans = document.querySelectorAll('.detail-cd-span');
      for (var si = 0; si < spans.length; si++) {
        var span = spans[si];
        var due = parseInt(span.getAttribute('data-due'));
        if (due) span.textContent = '（还有 ' + remainTextWithSeconds(due) + '）';
      }
    }, 1000);
  }
}
function goBackPage() {
  if (history.length > 1) history.back();
  else navigateToPath('/main');
}

// ===== 前端路由（真实路径） =====
var routingSuppressPush = false;
function pagePath(id) {
  switch (id) {
    case 'loginPage': return '/login';
    case 'registerPage': return '/register';
    case 'homePage': return '/main';
    case 'communityPage': return '/community';
    case 'createGroupPage': return '/groups/new';
    case 'checkinPage': return '/checkin';
    case 'editorPage': return '/new';
    case 'mapPage': return '/orgs';
    case 'mapAdminPage': return '/orgs/admin';
    case 'noticePage': return '/notifications';
    case 'profilePage': return (viewingProfile && viewingProfile !== currentUser) ? ('/profile/' + encodeURIComponent(viewingProfile)) : '/profile';
    case 'adminPage': return '/admin';
    case 'verifyPage': return '/verify';
    case 'detailPage': return '/post/' + (currentPostId || '');
    case 'institutionDetailPage': return '/orgs/' + (typeof currentInstitutionId !== 'undefined' ? (currentInstitutionId || '') : '');
    case 'groupDetailPage': return '/groups/' + (typeof currentGroupId !== 'undefined' ? (currentGroupId || '') : '');
    case 'editGroupDescPage': return '/groups/' + (typeof editingGroupId !== 'undefined' ? (editingGroupId || '') : '') + '/edit';
    case 'chatPage': return '/chat/' + encodeURIComponent(typeof currentChatUser !== 'undefined' ? (currentChatUser || '') : '');
    default: return null;
  }
}
function pushRoute(id) {
  var path = pagePath(id);
  if (!path) return;
  if (location.pathname === path) return;
  try { history.pushState(null, '', path); } catch (e) {}
}
function resolveRoute(path) {
  path = path || '/';
  if (path.length > 1 && path.charAt(path.length - 1) === '/') path = path.slice(0, -1);
  var m;
  if (path === '/login') return { page: 'loginPage' };
  if (path === '/register') return { page: 'registerPage' };
  if (path === '/main') return { page: 'homePage' };
  if (path === '/community') return { page: 'communityPage' };
  if (path === '/groups') return { page: 'communityPage', tab: 'groups' };
  if (path === '/groups/new') return { page: 'createGroupPage' };
  if (path === '/checkin') return { page: 'checkinPage' };
  if (path === '/new') return { page: 'editorPage' };
  if (path === '/members') return { page: 'communityPage', tab: 'members' };
  if (path === '/orgs') return { page: 'mapPage' };
  if (path === '/orgs/admin') return { page: 'mapAdminPage' };
  if (path === '/notifications') return { page: 'noticePage' };
  if (path === '/profile') return { page: 'profilePage' };
  if (path === '/admin') return { page: 'adminPage' };
  if (path === '/verify') return { page: 'verifyPage' };
  if ((m = path.match(/^\/post\/([^/]+)$/))) return { page: 'detailPage', param: decodeURIComponent(m[1]) };
  if ((m = path.match(/^\/orgs\/([^/]+)$/))) return { page: 'institutionDetailPage', param: decodeURIComponent(m[1]) };
  if ((m = path.match(/^\/groups\/([^/]+)\/edit$/))) return { page: 'editGroupDescPage', param: decodeURIComponent(m[1]) };
  if ((m = path.match(/^\/groups\/([^/]+)$/))) return { page: 'groupDetailPage', param: decodeURIComponent(m[1]) };
  if ((m = path.match(/^\/chat\/([^/]+)$/))) return { page: 'chatPage', param: decodeURIComponent(m[1]) };
  if ((m = path.match(/^\/profile\/([^/]+)$/))) return { page: 'profilePage', param: decodeURIComponent(m[1]) };
  return null;
}
function loadPage(pageId, param, tab) {
  routingSuppressPush = true;
  try {
    switch (pageId) {
      case 'homePage': showPage('homePage'); applyFilter(); break;
      case 'checkinPage': if (typeof renderCheckin === 'function') renderCheckin(); showPage('checkinPage'); break;
      case 'communityPage': showPage('communityPage'); if (typeof switchCommunityTab === 'function') switchCommunityTab(tab || 'members'); break;
      case 'mapPage': showPage('mapPage'); if (typeof renderMap === 'function') setTimeout(renderMap, 100); break;
      case 'noticePage': renderNotices(); showPage('noticePage'); break;
      case 'adminPage': if (typeof renderAdmin === 'function') renderAdmin(); showPage('adminPage'); break;
      case 'verifyPage': if (typeof renderVerifyPage === 'function') renderVerifyPage(); showPage('verifyPage'); break;
      case 'mapAdminPage': if (typeof renderMapAdmin === 'function') renderMapAdmin(); showPage('mapAdminPage'); break;
      case 'editorPage': resetEditor(); showPage('editorPage'); break;
      case 'loginPage': showPage('loginPage'); break;
      case 'registerPage': showPage('registerPage'); break;
      case 'createGroupPage': showPage('createGroupPage'); break;
      case 'detailPage': if (typeof openDetail === 'function' && param) openDetail(param, 'router'); break;
      case 'profilePage': if (param) openUserProfile(param, 'router'); else openUserProfile(currentUser, 'router'); break;
      case 'institutionDetailPage': if (typeof openInstitutionDetail === 'function' && param) openInstitutionDetail(param); break;
      case 'groupDetailPage': if (typeof openGroupDetail === 'function' && param) openGroupDetail(param); break;
      case 'chatPage': if (typeof openChat === 'function' && param) openChat(param); break;
      case 'editGroupDescPage': if (typeof openEditGroupDescPage === 'function' && param) { api('GET', '/api/groups/' + param).then(function (g) { openEditGroupDescPage(g); }).catch(function () { showPage('communityPage'); if (typeof switchCommunityTab === 'function') switchCommunityTab('groups'); }); } break;
      default: showPage('homePage'); applyFilter();
    }
  } finally {
    routingSuppressPush = false;
  }
}
function navigateToPath(path) {
  var r = resolveRoute(path);
  if (!r) { try { history.replaceState(null, '', '/main'); } catch (e) {} loadPage('homePage'); return; }
  loadPage(r.page, r.param, r.tab);
}
window.addEventListener('popstate', function () { navigateToPath(location.pathname); });
function setMsg(elm, text, ok) { elm.textContent = text; elm.className = 'msg' + (ok ? ' ok' : ''); }
function timeText(ts) {
  if (!ts) return '——';
  var d = new Date(ts);
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  var diff = Date.now() - ts;
  if (diff < 0) return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  if (diff < 60000) return '刚刚';
  if (diff < 3600000) return Math.floor(diff / 60000) + ' 分钟前';
  if (diff < 86400000) return Math.floor(diff / 3600000) + ' 小时前';
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}
function fullTime(ts) {
  if (!ts) return '——';
  var d = new Date(ts);
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}
function remainText(until) {
  if (!until || isNaN(until)) return '——';
  var diff = until - Date.now();
  if (diff <= 0) return '已过期';
  var h = Math.floor(diff / 3600000), m = Math.floor((diff % 3600000) / 60000);
  if (h >= 24) return Math.floor(h / 24) + ' 天 ' + (h % 24) + ' 小时';
  if (h > 0) return h + ' 小时 ' + m + ' 分钟';
  return m + ' 分钟';
}
function remainTextWithSeconds(until) {
  if (!until || isNaN(until)) return '——';
  var diff = until - Date.now();
  if (diff <= 0) return '已过期';
  var sec = Math.floor(diff / 1000), day = Math.floor(sec / 86400), hr = Math.floor((sec % 86400) / 3600), min = Math.floor((sec % 3600) / 60), sc = sec % 60, text = '';
  if (day > 0) text += day + '天';
  if (hr > 0) text += hr + '时';
  text += min + '分' + sc + '秒';
  return text;
}
function isSuperUser(username) {
  var u = allUsers.find(function (x) { return x.username === username; });
  return !!(u && u.role === 'super');
}
function roleText(username) {
  if (isSuperUser(username)) return '超级管理员';
  if (username === '系统') return '系统';
  if (username === GUEST_NAME) return '游客';
  var u = allUsers.find(function (x) { return x.username === username; });
  if (u && u.role === 'admin') return '管理员';
  return '普通用户';
}
function roleClass(username) {
  if (isSuperUser(username)) return 'admin';
  if (username === '系统') return 'system';
  if (username === GUEST_NAME) return 'guest';
  var u = allUsers.find(function (x) { return x.username === username; });
  if (u && u.role === 'admin') return 'admin';
  return 'user';
}
function isAdminRole(username) {
  if (isSuperUser(username)) return true;
  var u = allUsers.find(function (x) { return x.username === username; });
  return !!(u && u.role === 'admin');
}
function isNormalAdmin(username) {
  if (isSuperUser(username)) return false;
  var u = allUsers.find(function (x) { return x.username === username; });
  return !!(u && u.role === 'admin');
}
function getUserObj(username) {
  if (username === GUEST_NAME) return { username: GUEST_NAME, bio: '我是一位路过的游客', avatar: '', region: '', createdAt: 0, lastActive: 0, verified: [], verifyStatus: '' };
  if (username === '系统') return { username: '系统', bio: '', avatar: '', region: '', createdAt: 0, lastActive: 0, verified: [], verifyStatus: '' };
  return allUsers.find(function (x) { return x.username === username; }) || { username: username, bio: '', avatar: '', region: '', createdAt: 0, lastActive: 0, verified: [], verifyStatus: '' };
}
function countPostsBy(username) { var n = 0; for (var i = 0; i < allPosts.length; i++) if (allPosts[i].author === username) n++; return n; }
function authorClass(name) { var cls = 'post-author'; if (name === GUEST_NAME) cls += ' guest'; if (isAdminRole(name)) cls += ' admin'; return cls; }
function authorDisplayName(name) { var u = getUserObj(name); if (u && u.deleted) return '账号已注销'; return name; }
function isDeletedUser(name) { var u = getUserObj(name); return !!(u && u.deleted); }
function isTrustedUser(name) { var u = getUserObj(name); return !!(u && u.trusted && !u.deleted); }
function trustedBadge(name) {
  if (!isTrustedUser(name)) return null;
  var b = el('span', 'trusted-badge');
  b.setAttribute('title', '受信任用户');
  b.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="m8.5 12.5 2.5 2.5 5-5.5"/></svg>';
  return b;
}
function visBadge(post) {
  var v = post && post.visibility;
  if (v === 'trusted') return el('span', 'vis-badge', '受信任可见');
  if (v === 'volunteer') return el('span', 'vis-badge', '志愿者可见');
  return null;
}
function applyAvatar(targetEl, username) {
  var p = getUserObj(username);
  var avatar = p ? p.avatar : '';
  if (avatar) { targetEl.style.backgroundImage = 'url(' + avatar + ')'; targetEl.textContent = ''; }
  else { targetEl.style.backgroundImage = ''; targetEl.textContent = username ? username.charAt(0) : '?'; }
}
function inlineAvatar(username) { var av = el('span', 'inline-avatar'); applyAvatar(av, username); return av; }
function postInstitutionsOf(post) { if (!post) return []; if (Array.isArray(post.institutions)) return post.institutions; if (post.institution) return [post.institution]; return []; }
function vreqInstitutionsOf(req) { if (!req) return []; if (Array.isArray(req.institutions)) return req.institutions.filter(function (x) { return x && x.name; }); if (req.institution) return [{ name: req.institution, public: true }]; return []; }
function makeNameClickable(nameEl, username, fromPage) {
  if (isDeletedUser(username)) { nameEl.setAttribute('title', '账号已注销'); return nameEl; }
  nameEl.classList.add('name-link');
  nameEl.setAttribute('title', '查看 ' + username + ' 的主页');
  nameEl.onclick = function (e) { e.stopPropagation(); e.preventDefault(); openUserProfile(username, fromPage); };
  return nameEl;
}
async function openUserProfile(username, fromPage) {
  viewingProfile = username; profileFromPage = fromPage || 'homePage'; await renderProfile(username); showPage('profilePage'); updateNoticeBadge();
}
function copyText(text, btn) {
  function done() { if (!btn) return; var o = btn.textContent; btn.textContent = '已复制'; btn.disabled = true; setTimeout(function () { btn.textContent = o; btn.disabled = false; }, 1200); }
  function fb() { var ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;left:-9999px'; document.body.appendChild(ta); ta.select(); try { if (document.execCommand('copy')) done(); } catch (e) {} document.body.removeChild(ta); }
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fb);
  else fb();
}
function debounce(fn, wait) {
  var t = null;
  return function () { var self = this, args = arguments; if (t) clearTimeout(t); t = setTimeout(function () { fn.apply(self, args); }, wait); };
}
function canReportPost(post) {
  if (!currentUser) return false;
  if (post.author === currentUser || isSuperUser(post.author) || post.author === '系统' || post.author === GUEST_NAME || isSuperUser(currentUser)) return false;
  if (isNormalAdmin(currentUser)) return !isAdminRole(post.author);
  return true;
}
function canDeletePost(post) {
  if (isSuperUser(currentUser)) return true;
  if (post.tag === '系统' && post.refPostId) return false;
  if (isSuperUser(post.author) || post.author === '系统') return false;
  if (currentUser === post.author) return true;
  if (isNormalAdmin(currentUser) && !isAdminRole(post.author)) return true;
  return false;
}
function canDeleteComment(c) {
  if (isSuperUser(currentUser)) return true;
  if (c.author === currentUser) return true;
  if (isNormalAdmin(currentUser) && !isAdminRole(c.author)) return true;
  return false;
}
function canPinComment(pid) {
  if (isSuperUser(currentUser)) return true;
  var p = allPosts.find(function (x) { return x.id === pid; });
  if (p && p.author === currentUser) return true;
  if (isAdminRole(currentUser)) return true;
  return false;
}

async function refreshUsers() { try { allUsers = await api('GET', '/api/users'); } catch (e) { console.warn('加载用户失败', e); } }
async function refreshPosts() { try { allPosts = await api('GET', '/api/posts'); } catch (e) { console.warn('加载帖子失败', e); } }
async function refreshNotices() { try { allNotices = await api('GET', '/api/notices'); } catch (e) { console.warn('加载通知失败', e); } }
async function refreshTags() { try { allTags = await api('GET', '/api/tags'); if (!Array.isArray(allTags)) allTags = []; } catch (e) { console.warn('加载类型失败', e); allTags = []; } }
function renderFilterTabs() {
  var ft = $('filterTabs'); if (!ft) return;
  ft.innerHTML = '';
  var tabs = [{ tag: '', label: '全部' }];
  for (var i = 0; i < allTags.length; i++) tabs.push({ tag: allTags[i], label: allTags[i] });
  tabs.push({ tag: '系统', label: '系统' });
  for (var j = 0; j < tabs.length; j++) {
    var b = el('button', 'filter-tab', tabs[j].label); b.type = 'button'; b.setAttribute('data-tag', tabs[j].tag);
    if (tabs[j].tag === filterTag) b.classList.add('active');
    ft.appendChild(b);
  }
}
function renderTagPicker() {
  var tp = $('tagPicker'); if (!tp) return;
  tp.innerHTML = '';
  for (var i = 0; i < allTags.length; i++) {
    var b = el('button', 'tag-option', allTags[i]); b.type = 'button'; b.setAttribute('data-tag', allTags[i]);
    tp.appendChild(b);
  }
}

function updateNoticeBadge() {
  var count = 0; for (var i = 0; i < allNotices.length; i++) if (!allNotices[i].read) count++;
  var badges = document.querySelectorAll('.notice-badge');
  for (var j = 0; j < badges.length; j++) {
    var b = badges[j]; if (count === 0) { b.style.display = 'none'; b.textContent = ''; } else { b.style.display = 'inline-flex'; b.textContent = count > 99 ? '99+' : String(count); }
  }
  var sys = 0, com = 0;
  for (var k = 0; k < allNotices.length; k++) {
    var n = allNotices[k]; if (n.read) continue;
    if (['report','report_result','warn','ban','admin_change','map_submit','map_result','verify_submit','verify_result','verify_revoke','group_apply','group_result'].indexOf(n.type) !== -1) sys++;
    else if (['post_comment','reply','dm','mention'].indexOf(n.type) !== -1) com++;
  }
  var sd = document.getElementById('noticeTabDot_system'); if (sd) sd.style.display = sys > 0 ? 'inline-block' : 'none';
  var cd = document.getElementById('noticeTabDot_community'); if (cd) cd.style.display = com > 0 ? 'inline-block' : 'none';
}
function buildImageGrid(images) {
  var grid = el('div', 'post-image-grid'); var n = images.length;
  if (n === 1) grid.classList.add('single'); else if (n === 2) grid.classList.add('two'); else if (n === 4) grid.classList.add('four');
  images.forEach(function (url) { var img = document.createElement('img'); img.src = url; img.alt = ''; img.loading = 'lazy'; img.onclick = function (e) { e.stopPropagation(); openImageViewer(url); }; grid.appendChild(img); });
  return grid;
}
function openImageViewer(url) {
  var mask = el('div', 'img-viewer'); var img = document.createElement('img'); img.src = url; mask.appendChild(img); mask.onclick = function () { if (mask.parentNode) mask.parentNode.removeChild(mask); }; document.body.appendChild(mask);
}

function buildCard(post) {
  var card = el('div', 'post'); card.appendChild(el('div', 'post-title', post.title));
  var meta = el('div', 'post-meta'); meta.appendChild(inlineAvatar(post.author)); var a = el('span', authorClass(post.author), authorDisplayName(post.author)); makeNameClickable(a, post.author, 'homePage'); meta.appendChild(a); var tb = trustedBadge(post.author); if (tb) meta.appendChild(tb);
  var userObj = getUserObj(post.author); if (userObj && userObj.title) meta.appendChild(el('span', 'user-title-badge', userObj.title)); var vTags = renderVerifyTags(userObj); for (var v = 0; v < vTags.length; v++) meta.appendChild(vTags[v]);
  var badge = el('span', 'tag-badge', post.tag); badge.setAttribute('data-tag', post.tag); meta.appendChild(badge);
  if (post.pinned) meta.appendChild(el('span', 'pinned-badge', '置顶'));
  var vb = visBadge(post); if (vb) meta.appendChild(vb);
  meta.appendChild(el('span', null, '· ' + timeText(post.time))); card.appendChild(meta);
  var bodyText = post.body;
  if (post.contentType === 'text') { if (bodyText) card.appendChild(el('div', 'post-body', bodyText)); if (post.images && post.images.length) card.appendChild(buildImageGrid(post.images)); } else {
    if (typeof marked !== 'undefined') { var bodyDiv = el('div', 'post-body markdown-body'); bodyDiv.style.webkitLineClamp = '3'; bodyDiv.innerHTML = safeMd(bodyText); card.appendChild(bodyDiv); } else { card.appendChild(el('div', 'post-body', bodyText)); }
  }
  var footer = el('div', 'post-footer'); var n = (post.comments || []).length; footer.appendChild(el('div', 'post-stats', n > 0 ? n + ' 条评论' : '暂无评论'));
  var actions = el('div', 'post-actions');
  if (canReportPost(post)) { var rb = el('button', 'post-mini-btn', '举报'); rb.type = 'button'; rb.onclick = function (e) { e.stopPropagation(); openReportModal(post); }; actions.appendChild(rb); }
  if (canDeletePost(post)) { var del = el('button', 'post-mini-btn danger', '删除'); del.type = 'button'; del.onclick = async function (e) { e.stopPropagation(); if (post.tag === '打卡器' && !isSuperUser(currentUser) && !isNormalAdmin(currentUser)) { var pwd = prompt('请输入取消口令以删除该打卡器：'); if (!pwd) return; try { await api('DELETE', '/api/posts/' + post.id, { password: pwd }); await refreshPosts(); applyFilter(); } catch (err) { showAlert({ title: '删除失败', message: err.message, type: 'warn' }); } } else { try { await api('DELETE', '/api/posts/' + post.id); await refreshPosts(); applyFilter(); } catch (err) { showAlert({ title: '删除失败', message: err.message, type: 'warn' }); } } }; actions.appendChild(del); }
  footer.appendChild(actions); card.appendChild(footer); card.onclick = function () { openDetail(post.id, 'homePage'); }; return card;
}

function applyFilter() {
  var kw = filterKeyword.trim().toLowerCase();
  filtered = allPosts.filter(function (p) { if (p.tag === '打卡器') return false; if (filterTag && p.tag !== filterTag) return false; if (kw && p.title.toLowerCase().indexOf(kw) === -1) return false; if (homeInstitution && postInstitutionsOf(p).indexOf(homeInstitution) === -1) return false; return true; });
  renderedCount = 0; $('postList').innerHTML = '';
  if (filtered.length === 0) { var empty = el('div', 'empty-post'); empty.textContent = '暂无帖子'; $('postList').appendChild(empty); $('listEnd').textContent = ''; return; }
  loadMore();
}
function loadMore() { if (isLoading) return; if (renderedCount >= filtered.length) return; isLoading = true; var frag = document.createDocumentFragment(); var end = Math.min(renderedCount + PAGE_SIZE, filtered.length); for (var i = renderedCount; i < end; i++) frag.appendChild(buildCard(filtered[i])); $('postList').appendChild(frag); renderedCount = end; isLoading = false; updateEnd(); fillViewport(); }
function updateEnd() { var e = $('listEnd'); if (renderedCount >= filtered.length) e.textContent = filtered.length === 0 ? '' : '—— 全部加载完毕 ——'; else e.textContent = '加载中...'; }
function fillViewport() { if (renderedCount >= filtered.length) return; var r = $('listEnd').getBoundingClientRect(); if (r.top < window.innerHeight + PRELOAD_PX) loadMore(); }
function setupObserver() { if (observer) observer.disconnect(); if (!('IntersectionObserver' in window)) { window.addEventListener('scroll', onScroll); return; } observer = new IntersectionObserver(function (entries) { if (entries[0].isIntersecting) loadMore(); }, { rootMargin: PRELOAD_PX + 'px 0px' }); observer.observe($('listEnd')); }
function onScroll() { var r = $('listEnd').getBoundingClientRect(); if (r.top < window.innerHeight + PRELOAD_PX) loadMore(); }

function openDetail(postId, fromPage) { var post = allPosts.find(function (x) { return x.id === postId; }); if (!post) return; currentPostId = postId; detailFromPage = fromPage || 'homePage'; renderDetail(post); showPage('detailPage'); }
function buildCommentTree(flat) { var map = {}, roots = []; for (var i = 0; i < flat.length; i++) map[flat[i].id] = { id: flat[i].id, author: flat[i].author, text: flat[i].text, time: flat[i].time, parentId: flat[i].parentId || null, pinned: !!flat[i].pinned, children: [] }; for (var j = 0; j < flat.length; j++) { var c = flat[j]; if (c.parentId && map[c.parentId]) map[c.parentId].children.push(map[c.id]); else roots.push(map[c.id]); } return roots; }

function renderDetail(post) {
  var content = $('detailContent'); content.innerHTML = ''; var card = el('div', 'detail-post'); card.appendChild(el('h2', 'detail-title', post.title));
  var meta = el('div', 'post-meta'); meta.appendChild(inlineAvatar(post.author)); var a = el('span', authorClass(post.author), authorDisplayName(post.author)); makeNameClickable(a, post.author, 'detailPage'); meta.appendChild(a); var tb = trustedBadge(post.author); if (tb) meta.appendChild(tb);
  var userObj = getUserObj(post.author); if (userObj && userObj.title) meta.appendChild(el('span', 'user-title-badge', userObj.title)); var vTags = renderVerifyTags(userObj); for (var v = 0; v < vTags.length; v++) meta.appendChild(vTags[v]);
  var badge = el('span', 'tag-badge', post.tag); badge.setAttribute('data-tag', post.tag); meta.appendChild(badge);
  var vb = visBadge(post); if (vb) meta.appendChild(vb);
  meta.appendChild(el('span', null, '· ' + timeText(post.time))); card.appendChild(meta);
  if (post.tag === '打卡器' && post.checkin) {
    var ci = post.checkin; var info = el('div', 'report-info');
    info.appendChild(makeInfoRow('打卡间隔', ci.intervalMinutes + ' 分钟')); info.appendChild(makeInfoRow('发起原因', ci.reason)); info.appendChild(makeInfoRow('状态', ci.status === 'active' ? (ci.nextDueAt && Date.now() >= ci.nextDueAt ? '已超时' : '进行中') : ci.status === 'cancelled' ? '已取消' : '已中断'));
    if (ci.status === 'active') {
      info.appendChild(makeInfoRow('上次打卡', fullTime(ci.lastCheckinAt)));
      var dueRow = el('div', 'row'); dueRow.appendChild(el('div', 'k', '下次到期')); var dueVal = el('div', 'v');
      dueVal.appendChild(document.createTextNode(fullTime(ci.nextDueAt) + ' ')); var dueSpan = el('span', 'detail-cd-span', '（还有 ' + remainTextWithSeconds(ci.nextDueAt) + '）'); dueSpan.setAttribute('data-due', ci.nextDueAt); dueVal.appendChild(dueSpan); dueRow.appendChild(dueVal); info.appendChild(dueRow);
    }
    card.appendChild(info);
    if (ci.status === 'interrupted') { var alertPost = allPosts.find(function(p) { return p.tag === '系统' && p.refPostId === post.id; }); if (alertPost) { var alertJumpBtn = el('button', 'btn-publish', '查看对应的断联警报帖'); alertJumpBtn.style.width = '100%'; alertJumpBtn.style.marginTop = '16px'; alertJumpBtn.onclick = function() { openDetail(alertPost.id, 'detailPage'); }; card.appendChild(alertJumpBtn); } }
  } else {
    var postInsts = postInstitutionsOf(post); if (postInsts.length) { var instRow = el('div', 'report-info'); instRow.style.marginBottom = '12px'; var ir = el('div', 'row'); ir.appendChild(el('div', 'k', '关联机构')); var iv = el('div', 'v hl'); postInsts.forEach(function (iname) { var ilink = el('button', 'inst-link', iname); ilink.type = 'button'; ilink.onclick = function () { goToInstitution(iname); }; iv.appendChild(ilink); iv.appendChild(document.createTextNode(' ')); }); ir.appendChild(iv); instRow.appendChild(ir); card.appendChild(instRow); }
    if (post.contentType === 'text') { if (post.body) card.appendChild(el('div', 'detail-body', post.body)); if (post.images && post.images.length) card.appendChild(buildImageGrid(post.images)); } else {
      if (typeof marked !== 'undefined') { var bodyDiv = el('div', 'detail-body markdown-body'); bodyDiv.innerHTML = safeMd(post.body); card.appendChild(bodyDiv); } else { card.appendChild(el('div', 'detail-body', post.body)); }
    }
    if (post.tag === '系统' && post.refPostId) { var origPost = allPosts.find(function(p) { return p.id === post.refPostId; }); if (origPost) { var origJumpBtn = el('button', 'btn-publish', '查看原打卡器'); origJumpBtn.style.width = '100%'; origJumpBtn.style.marginTop = '16px'; origJumpBtn.style.background = 'var(--card)'; origJumpBtn.style.color = 'var(--primary)'; origJumpBtn.style.border = '1px solid var(--primary)'; origJumpBtn.onclick = function() { openDetail(origPost.id, 'detailPage'); }; card.appendChild(origJumpBtn); } else { var backToCheckin = el('button', 'btn-publish', '该打卡器已被删除，前往打卡器页'); backToCheckin.style.width = '100%'; backToCheckin.style.marginTop = '16px'; backToCheckin.style.background = 'var(--card)'; backToCheckin.style.color = 'var(--primary)'; backToCheckin.style.border = '1px solid var(--primary)'; backToCheckin.onclick = function() { showPage('checkinPage'); if (typeof renderCheckin === 'function') renderCheckin(); }; card.appendChild(backToCheckin); } }
  }
  var dFooter = el('div', 'detail-footer');
  if (isAdminRole(currentUser)) { var pinBtn = el('button', 'post-mini-btn', post.pinned ? '取消置顶' : '置顶'); pinBtn.type = 'button'; pinBtn.onclick = async function (e) { e.stopPropagation(); try { await api('POST', '/api/posts/' + post.id + '/pin'); await refreshPosts(); openDetail(post.id, detailFromPage); } catch (err) { showAlert({ title: '操作失败', message: err.message, type: 'warn' }); } }; dFooter.appendChild(pinBtn); }
  if (canReportPost(post)) { var rb = el('button', 'post-mini-btn', '举报'); rb.type = 'button'; rb.onclick = function () { openReportModal(post); }; dFooter.appendChild(rb); }
  if (post.tag === '打卡器' && post.checkin && post.checkin.status === 'active') {
    var panel = el('div', 'checkin-panel'); var _due = post.checkin.nextDueAt; var _overdue = _due && Date.now() >= _due;
    var statusLine = el('div', 'checkin-status-line');
    if (_overdue) { statusLine.textContent = '已超时'; } else { statusLine.appendChild(document.createTextNode('下次刷新时间：' + fullTime(_due) + ' ')); var _cdSpan = el('span', 'detail-cd-span', '（还有 ' + remainTextWithSeconds(_due) + '）'); _cdSpan.setAttribute('data-due', _due); statusLine.appendChild(_cdSpan); }
    panel.appendChild(statusLine);
    if (post.author === currentUser) { if (!_overdue) { var ckBtn = el('button', 'checkin-card-btn', '立即打卡'); ckBtn.type = 'button'; ckBtn.onclick = async function () { ckBtn.disabled = true; ckBtn.textContent = '打卡中...'; try { await api('POST', '/api/posts/' + post.id + '/checkin'); await refreshPosts(); openDetail(post.id, detailFromPage); } catch (err) { showAlert({ title: '打卡失败', message: err.message, type: 'warn' }); ckBtn.disabled = false; ckBtn.textContent = '立即打卡'; } }; panel.appendChild(ckBtn); } var xb = el('button', 'checkin-cancel-link', '取消打卡'); xb.type = 'button'; xb.onclick = function () { if (typeof openCancelCheckinModal === 'function') openCancelCheckinModal(post); }; panel.appendChild(xb); }
    card.appendChild(panel);
  }
  if (canDeletePost(post)) {
    var del = el('button', 'post-mini-btn danger', '删除帖子'); del.type = 'button'; del.onclick = async function () {
      if (post.tag === '打卡器' && !isSuperUser(currentUser) && !isNormalAdmin(currentUser)) { var pwd = prompt('请输入取消口令以删除该打卡器：'); if (!pwd) return; try { await api('DELETE', '/api/posts/' + post.id, { password: pwd }); await refreshPosts(); showPage('checkinPage'); if (typeof renderCheckin === 'function') renderCheckin(); } catch (err) { showAlert({ title: '删除失败', message: err.message, type: 'warn' }); } } else {
        try { await api('DELETE', '/api/posts/' + post.id); await refreshPosts(); if (post.tag === '打卡器') { showPage('checkinPage'); if (typeof renderCheckin === 'function') renderCheckin(); } else { showPage('homePage'); applyFilter(); } } catch (err) { showAlert({ title: '删除失败', message: err.message, type: 'warn' }); }
      }
    }; dFooter.appendChild(del);
  }
  card.appendChild(dFooter); content.appendChild(card);
  var flat = post.comments || []; var section = el('div', 'comment-section'); section.appendChild(el('h3', 'comment-title', '评论 (' + flat.length + ')'));
  if (post.verifyPost && !post.verifyRevoked) { section.appendChild(el('div', 'verify-note', '本帖为亲历认证帖')); }
  var form = el('div', 'comment-form'); var ta = document.createElement('textarea'); ta.id = 'mainCommentInput'; ta.placeholder = '输入文字'; form.appendChild(ta); attachMention(ta); var footer = el('div', 'comment-form-footer'); var sb = el('button', 'btn-publish-sm', '发表评论'); sb.type = 'button'; sb.onclick = function () { var t = ta.value.trim(); if (!t) return; submitComment(post.id, t, null); }; footer.appendChild(sb); form.appendChild(footer); section.appendChild(form); var listWrap = el('div', 'comment-list');
  if (flat.length === 0) listWrap.appendChild(el('div', 'empty-comment', '本帖暂无评论')); else { var tree = buildCommentTree(flat); tree.sort(function (a, b) { if (a.pinned && !b.pinned) return -1; if (!a.pinned && b.pinned) return 1; return 0; }); for (var k = 0; k < tree.length; k++) listWrap.appendChild(renderCommentNode(post.id, tree[k])); }
  section.appendChild(listWrap); content.appendChild(section);
}

function renderMentionText(text) {
  var wrap = el('div', 'comment-text');
  var re = /(@[\u4e00-\u9fa5A-Za-z0-9_]{1,30})/g;
  var last = 0, m;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) wrap.appendChild(document.createTextNode(text.slice(last, m.index)));
    (function (name) {
      var link = el('span', 'mention-link', '@' + name);
      link.onclick = function () { openUserProfile(name, 'detailPage'); };
      wrap.appendChild(link);
    })(m[0].slice(1));
    last = m.index + m[0].length;
  }
  if (last < text.length) wrap.appendChild(document.createTextNode(text.slice(last)));
  return wrap;
}
function renderCommentNode(pid, c) {
  var wrap = el('div', 'comment'); wrap.setAttribute('data-cid', c.id); if (c.pinned) wrap.classList.add('pinned'); var head = el('div', 'comment-head'); var ac = 'comment-author'; if (c.author === GUEST_NAME) ac += ' guest'; if (isAdminRole(c.author)) ac += ' admin'; var a = el('span', ac, authorDisplayName(c.author)); head.appendChild(inlineAvatar(c.author)); makeNameClickable(a, c.author, 'detailPage'); head.appendChild(a); var tbc = trustedBadge(c.author); if (tbc) head.appendChild(tbc); var cObj = getUserObj(c.author); if (cObj && cObj.title) head.appendChild(el('span', 'user-title-badge', cObj.title)); if (c.pinned) head.appendChild(el('span', 'pinned-badge', '置顶')); head.appendChild(el('span', 'comment-time', timeText(c.time))); wrap.appendChild(head); wrap.appendChild(renderMentionText(c.text)); var actions = el('div', 'comment-actions'); var rb = el('button', 'reply-btn', '回复'); rb.type = 'button'; rb.onclick = function (e) { e.stopPropagation(); toggleReplyBox(wrap, c.id, c.author); }; actions.appendChild(rb);
  if (canPinComment(pid)) { var pinBtn = el('button', 'reply-btn', c.pinned ? '取消置顶' : '置顶'); pinBtn.type = 'button'; pinBtn.onclick = async function (e) { e.stopPropagation(); try { await api('POST', '/api/posts/' + pid + '/comments/' + c.id + '/pin'); await refreshPosts(); openDetail(pid, detailFromPage); } catch (err) { showAlert({ title: '操作失败', message: err.message, type: 'warn' }); } }; actions.appendChild(pinBtn); }
  if (canDeleteComment(c)) { var db = el('button', 'reply-btn del', '删除'); db.type = 'button'; db.onclick = async function (e) { e.stopPropagation(); try { await api('DELETE', '/api/posts/' + pid + '/comments/' + c.id); await refreshPosts(); openDetail(pid, detailFromPage); } catch (err) { showAlert({ title: '删除失败', message: err.message, type: 'warn' }); } }; actions.appendChild(db); }
  wrap.appendChild(actions);
  if (c.children && c.children.length > 0) { var rw = el('div', 'comment-replies'); for (var i = 0; i < c.children.length; i++) rw.appendChild(renderCommentNode(pid, c.children[i])); wrap.appendChild(rw); }
  return wrap;
}
function toggleReplyBox(commentEl, cid, author) { var ex = document.querySelector('.inline-reply'); if (ex) { var f = ex.getAttribute('data-for'); ex.remove(); if (f === cid) return; } var box = el('div', 'inline-reply'); box.setAttribute('data-for', cid); var ta = document.createElement('textarea'); ta.placeholder = '回复 @' + author + ' ...'; box.appendChild(ta); attachMention(ta); var btns = el('div', 'inline-reply-btns'); var c = el('button', 'btn-cancel-sm', '取消'); c.type = 'button'; c.onclick = function (e) { e.stopPropagation(); box.remove(); }; btns.appendChild(c); var s = el('button', 'btn-send-sm', '回复'); s.type = 'button'; s.onclick = function (e) { e.stopPropagation(); var t = ta.value.trim(); if (!t) return; submitComment(currentPostId, t, cid); box.remove(); }; btns.appendChild(s); box.appendChild(btns); commentEl.appendChild(box); setTimeout(function () { ta.focus(); }, 30); }
async function submitComment(pid, text, parentCid) { try { await api('POST', '/api/posts/' + pid + '/comments', { text: text, parentId: parentCid }); await refreshPosts(); openDetail(pid, detailFromPage); } catch (err) { showAlert({ title: '无法评论', message: err.message, type: 'warn' }); } }

function makeInfoRow(k, v, hl) { var r = el('div', 'row'); r.appendChild(el('div', 'k', k)); r.appendChild(el('div', 'v' + (hl ? ' hl' : ''), v)); return r; }
function openReportModal(post) { if (!canReportPost(post)) { showAlert({ title: '无法举报', message: '你没有权限举报该帖子', type: 'warn' }); return; } reportTarget = post; var info = $('reportInfo'); info.innerHTML = ''; info.appendChild(makeInfoRow('被举报帖子', post.title, true)); info.appendChild(makeInfoRow('帖子作者', post.author + '（' + roleText(post.author) + '）', false)); info.appendChild(makeInfoRow('举报人', currentUser, false)); $('reportReason').value = ''; $('reportCount').textContent = '0'; $('reportModal').classList.add('show'); setTimeout(function () { $('reportReason').focus(); }, 50); }
function closeReportModal() { $('reportModal').classList.remove('show'); reportTarget = null; }
$('reportReason').oninput = function () { $('reportCount').textContent = this.value.length; }; $('reportCancel').onclick = closeReportModal; $('reportModal').onclick = function (e) { if (e.target === $('reportModal')) closeReportModal(); };
$('reportSubmit').onclick = async function () { if (!reportTarget) return; var reason = $('reportReason').value.trim(); if (!reason) { showAlert({ title: '提示', message: '请填写举报原因', type: 'warn' }); return; } try { await api('POST', '/api/reports', { postId: reportTarget.id, reason: reason }); closeReportModal(); showAlert({ title: '举报已提交', message: '', type: 'info' }); } catch (err) { showAlert({ title: '举报失败', message: err.message, type: 'warn' }); } };

function buildMaterialBlock(label, material) { var wrap = el('div', 'material-block'); wrap.appendChild(el('div', 'material-block-title', label)); var m = material; if (typeof m === 'string') m = { type: 'markdown', body: m, images: [] }; if (!m) m = { type: 'markdown', body: '', images: [] }; var body = m.body || ''; var images = Array.isArray(m.images) ? m.images : []; var type = m.type === 'text' ? 'text' : 'markdown'; if (body) { if (type === 'markdown') { var md = el('div', 'markdown-body material-block-body'); md.innerHTML = safeMd(body); wrap.appendChild(md); } else { var txt = el('div', 'material-block-body'); txt.style.whiteSpace = 'pre-wrap'; txt.textContent = body; wrap.appendChild(txt); } } if (type === 'text' && images.length) { wrap.appendChild(buildImageGrid(images)); } if (!body && images.length === 0) { wrap.appendChild(el('div', 'material-block-body', '（未填写）')); } return wrap; }

var noticeKeyword = '';

function renderNotices() {
  var list = $('noticeList'); list.innerHTML = ''; var mine = allNotices.slice();
  if (noticeTab === 'system') mine = mine.filter(function (n) { return ['report','report_result','warn','ban','admin_change','map_submit','map_result','verify_submit','verify_result','verify_revoke','group_apply','group_result'].indexOf(n.type) !== -1; });
  else mine = mine.filter(function (n) { return ['post_comment','reply','dm','mention'].indexOf(n.type) !== -1; });
  var nkw = noticeKeyword.trim().toLowerCase();
  if (nkw) { mine = mine.filter(function (n) { var hay = ((n.fromUser || '') + ' ' + (n.postTitle || '') + ' ' + (n.text || '') + ' ' + (n.actionText || '')).toLowerCase(); return hay.indexOf(nkw) !== -1; }); }
  if (mine.length === 0) { list.appendChild(el('div', 'empty-comment', noticeTab === 'system' ? '暂无系统通知' : '暂无社区通知')); return; }
  for (var j = 0; j < mine.length; j++) {
    (function (n) {
      var cls = 'notice-item'; if (!n.read) cls += ' unread'; if (n.type === 'report') { cls += ' report'; if (n.resolved) cls += ' resolved'; } if (n.type === 'map_submit') { cls += ' map-submit'; if (n.resolved) cls += ' resolved'; } if (n.type === 'verify_submit') { cls += ' verify-submit'; if (n.resolved) cls += ' resolved'; }
      var item = el('div', cls); if (!n.read) item.appendChild(el('span', 'notice-dot')); var text = '';
      if (n.type === 'post_comment') text = n.fromUser + ' 评论了你的帖子《' + n.postTitle + '》'; else if (n.type === 'reply') text = n.fromUser + ' 回复了你的评论';
      else if (n.type === 'report') { item.appendChild(el('div', 'notice-text', '')); var nt = item.lastChild; nt.appendChild(el('span', 'warn', '举报')); nt.appendChild(document.createTextNode(' ' + n.fromUser + ' 举报了 ')); nt.appendChild(el('b', null, n.postAuthor || '')); nt.appendChild(document.createTextNode(' 的帖子《' + n.postTitle + '》')); if (n.resolved) nt.appendChild(document.createTextNode('（已处理：' + (n.actionText || '') + '）')); }
      else if (n.type === 'map_submit') {
        item.appendChild(el('div', 'notice-text', '')); var nt2 = item.lastChild; nt2.appendChild(el('span', 'warn', '地图提交')); nt2.appendChild(document.createTextNode(' ' + (n.submitter || n.fromUser) + ' 提交了一条地图条目'));
        var nameEl = el('div', 'notice-text', ''); nameEl.style.marginTop = '6px'; nameEl.appendChild(el('b', null, n.submitName || '（无名称）')); item.appendChild(nameEl);
        if (n.submitInfo) { var infoEl = el('div', 'map-submit-body', n.submitInfo); item.appendChild(infoEl); }
        var meta = el('div', 'notice-preview'); meta.textContent = '状态：' + (n.cancelled ? '已注销' : '现存'); if (n.resolved) meta.textContent += ' · 处理结果：' + (n.actionText || ''); item.appendChild(meta);
        if (!n.resolved && (isSuperUser(currentUser) || isNormalAdmin(currentUser))) { var btnRow = el('div', 'map-submit-actions'); var approve = el('button', 'admin-toggle-btn', '通过'); approve.type = 'button'; approve.onclick = function (e) { e.stopPropagation(); if (typeof processMapNotice === 'function') processMapNotice(n.id, 'approve'); }; var reject = el('button', 'admin-toggle-btn warn', '拒绝'); reject.type = 'button'; reject.onclick = function (e) { e.stopPropagation(); if (typeof processMapNotice === 'function') processMapNotice(n.id, 'reject'); }; btnRow.appendChild(approve); btnRow.appendChild(reject); item.appendChild(btnRow); }
      } else if (n.type === 'group_apply') {
        item.appendChild(el('div', 'notice-text', '')); var nt4 = item.lastChild; nt4.appendChild(el('span', 'warn', '小组申请')); nt4.appendChild(document.createTextNode(' ' + n.fromUser + ' 申请加入小组《' + n.groupName + '》'));
        if (n.resolved) { item.appendChild(el('div', 'notice-preview', '处理结果：' + (n.actionText || ''))); } else { var gBtnRow = el('div', 'map-submit-actions'); var gApprove = el('button', 'admin-toggle-btn', '通过'); gApprove.onclick = async function (e) { e.stopPropagation(); try { await api('POST', '/api/groups/notices/' + n.id + '/action', { action: 'approve' }); await refreshNotices(); renderNotices(); updateNoticeBadge(); } catch(err) { showAlert({ title: '操作失败', message: err.message, type: 'warn' }); } }; var gReject = el('button', 'admin-toggle-btn warn', '拒绝'); gReject.onclick = async function (e) { e.stopPropagation(); try { await api('POST', '/api/groups/notices/' + n.id + '/action', { action: 'reject' }); await refreshNotices(); renderNotices(); updateNoticeBadge(); } catch(err) { showAlert({ title: '操作失败', message: err.message, type: 'warn' }); } }; gBtnRow.appendChild(gApprove); gBtnRow.appendChild(gReject); item.appendChild(gBtnRow); }
      } else if (n.type === 'verify_submit') {
        var vtype = n.verifyType || '亲历者';
        item.appendChild(el('div', 'notice-text', '')); var nt3 = item.lastChild; nt3.appendChild(el('span', 'warn', '认证申请')); nt3.appendChild(document.createTextNode(' ' + (n.applicant || n.fromUser) + ' 提交了' + vtype + '认证'));
        if (vtype === '亲历者') {
          var nInsts = (Array.isArray(n.institutions)) ? n.institutions : (n.institution ? [{ name: n.institution, public: true }] : []);
          var nPub = nInsts.filter(function (x) { return x.public; }).map(function (x) { return x.name; });
          var nSec = nInsts.filter(function (x) { return !x.public; }).map(function (x) { return x.name; });
          if (nPub.length) item.appendChild(el('div', 'notice-preview', '公开机构：' + nPub.join('、')));
          if (nSec.length) item.appendChild(el('div', 'notice-preview', '保密机构：' + nSec.join('、')));
          item.appendChild(buildMaterialBlock('公开材料', n.publicMaterial));
        }
        item.appendChild(buildMaterialBlock('保密材料' + (vtype === '线下志愿者' ? '（选填）' : ''), n.privateMaterial));
        if (n.resolved) { item.appendChild(el('div', 'notice-preview', '处理结果：' + (n.actionText || ''))); } else if (isSuperUser(currentUser) || isNormalAdmin(currentUser)) { var vBtnRow = el('div', 'map-submit-actions'); var vApprove = el('button', 'admin-toggle-btn', '通过'); vApprove.type = 'button'; vApprove.onclick = function (e) { e.stopPropagation(); if (typeof processVerifyNotice === 'function') processVerifyNotice(n.id, 'approve'); }; var vReject = el('button', 'admin-toggle-btn warn', '拒绝'); vReject.type = 'button'; vReject.onclick = function (e) { e.stopPropagation(); if (typeof processVerifyNotice === 'function') processVerifyNotice(n.id, 'reject'); }; vBtnRow.appendChild(vApprove); vBtnRow.appendChild(vReject); item.appendChild(vBtnRow); }
      } else if (n.type === 'report_result') text = n.text || '你举报的帖子已处理'; else if (n.type === 'map_result') text = n.text || '地图提交审核结果'; else if (n.type === 'verify_result') text = n.text || '认证审核结果'; else if (n.type === 'verify_revoke') text = n.text || '认证取消通知'; else if (n.type === 'warn') text = n.text || '警告通知'; else if (n.type === 'ban') text = n.text || '处罚通知'; else if (n.type === 'admin_change') text = n.text || '权限变更通知'; else if (n.type === 'group_result') text = n.text || '小组申请处理结果'; else if (n.type === 'dm') text = n.text || '你有一条新私信'; else text = n.text || '';
      if (text) item.appendChild(el('div', 'notice-text', text));
      if (n.type === 'report') { if (n.reason) item.appendChild(el('div', 'notice-preview', '原因：' + n.reason)); }
      item.appendChild(el('div', 'notice-time', timeText(n.time)));
      item.onclick = async function () { if (!n.read) { n.read = true; updateNoticeBadge(); try { await api('POST', '/api/notices/' + n.id + '/read'); } catch (e) {} } if (n.type === 'report') { if (n.resolved) { showAlert({ title: '举报已处理', message: n.actionText || '', type: 'info', onOk: function () { renderNotices(); } }); return; } if (typeof openActionModal === 'function') openActionModal(n); renderNotices(); return; } if (n.type === 'map_submit') { renderNotices(); return; } if (n.type === 'verify_submit') { renderNotices(); return; } if (n.type === 'group_apply') { renderNotices(); return; } if (n.type === 'dm') { if (typeof openChat === 'function') openChat(n.fromUser); renderNotices(); return; } if (!n.postId) { renderNotices(); return; } var found = allPosts.find(function (x) { return x.id === n.postId; }); if (!found) { renderNotices(); return; } openDetail(found.id, 'noticePage'); };
      list.appendChild(item);
    })(mine[j]);
  }
}

function renderVerifyTags(u) { var tags = []; if (!u || !u.verified) return tags; if (u.verified.indexOf('亲历者') !== -1) { tags.push(el('span', 'verified-badge history', '亲历者')); } if (u.verified.indexOf('线下志愿者') !== -1) { tags.push(el('span', 'verified-badge volunteer', '线下志愿者')); } return tags; }
function openVerifyModal() { if (currentUser === GUEST_NAME) { showAlert({ title: '提示', message: '请先注册登录', type: 'warn' }); return; } renderVerifyPage(); showPage('verifyPage'); }

function buildSuperEditor(state) {
  var root = el('div', 'super-editor-wrap');
  var modeRow = el('div', 'editor-mode-switch'); var btnMd = el('button', 'mode-btn active', 'Markdown'); btnMd.type = 'button'; var btnText = el('button', 'mode-btn', '图文'); btnText.type = 'button'; modeRow.appendChild(btnMd); modeRow.appendChild(btnText); root.appendChild(modeRow);
  var viewRow = el('div', 'md-view-switch');
  var editBtn = el('button', 'view-seg active', '编辑'); editBtn.type = 'button';
  var previewBtn = el('button', 'view-seg', '预览'); previewBtn.type = 'button';
  viewRow.appendChild(editBtn); viewRow.appendChild(previewBtn); root.appendChild(viewRow);
  var toolbar = el('div', 'md-toolbar');
  var mdBtns = [ { md: 'h1', label: 'H1' }, { md: 'h2', label: 'H2' }, { md: 'h3', label: 'H3' }, { sep: true }, { md: 'bold', html: '<b>B</b>' }, { md: 'italic', html: '<i>I</i>' }, { md: 'strike', html: '<s>S</s>' }, { sep: true }, { md: 'link', html: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>' }, { md: 'image', html: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg>' }, { md: 'code', label: '&lt;/&gt;' }, { sep: true }, { md: 'quote', label: '❝' }, { md: 'list', label: '•' }, { md: 'hr', label: '—' } ];
  mdBtns.forEach(function(t) { if (t.sep) { toolbar.appendChild(el('span', 'md-sep')); } else { var b = el('button'); b.type = 'button'; if (t.html) b.innerHTML = t.html; else b.innerHTML = t.label; b.onclick = function() { handleInsert(t.md); }; toolbar.appendChild(b); } }); root.appendChild(toolbar);
  var ta = document.createElement('textarea'); ta.placeholder = '输入 Markdown 内容，或用工具栏插入格式...'; root.appendChild(ta); attachMention(ta); var preview = el('div', 'markdown-body md-preview-area'); preview.style.display = 'none'; root.appendChild(preview);
  var imgGrid = el('div', 'image-grid material-image-grid'); imgGrid.style.display = 'none'; root.appendChild(imgGrid); var fileInput = document.createElement('input'); fileInput.type = 'file'; fileInput.accept = 'image/*'; fileInput.multiple = true; fileInput.style.display = 'none'; root.appendChild(fileInput);
  function handleInsert(type) {
    if (type === 'image') { fileInput.click(); return; }
    var before = '', after = '', placeholder = '';
    if (type === 'h1') { before = '# '; after = '\n'; placeholder = '标题'; } else if (type === 'h2') { before = '## '; after = '\n'; placeholder = '标题'; } else if (type === 'h3') { before = '### '; after = '\n'; placeholder = '标题'; } else if (type === 'bold') { before = '**'; after = '**'; placeholder = '加粗文字'; } else if (type === 'italic') { before = '*'; after = '*'; placeholder = '斜体文字'; } else if (type === 'strike') { before = '~~'; after = '~~'; placeholder = '删除线'; } else if (type === 'link') { before = '['; after = '](https://)'; placeholder = '链接文字'; } else if (type === 'code') { before = '`'; after = '`'; placeholder = '代码'; } else if (type === 'quote') { before = '> '; after = '\n'; placeholder = '引用'; } else if (type === 'list') { before = '- '; after = '\n'; placeholder = '列表项'; } else if (type === 'hr') { before = '\n---\n'; after = ''; placeholder = ''; }
    var text = ta.value, start = ta.selectionStart, end = ta.selectionEnd; var selected = text.slice(start, end) || placeholder; var insert = before + selected + after; ta.value = text.slice(0, start) + insert + text.slice(end); var newStart = start + before.length, newEnd = newStart + selected.length; ta.focus(); ta.setSelectionRange(newStart, newEnd); if (state.view === 'preview') updatePreview();
  }
  function updatePreview() { preview.innerHTML = safeMd(ta.value); }
  function renderImages() { imgGrid.innerHTML = ''; state.images.forEach(function (url, i) { var cell = el('div', 'img-cell'); cell.style.backgroundImage = 'url(' + url + ')'; var del = el('button', 'img-del', '×'); del.type = 'button'; del.onclick = function (e) { e.stopPropagation(); state.images.splice(i, 1); renderImages(); }; cell.appendChild(del); imgGrid.appendChild(cell); }); if (state.images.length < 9) { var add = el('button', 'img-add-cell', '+'); add.type = 'button'; add.onclick = function () { fileInput.click(); }; imgGrid.appendChild(add); } }
  function syncVisibility() { var isMd = (state.type === 'markdown'), isPreview = (state.view === 'preview'); btnMd.classList.toggle('active', isMd); btnText.classList.toggle('active', !isMd); editBtn.classList.toggle('active', !isPreview); previewBtn.classList.toggle('active', isPreview); if (isMd) { viewRow.style.display = 'flex'; toolbar.style.display = isPreview ? 'none' : 'flex'; ta.style.display = isPreview ? 'none' : ''; preview.style.display = isPreview ? 'block' : 'none'; imgGrid.style.display = 'none'; if (isPreview) updatePreview(); } else { viewRow.style.display = 'none'; toolbar.style.display = 'none'; ta.style.display = ''; preview.style.display = 'none'; imgGrid.style.display = 'grid'; renderImages(); } }
  btnMd.onclick = function () { state.type = 'markdown'; syncVisibility(); }; btnText.onclick = function () { state.type = 'text'; syncVisibility(); }; editBtn.onclick = function () { state.view = 'edit'; syncVisibility(); }; previewBtn.onclick = function () { state.view = 'preview'; syncVisibility(); }; ta.oninput = function () { if (state.type === 'markdown' && state.view === 'preview') updatePreview(); }; ta.value = state.body || '';
  fileInput.onchange = async function (e) {
    var files = e.target.files ? Array.prototype.slice.call(e.target.files) : []; e.target.value = '';
    for (var i = 0; i < files.length; i++) {
      var file = files[i]; if (!file.type || file.type.indexOf('image/') !== 0) continue; if (file.size > 5 * 1024 * 1024) { showAlert({ title: '提示', message: '图片超过 5MB', type: 'warn' }); continue; } if (state.type === 'text' && state.images.length >= 9) { showAlert({ title: '提示', message: '最多 9 张', type: 'warn' }); break; }
      try {
        var dataUrl = await readFileAsDataURL(file); var r = await api('POST', '/api/upload', { data: dataUrl });
        if (state.type === 'text') { state.images.push(r.url); renderImages(); } else { var text = ta.value, start = ta.selectionStart; var md = '![图片](' + r.url + ')'; ta.value = text.slice(0, start) + md + text.slice(start); ta.focus(); ta.setSelectionRange(start + md.length, start + md.length); }
      } catch (err) { showAlert({ title: '上传失败', message: err.message, type: 'warn' }); }
    }
  };
  renderImages(); syncVisibility();
  return { root: root, getValue: function () { return { type: state.type, body: ta.value.trim(), images: state.images.slice() }; } };
}

var verifyInstitutions = [];
var postInstitutions = [];
var postVisibility = 'all';
var institutionPickerSelection = [];
var homeInstitution = '';
var institutionAllEntries = [];
var institutionPickerContext = 'verify';

async function goToInstitution(name) {
  if (typeof openInstitutionDetail !== 'function') { showAlert({ title: '提示', message: '机构页面未加载', type: 'warn' }); return; }
  if (institutionAllEntries.length === 0) {
    try { var data = await api('GET', '/api/map-entries'); institutionAllEntries = data.entries || []; } catch (e) { showAlert({ title: '提示', message: '加载机构失败', type: 'warn' }); return; }
  }
  var entry = institutionAllEntries.find(function (e) { return (e.name || '') === name; });
  if (!entry) { showAlert({ title: '提示', message: '该机构未收录或已被删除', type: 'warn' }); return; }
  openInstitutionDetail(entry.id);
}

function openInstitutionPicker(context) {
  institutionPickerContext = context || 'verify';
  if (context === 'post') institutionPickerSelection = postInstitutions.map(function (n) { return { name: n, public: true }; });
  else if (context === 'home') institutionPickerSelection = homeInstitution ? [{ name: homeInstitution, public: true }] : [];
  else institutionPickerSelection = verifyInstitutions.map(function (x) { return { name: x.name, public: !!x.public }; });
  $('institutionModal').classList.add('show');
  $('institutionSearchInput').value = '';
  renderInstitutionSelection();
  var list = $('institutionResultList');
  if (institutionAllEntries.length === 0) {
    list.innerHTML = '<div class="empty-comment">加载中...</div>';
    api('GET', '/api/map-entries').then(function (data) {
      institutionAllEntries = data.entries || [];
      renderInstitutionList('');
    }).catch(function (err) { list.innerHTML = '<div class="empty-comment">加载失败</div>'; });
  } else {
    renderInstitutionList('');
  }
  setTimeout(function () { try { $('institutionSearchInput').focus(); } catch (e) {} }, 50);
}

function isInstitutionSelected(name) { return institutionPickerSelection.some(function (x) { return x.name === name; }); }
function toggleInstitutionSelection(name) {
  name = name || '';
  var i = institutionPickerSelection.findIndex(function (x) { return x.name === name; });
  if (i >= 0) institutionPickerSelection.splice(i, 1);
  else institutionPickerSelection.push({ name: name, public: true });
  renderInstitutionList($('institutionSearchInput') ? $('institutionSearchInput').value : '');
  renderInstitutionSelection();
}
function toggleInstitutionPublic(name) {
  var x = institutionPickerSelection.find(function (it) { return it.name === name; });
  if (x) { x.public = !x.public; renderInstitutionSelection(); }
}

function renderInstitutionList(q) {
  var list = $('institutionResultList'); if (!list) return; list.innerHTML = '';
  var kw = String(q || '').trim().toLowerCase();
  var results = institutionAllEntries.filter(function (e) {
    if (!kw) return true;
    var hay = ((e.name || '') + ' ' + (e.info || '')).toLowerCase();
    return hay.indexOf(kw) !== -1;
  });
  if (results.length === 0) { list.appendChild(el('div', 'empty-comment', '没有匹配的机构')); return; }
  list.appendChild(el('div', 'map-search-count', '共 ' + results.length + ' 条（点击切换选择）'));
  results.forEach(function (e) {
    var name = e.name || '';
    var card = el('div', 'map-result-card'); card.style.cursor = 'pointer';
    if (isInstitutionSelected(name)) card.style.outline = '2px solid var(--primary)';
    var head = el('div', 'map-result-head');
    head.appendChild(el('div', 'map-result-title', name || '（无名称）'));
    head.appendChild(el('span', 'map-result-tag ' + (e.cancelled ? 'cancelled' : 'active'), e.cancelled ? '注销' : '现存'));
    if (isInstitutionSelected(name)) head.appendChild(el('span', 'map-result-tag active', '已选'));
    card.appendChild(head);
    if (e.info) card.appendChild(el('div', 'map-result-body', e.info));
    card.onclick = function () { toggleInstitutionSelection(name); };
    list.appendChild(card);
  });
}

function renderInstitutionSelection() {
  var wrap = $('institutionSelectedList'); if (!wrap) return; wrap.innerHTML = '';
  if (institutionPickerSelection.length === 0) { wrap.appendChild(el('div', 'empty-comment', '尚未选择机构')); return; }
  var isVerify = (institutionPickerContext === 'verify');
  institutionPickerSelection.forEach(function (x) {
    var item = el('div', 'institution-selected-item');
    item.appendChild(el('span', 'institution-selected-name', x.name));
    if (isVerify) {
      var pubBtn = el('button', 'btn-cancel-sm', x.public ? '公开' : '保密');
      pubBtn.type = 'button';
      pubBtn.style.color = x.public ? 'var(--primary)' : 'var(--danger)';
      pubBtn.style.borderColor = x.public ? 'var(--primary)' : 'var(--danger)';
      pubBtn.onclick = function () { toggleInstitutionPublic(x.name); };
      item.appendChild(pubBtn);
    }
    var delBtn = el('button', 'btn-cancel-sm', '移除');
    delBtn.type = 'button';
    delBtn.onclick = function () { toggleInstitutionSelection(x.name); };
    item.appendChild(delBtn);
    wrap.appendChild(item);
  });
}

function confirmInstitutionSelection() {
  if (institutionPickerContext === 'post') {
    postInstitutions = institutionPickerSelection.map(function (x) { return x.name; });
    var pd = $('postInstDisplay');
    if (pd) pd.textContent = postInstitutions.length ? postInstitutions.join('、') : '未选择机构';
  } else if (institutionPickerContext === 'home') {
    homeInstitution = institutionPickerSelection.length ? institutionPickerSelection[0].name : '';
    var hd = $('homeInstDisplay');
    if (hd) hd.textContent = homeInstitution || '全部机构';
    var hc = $('homeInstClearBtn');
    if (hc) hc.style.display = homeInstitution ? 'inline-block' : 'none';
    applyFilter();
  } else {
    verifyInstitutions = institutionPickerSelection.map(function (x) { return { name: x.name, public: !!x.public }; });
    var vd = $('verifyInstDisplay') || document.querySelector('.institution-display');
    if (vd) vd.textContent = verifyInstitutions.length ? verifyInstitutions.map(function (x) { return x.name + (x.public ? '' : '（保密）'); }).join('、') : '未选择机构';
  }
  $('institutionModal').classList.remove('show');
}

async function renderTrustedVerify(content) {
  var TRUSTED_AGES = ['12周岁以下', '12周岁及以上，14周岁以下', '14周岁及以上，16周岁以下', '16周岁及以上，18周岁以下', '18周岁及以上'];
  var info = { wechat: '', qq: '', phone: '', age: '', note: '' };
  var meFull = null;
  try { meFull = await api('GET', '/api/me'); if (meFull && meFull.trustedInfo && typeof meFull.trustedInfo === 'object') info = meFull.trustedInfo; } catch (e) {}
  var isTrusted = !!(meFull && meFull.trusted);

  var card = el('div', 'editor-card');
  card.appendChild(el('h2', null, '受信任用户认证'));
  var desc = el('p', 'sub'); desc.style.textAlign = 'left'; desc.style.marginBottom = '16px'; desc.textContent = '填写联系方式（微信号 / QQ号 / 手机号至少一项）、年龄段（必填）与给管理员的备注。联系方式及备注仅本人和管理员可见。你也可以认证成为亲历者或志愿者，这会使你自动成为受信任的用户。'; card.appendChild(desc);
  if (isTrusted) { var tag = el('div', 'profile-hint', '你已是受信任用户，可随时补充或修改以下资料。'); tag.style.color = 'var(--primary)'; tag.style.fontWeight = '600'; tag.style.marginBottom = '12px'; card.appendChild(tag); }

  card.appendChild(el('label', null, '微信号'));
  var wechatInput = document.createElement('input'); wechatInput.type = 'text'; wechatInput.value = info.wechat || ''; wechatInput.maxLength = 60; wechatInput.placeholder = '选填'; card.appendChild(wechatInput);
  card.appendChild(el('label', null, 'QQ号'));
  var qqInput = document.createElement('input'); qqInput.type = 'text'; qqInput.value = info.qq || ''; qqInput.maxLength = 30; qqInput.placeholder = '选填'; card.appendChild(qqInput);
  card.appendChild(el('label', null, '手机号'));
  var phoneInput = document.createElement('input'); phoneInput.type = 'text'; phoneInput.value = info.phone || ''; phoneInput.maxLength = 30; phoneInput.placeholder = '选填'; card.appendChild(phoneInput);

  card.appendChild(el('label', null, '年龄段（必填，将同步到个人主页）'));
  var ageSel = document.createElement('select'); ageSel.className = 'member-role-select'; ageSel.style.width = '100%';
  var ao = document.createElement('option'); ao.value = ''; ao.textContent = '请选择年龄段'; ageSel.appendChild(ao);
  TRUSTED_AGES.forEach(function (a) { var o = document.createElement('option'); o.value = a; o.textContent = a; if (info.age === a) o.selected = true; ageSel.appendChild(o); });
  card.appendChild(ageSel);

  card.appendChild(el('label', null, '给管理员的备注'));
  var noteTa = document.createElement('textarea'); noteTa.value = info.note || ''; noteTa.maxLength = 500; noteTa.placeholder = '选填，仅本人和管理员可见'; noteTa.style.minHeight = '80px'; card.appendChild(noteTa);

  var msg = el('div', 'msg'); msg.id = 'trustedMsg'; card.appendChild(msg);
  var actions = el('div', 'editor-actions');
  var submit = el('button', 'btn-publish', '保存'); submit.type = 'button';
  submit.onclick = async function () {
    var wechat = wechatInput.value.trim(); var qq = qqInput.value.trim(); var phone = phoneInput.value.trim(); var age = ageSel.value; var note = noteTa.value.trim();
    if (!wechat && !qq && !phone) { msg.textContent = '微信号、QQ号、手机号至少填写一项'; msg.className = 'msg'; return; }
    if (!age) { msg.textContent = '请选择年龄段'; msg.className = 'msg'; return; }
    submit.disabled = true; submit.textContent = '保存中...';
    try { await api('POST', '/api/verify/trusted', { wechat: wechat, qq: qq, phone: phone, age: age, note: note }); await refreshUsers(); await renderVerifyPage(); } catch (err) { msg.textContent = err.message; msg.className = 'msg'; submit.disabled = false; submit.textContent = '保存'; }
  };
  actions.appendChild(submit); card.appendChild(actions);
  content.appendChild(card);
}

async function renderVerifyPage() {
  var content = $('verifyContent'); if (!content) return; content.innerHTML = '';
  if (!currentUser || currentUser === GUEST_NAME) { content.appendChild(el('div', 'empty-post', '请先注册登录后再进行认证')); return; }
  await refreshUsers(); var me = getUserObj(currentUser); var verified = me.verified || [];
  var req = {};
  try { var selfReq = await api('GET', '/api/me'); req = (selfReq.verifyReqs || {})[verifyPageType] || {}; } catch (e) {}
  var reqStatus = req.status || '';
  var isVerified = verified.indexOf(verifyPageType) !== -1;

  var seg = el('div', 'verify-type-seg');
  ['受信任用户','亲历者', '线下志愿者' ].forEach(function (t) {
    var b = el('button', 'verify-type-btn' + (verifyPageType === t ? ' active' : ''), t + '认证'); b.type = 'button';
    b.onclick = function () { verifyPageType = t; renderVerifyPage(); };
    seg.appendChild(b);
  });
  content.appendChild(seg);

  if (verifyPageType === '受信任用户') { await renderTrustedVerify(content); return; }

  function buildCancelButton() {
    var cancelBtn = el('button', 'btn-cancel', '撤销申请');
    cancelBtn.type = 'button'; cancelBtn.style.marginTop = '16px';
    var confirmState = false; var confirmTimer = null;
    cancelBtn.onclick = function () {
      if (!confirmState) {
        confirmState = true; cancelBtn.textContent = '再次点击确认撤销'; cancelBtn.style.borderColor = 'var(--danger)'; cancelBtn.style.color = 'var(--danger)';
        confirmTimer = setTimeout(function () { confirmState = false; cancelBtn.textContent = '撤销申请'; cancelBtn.style.borderColor = ''; cancelBtn.style.color = ''; }, 3000);
        return;
      }
      if (confirmTimer) { clearTimeout(confirmTimer); confirmTimer = null; }
      cancelBtn.disabled = true; cancelBtn.textContent = '撤销中...';
      api('POST', '/api/verify/cancel', { verifyType: verifyPageType }).then(function () { return refreshUsers(); }).then(function () { return renderVerifyPage(); }).catch(function (err) { showAlert({ title: '撤销失败', message: err.message, type: 'warn' }); confirmState = false; cancelBtn.disabled = false; cancelBtn.textContent = '撤销申请'; cancelBtn.style.borderColor = ''; cancelBtn.style.color = ''; });
    };
    return cancelBtn;
  }

  if (isVerified) {
    var ok = el('div', 'editor-card');
    ok.appendChild(el('h2', null, verifyPageType + '认证'));
    var okMsg = el('div', 'profile-hint', '你已通过' + verifyPageType + '认证，标识已佩戴。');
    okMsg.style.color = 'var(--primary)'; okMsg.style.fontWeight = '600';
    ok.appendChild(okMsg);
    if (verifyPageType === '亲历者') {
      var verifyPost = allPosts.find(function (p) { return p.verifyPost && p.author === currentUser && !p.verifyRevoked; });
      if (verifyPost) { var goBtn = el('button', 'btn-publish', '前往认证帖'); goBtn.type = 'button'; goBtn.style.marginTop = '12px'; goBtn.onclick = function () { openDetail(verifyPost.id, 'verifyPage'); }; ok.appendChild(goBtn); }
    }
    if (req.submittedAt) ok.appendChild(el('div', 'notice-time', '提交时间：' + fullTime(req.submittedAt)));
    var vInstsOk = vreqInstitutionsOf(req); if (verifyPageType === '亲历者' && vInstsOk.length) { ok.appendChild(el('label', null, '绑定机构')); ok.appendChild(el('div', 'material-block-body', vInstsOk.map(function (x) { return x.name + (x.public ? '' : '（保密）'); }).join('、'))); }
    if (verifyPageType === '亲历者' && req.public) ok.appendChild(buildMaterialBlock('公开认证材料', req.public));
    if (req.private) ok.appendChild(buildMaterialBlock('需保密材料（仅自己可见）', req.private));
    content.appendChild(ok);
    return;
  }

  if (reqStatus === 'pending') {
    var pd = el('div', 'editor-card');
    pd.appendChild(el('h2', null, verifyPageType + '认证'));
    var pm = el('div', 'profile-hint', '你的认证申请正在审核中，以下是你提交的内容（审核期间不可修改）。');
    pm.style.color = 'var(--warn)'; pm.style.fontWeight = '600'; pm.style.marginBottom = '12px';
    pd.appendChild(pm);
    if (req.submittedAt) pd.appendChild(el('div', 'notice-time', '提交时间：' + fullTime(req.submittedAt)));
    var vInstsPd = vreqInstitutionsOf(req); if (verifyPageType === '亲历者' && vInstsPd.length) { pd.appendChild(el('label', null, '绑定机构')); pd.appendChild(el('div', 'material-block-body', vInstsPd.map(function (x) { return x.name + (x.public ? '' : '（保密）'); }).join('、'))); }
    if (verifyPageType === '亲历者') {
      if (req.public) pd.appendChild(buildMaterialBlock('公开认证材料', req.public));
      if (req.private) pd.appendChild(buildMaterialBlock('需保密材料', req.private));
    } else {
      pd.appendChild(buildMaterialBlock('需保密材料（选填）', req.private));
    }
    pd.appendChild(buildCancelButton());
    content.appendChild(pd);
    return;
  }

  var card = el('div', 'editor-card'); card.appendChild(el('h2', null, verifyPageType + '认证'));
  var isRej = (reqStatus === 'rejected' || reqStatus === 'revoked');
  if (verifyPageType === '亲历者') {
    var desc = el('p', 'sub'); desc.style.textAlign = 'left'; desc.style.marginBottom = '16px'; desc.textContent = '请填写认证材料。公开材料用于展示，需保密材料仅管理员可见。提交后由管理员审核。每项材料可选择 Markdown 或图文。'; card.appendChild(desc);
    if (isRej) { var hintText = reqStatus === 'revoked' ? '你的认证已被管理员取消，可重新提交材料申请。' : '上次申请未通过，可补充材料后重新提交。'; var rj = el('div', 'profile-hint', hintText); rj.style.color = 'var(--danger)'; rj.style.fontWeight = '600'; rj.style.marginBottom = '12px'; card.appendChild(rj); }
    card.appendChild(el('label', null, '绑定机构（可选）'));
    var instRow = el('div', 'institution-picker');
    var instDisplay = el('div', 'institution-display', '未选择机构'); instDisplay.id = 'verifyInstDisplay';
    var instBtn = el('button', 'btn-cancel-sm', '选择机构'); instBtn.type = 'button';
    instBtn.onclick = function () { openInstitutionPicker('verify'); };
    instRow.appendChild(instDisplay); instRow.appendChild(instBtn);
    card.appendChild(instRow);
    card.appendChild(el('label', null, '公开认证材料')); var pubEditor = buildSuperEditor({ type: 'markdown', body: '', images: [], view: 'edit' }); card.appendChild(pubEditor.root);
    card.appendChild(el('label', null, '需保密材料')); var privEditor = buildSuperEditor({ type: 'markdown', body: '', images: [], view: 'edit' }); card.appendChild(privEditor.root);
    var msg = el('div', 'msg'); msg.id = 'verifyPageMsg'; card.appendChild(msg); var actions = el('div', 'editor-actions'); var submit = el('button', 'btn-publish', '提交认证'); submit.type = 'button';
    submit.onclick = async function () {
      var pub = pubEditor.getValue(); var priv = privEditor.getValue();
      if (pub.type === 'text') { if (!pub.body && pub.images.length === 0) { msg.textContent = '请填写公开认证材料'; msg.className = 'msg'; return; } } else { if (!pub.body) { msg.textContent = '请填写公开认证材料'; msg.className = 'msg'; return; } }
      if (priv.type === 'text') { if (!priv.body && priv.images.length === 0) { msg.textContent = '请填写需保密材料'; msg.className = 'msg'; return; } } else { if (!priv.body) { msg.textContent = '请填写需保密材料'; msg.className = 'msg'; return; } }
      submit.disabled = true; submit.textContent = '提交中...';
      try { await api('POST', '/api/verify/submit', { verifyType: '亲历者', publicType: pub.type, publicBody: pub.body, publicImages: pub.images, privateType: priv.type, privateBody: priv.body, privateImages: priv.images, institutions: verifyInstitutions }); await refreshUsers(); await renderVerifyPage(); } catch (err) { msg.textContent = err.message; msg.className = 'msg'; submit.disabled = false; submit.textContent = '提交认证'; }
    };
    actions.appendChild(submit); card.appendChild(actions);
  } else {
    var desc2 = el('p', 'sub'); desc2.style.textAlign = 'left'; desc2.style.marginBottom = '16px'; desc2.textContent = '线下志愿者认证仅需填写保密材料（选填），仅管理员可见，不会公开发布。提交后由管理员审核。材料可选择 Markdown 或图文。'; card.appendChild(desc2);
    if (isRej) { var hintText2 = reqStatus === 'revoked' ? '你的认证已被管理员取消，可重新提交材料申请。' : '上次申请未通过，可补充材料后重新提交。'; var rj2 = el('div', 'profile-hint', hintText2); rj2.style.color = 'var(--danger)'; rj2.style.fontWeight = '600'; rj2.style.marginBottom = '12px'; card.appendChild(rj2); }
    card.appendChild(el('label', null, '需保密材料（选填）')); var vprivEditor = buildSuperEditor({ type: 'markdown', body: '', images: [], view: 'edit' }); card.appendChild(vprivEditor.root);
    var vmsg = el('div', 'msg'); vmsg.id = 'verifyPageMsg'; card.appendChild(vmsg); var vactions = el('div', 'editor-actions'); var vsubmit = el('button', 'btn-publish', '提交认证'); vsubmit.type = 'button';
    vsubmit.onclick = async function () {
      var priv = vprivEditor.getValue();
      vsubmit.disabled = true; vsubmit.textContent = '提交中...';
      try { await api('POST', '/api/verify/submit', { verifyType: '线下志愿者', privateType: priv.type, privateBody: priv.body, privateImages: priv.images }); await refreshUsers(); await renderVerifyPage(); } catch (err) { vmsg.textContent = err.message; vmsg.className = 'msg'; vsubmit.disabled = false; vsubmit.textContent = '提交认证'; }
    };
    vactions.appendChild(vsubmit); card.appendChild(vactions);
  }
  content.appendChild(card);
}

async function renderProfile(username) {
  username = username || currentUser; var isSelf = (username === currentUser); var content = $('profileContent'); content.innerHTML = ''; var profile = getUserObj(username);
  var pageWrap = el('div', 'profile-page-wrap'); var card = el('div', 'profile-card');
  var wrap = el('div', 'profile-avatar-wrap'); var av = el('div', 'profile-avatar'); applyAvatar(av, username);
  if (isSelf && username !== GUEST_NAME && username !== '系统') { av.classList.add('clickable'); var ov = el('div', 'avatar-overlay', '更换头像'); av.appendChild(ov); av.onclick = function () { $('avatarInput').click(); }; }
  wrap.appendChild(av); card.appendChild(wrap);
  var row = el('div', 'profile-name-row'); row.appendChild(el('div', 'profile-name', username)); var tbp = trustedBadge(username); if (tbp) row.appendChild(tbp); row.appendChild(el('span', 'profile-role ' + roleClass(username), roleText(username))); if (profile && profile.title) row.appendChild(el('span', 'user-title-badge', profile.title)); var vTags = renderVerifyTags(profile); for (var v = 0; v < vTags.length; v++) row.appendChild(vTags[v]); if (isSelf) row.appendChild(el('span', 'profile-self-tag', '我')); card.appendChild(row);
  if (profile && profile.id) { var uidRow = el('div', 'profile-uid-row'); uidRow.appendChild(el('span', 'profile-uid', 'ID ' + profile.id)); card.appendChild(uidRow); }
  var isEditable = isSelf && username !== GUEST_NAME && username !== '系统';
  var bio = el('div', 'profile-bio'); if (profile.bio && profile.bio.trim()) bio.textContent = profile.bio; else { bio.classList.add('empty'); bio.textContent = '该用户未填写签名'; }
  var bioWrap = el('div', 'profile-field-row'); bioWrap.appendChild(bio); if (isEditable) { var eb = el('button', 'profile-edit-inline', '编辑'); eb.type = 'button'; eb.onclick = openBioModal; bio.appendChild(eb); } card.appendChild(bioWrap);
  var region = el('div', 'profile-region'); var regionTxt = el('div', 'profile-field-text'); if (profile.region && profile.region.trim()) { regionTxt.appendChild(document.createTextNode('地区：')); regionTxt.appendChild(el('b', null, profile.region)); } else { regionTxt.classList.add('empty'); regionTxt.textContent = '地区：未填写'; } region.appendChild(regionTxt);
  var regionWrap = el('div', 'profile-field-row'); regionWrap.appendChild(region); if (isEditable) { var er = el('button', 'profile-edit-inline', '编辑'); er.type = 'button'; er.onclick = openRegionModal; region.appendChild(er); } card.appendChild(regionWrap);
  var ageVal = el('div', 'profile-region'); var ageTxt = el('div', 'profile-field-text'); if (profile.age && profile.age.trim()) { ageTxt.appendChild(document.createTextNode('年龄：')); ageTxt.appendChild(el('b', null, profile.age)); } else { ageTxt.classList.add('empty'); ageTxt.textContent = '年龄：未填写'; } ageVal.appendChild(ageTxt);
  var ageWrap = el('div', 'profile-field-row'); ageWrap.appendChild(ageVal); if (isEditable) { var ea = el('button', 'profile-edit-inline', '编辑'); ea.type = 'button'; ea.onclick = openAgeModal; ageVal.appendChild(ea); } card.appendChild(ageWrap);
  var stats = el('div', 'profile-stats'); 
stats.appendChild(makeStat('注册时间', fullTime(profile.createdAt)));
stats.appendChild(makeStat('最后活跃', fullTime(profile.lastActive)));
stats.appendChild(makeStat('发帖数', countPostsBy(username) + ' 篇'));
stats.appendChild(makeStat('权限', roleText(username)));
card.appendChild(stats);
  if (isSelf && username !== GUEST_NAME) { var me = allUsers.find(function (x) { return x.username === username; }); if (me && me.ban) { var b = el('div', 'profile-hint'); b.textContent = '⚠ 你正处于禁言状态，至 ' + fullTime(me.ban.until) + '（剩余 ' + remainText(me.ban.until) + '）'; b.style.color = 'var(--danger)'; b.style.fontWeight = '600'; card.appendChild(b); } }
  if (isEditable) {
    var aw = el('div', 'profile-actions'); var ep = el('button', 'btn-edit-bio', '修改密码'); ep.type = 'button'; ep.onclick = openPasswordModal; aw.appendChild(ep); var eu = el('button', 'btn-edit-bio', '修改用户名'); eu.type = 'button'; eu.onclick = openUsernameModal; aw.appendChild(eu); var ev = el('button', 'btn-edit-bio', '身份认证'); ev.type = 'button'; ev.onclick = function () { openVerifyModal(); }; aw.appendChild(ev); card.appendChild(aw);
  } else if (username === GUEST_NAME) { card.appendChild(el('div', 'profile-hint', '游客共享主页')); } else if (username === '系统') { card.appendChild(el('div', 'profile-hint', '系统账号')); } else { card.appendChild(el('div', 'profile-hint', '你正在查看 ' + username + ' 的主页')); if (!isDeletedUser(username)) { var dmAw = el('div', 'profile-actions'); var dmBtn = el('button', 'btn-edit-bio', '发私信'); dmBtn.type = 'button'; dmBtn.onclick = function () { if (typeof openChat === 'function') openChat(username); }; dmAw.appendChild(dmBtn); card.appendChild(dmAw); } }
  pageWrap.appendChild(card);
  var userPosts = allPosts.filter(function (p) { return p.author === username; }); var postsList = el('div', 'profile-posts-list'); var postsCard = el('div', 'profile-posts-card'); var postsWrap = el('div', 'profile-posts');
  var postsHead = el('div'); postsHead.style.display = 'flex'; postsHead.style.justifyContent = 'space-between'; postsHead.style.alignItems = 'center'; postsHead.style.marginBottom = '12px';
  var postsTitle = el('div', 'profile-posts-title', 'TA 的帖子 (' + userPosts.length + ')'); postsTitle.style.marginBottom = '0'; postsTitle.style.borderBottom = 'none'; postsTitle.style.paddingBottom = '0'; postsHead.appendChild(postsTitle);
  if (userPosts.length > 0) { var pSearchWrap = el('div', 'search-wrap'); pSearchWrap.style.width = '160px'; var pSearchInput = document.createElement('input'); pSearchInput.type = 'text'; pSearchInput.placeholder = '搜索帖子...'; pSearchInput.style.padding = '6px 12px'; pSearchInput.style.fontSize = '13px'; pSearchInput.oninput = function() { var kw = this.value.trim().toLowerCase(); var items = postsList.querySelectorAll('.profile-post-item'); for (var pi = 0; pi < items.length; pi++) { var it = items[pi]; if (!kw || it.getAttribute('data-title').toLowerCase().indexOf(kw) !== -1) { it.style.display = ''; } else { it.style.display = 'none'; } } }; pSearchWrap.appendChild(pSearchInput); postsHead.appendChild(pSearchWrap); }
  postsWrap.appendChild(postsHead);
  if (userPosts.length === 0) { postsWrap.appendChild(el('div', 'profile-hint', 'TA 还没有发过帖子')); } else {
    userPosts.forEach(function (p) { var item = el('div', 'profile-post-item'); item.setAttribute('data-title', p.title); item.appendChild(el('div', 'profile-post-title', p.title)); var meta = el('div', 'profile-post-meta'); var badge = el('span', 'tag-badge', p.tag); badge.setAttribute('data-tag', p.tag); meta.appendChild(badge); meta.appendChild(el('span', null, timeText(p.time))); item.appendChild(meta); item.onclick = function () { openDetail(p.id, 'profilePage'); }; postsList.appendChild(item); }); postsWrap.appendChild(postsList);
  }
  postsCard.appendChild(postsWrap); pageWrap.appendChild(postsCard); content.appendChild(pageWrap);
  if (isEditable) {
    var asec = el('div', 'profile-account-section');
    var lob = el('button', 'btn-edit-bio', '退出账号'); lob.type = 'button'; lob.setAttribute('data-action', 'logout'); asec.appendChild(lob);
    var dac = el('button', 'btn-edit-bio danger', '注销账号'); dac.type = 'button'; dac.onclick = openDeleteAccountModal; asec.appendChild(dac);
    content.appendChild(asec);
  }
}
function makeStat(label, value) { var b = el('div', 'profile-stat'); b.appendChild(el('div', 'profile-stat-label', label)); b.appendChild(el('div', 'profile-stat-value', value)); return b; }

function openBioModal() { if (currentUser === GUEST_NAME) return; var me = getUserObj(currentUser); var input = $('bioInput'); input.value = me.bio || ''; $('bioCount').textContent = input.value.length; $('bioModal').classList.add('show'); setTimeout(function () { input.focus(); }, 50); }
function closeBioModal() { $('bioModal').classList.remove('show'); }
if ($('bioInput')) $('bioInput').oninput = function () { $('bioCount').textContent = this.value.length; };
if ($('bioCancel')) $('bioCancel').onclick = closeBioModal;
if ($('bioModal')) $('bioModal').onclick = function (e) { if (e.target === $('bioModal')) closeBioModal(); };
if ($('bioSave')) $('bioSave').onclick = async function () { var bio = $('bioInput').value.trim().slice(0, 60); try { await api('PATCH', '/api/users/' + currentUser, { bio: bio }); await refreshUsers(); closeBioModal(); renderProfile(currentUser); } catch (err) { showAlert({ title: '保存失败', message: err.message, type: 'warn' }); } };

function openPasswordModal() { if (currentUser === GUEST_NAME) return; $('oldPassword').value = ''; $('newPassword').value = ''; $('newPassword2').value = ''; setMsg($('passwordMsg'), ''); $('passwordModal').classList.add('show'); setTimeout(function () { $('oldPassword').focus(); }, 50); }
function closePasswordModal() { $('passwordModal').classList.remove('show'); }
if ($('passwordCancel')) $('passwordCancel').onclick = closePasswordModal;
if ($('passwordModal')) $('passwordModal').onclick = function (e) { if (e.target === $('passwordModal')) closePasswordModal(); };
if ($('passwordSave')) $('passwordSave').onclick = async function () { var oldP = $('oldPassword').value; var newP = $('newPassword').value; var newP2 = $('newPassword2').value; if (!oldP || !newP) { setMsg($('passwordMsg'), '请填写完整'); return; } if (newP.length < 4) { setMsg($('passwordMsg'), '新密码至少 4 位'); return; } if (newP !== newP2) { setMsg($('passwordMsg'), '两次新密码不一致'); return; } try { await api('POST', '/api/change-password', { oldPassword: oldP, newPassword: newP }); closePasswordModal(); showAlert({ title: '成功', message: '密码已修改', type: 'info' }); } catch (err) { setMsg($('passwordMsg'), err.message); } };

function openUsernameModal() { if (currentUser === GUEST_NAME || currentUser === '系统') return; var me = getUserObj(currentUser); $('usernameInput').value = me.username || ''; setMsg($('usernameMsg'), ''); $('usernameModal').classList.add('show'); setTimeout(function () { try { $('usernameInput').focus(); } catch (e) {} }, 50); }
function closeUsernameModal() { $('usernameModal').classList.remove('show'); }
if ($('usernameCancel')) $('usernameCancel').onclick = closeUsernameModal;
if ($('usernameModal')) $('usernameModal').onclick = function (e) { if (e.target === $('usernameModal')) closeUsernameModal(); };
if ($('usernameSave')) $('usernameSave').onclick = async function () { var newName = $('usernameInput').value.trim(); if (newName === currentUser) { closeUsernameModal(); return; } if (newName === GUEST_NAME || newName === 'shizhuantouya' || newName === '系统') { setMsg($('usernameMsg'), '用户名不可用'); return; } if (newName.length < 2) { setMsg($('usernameMsg'), '用户名至少 2 个字符'); return; } try { var res = await api('PATCH', '/api/users/' + currentUser, { username: newName }); currentUser = res.username; var names = document.querySelectorAll('.user-name'); for (var i = 0; i < names.length; i++) names[i].textContent = res.username; await refreshUsers(); closeUsernameModal(); renderProfile(currentUser); refreshTopAvatar(); } catch (err) { setMsg($('usernameMsg'), err.message); } };

var REGION_COUNTRIES = ['中国','美国','日本','韩国','英国','法国','德国','意大利','西班牙','加拿大','澳大利亚','新西兰','新加坡','马来西亚','泰国','越南','印度','俄罗斯','巴西','其他国家'];
var CHINA_PROVINCES = { 
  '北京市': ['北京市'], '天津市': ['天津市'], '上海市': ['上海市'], '重庆市': ['重庆市'], 
  '河北省': ['石家庄市','唐山市','秦皇岛市','邯郸市','邢台市','保定市','张家口市','承德市','沧州市','廊坊市','衡水市'], 
  '山西省': ['太原市','大同市','阳泉市','长治市','晋城市','朔州市','晋中市','运城市','忻州市','临汾市','吕梁市'], 
  '内蒙古自治区': ['呼和浩特市','包头市','乌海市','赤峰市','通辽市','鄂尔多斯市','呼伦贝尔市','巴彦淖尔市','乌兰察布市'], 
  '辽宁省': ['沈阳市','大连市','鞍山市','抚顺市','本溪市','丹东市','锦州市','营口市','阜新市','辽阳市','盘锦市','铁岭市','朝阳市','葫芦岛市'], 
  '吉林省': ['长春市','吉林市','四平市','辽源市','通化市','白山市','松原市','白城市'], 
  '黑龙江省': ['哈尔滨市','齐齐哈尔市','鸡西市','鹤岗市','双鸭山市','大庆市','伊春市','佳木斯市','七台河市','牡丹江市','黑河市','绥化市'], 
  '江苏省': ['南京市','无锡市','徐州市','常州市','苏州市','南通市','连云港市','淮安市','盐城市','扬州市','镇江市','泰州市','宿迁市'], 
  '浙江省': ['杭州市','宁波市','温州市','嘉兴市','湖州市','绍兴市','金华市','衢州市','舟山市','台州市','丽水市'], 
  '安徽省': ['合肥市','芜湖市','蚌埠市','淮南市','马鞍山市','淮北市','铜陵市','安庆市','黄山市','滁州市','阜阳市','宿州市','六安市','亳州市','池州市','宣城市'], 
  '福建省': ['福州市','厦门市','莆田市','三明市','泉州市','漳州市','南平市','龙岩市','宁德市'], 
  '江西省': ['南昌市','景德镇市','萍乡市','九江市','新余市','鹰潭市','赣州市','吉安市','宜春市','抚州市','上饶市'], 
  '山东省': ['济南市','青岛市','淄博市','枣庄市','东营市','烟台市','潍坊市','济宁市','泰安市','威海市','日照市','临沂市','德州市','聊城市','滨州市','菏泽市'], 
  '河南省': ['郑州市','开封市','洛阳市','平顶山市','安阳市','鹤壁市','新乡市','焦作市','濮阳市','许昌市','漯河市','三门峡市','南阳市','商丘市','信阳市','周口市','驻马店市'], 
  '湖北省': ['武汉市','黄石市','十堰市','宜昌市','襄阳市','鄂州市','荆门市','孝感市','荆州市','黄冈市','咸宁市','随州市'], 
  '湖南省': ['长沙市','株洲市','湘潭市','衡阳市','邵阳市','岳阳市','常德市','张家界市','益阳市','郴州市','永州市','怀化市','娄底市'], 
  '广东省': ['广州市','韶关市','深圳市','珠海市','汕头市','佛山市','江门市','湛江市','茂名市','肇庆市','惠州市','梅州市','汕尾市','河源市','阳江市','清远市','东莞市','中山市','潮州市','揭阳市','云浮市'], 
  '广西壮族自治区': ['南宁市','柳州市','桂林市','梧州市','北海市','防城港市','钦州市','贵港市','玉林市','百色市','贺州市','河池市','来宾市','崇左市'], 
  '海南省': ['海口市','三亚市','三沙市','儋州市'], 
  '四川省': ['成都市','自贡市','攀枝花市','泸州市','德阳市','绵阳市','广元市','遂宁市','内江市','乐山市','南充市','眉山市','宜宾市','广安市','达州市','雅安市','巴中市','资阳市'], 
  '贵州省': ['贵阳市','六盘水市','遵义市','安顺市','毕节市','铜仁市'], 
  '云南省': ['昆明市','曲靖市','玉溪市','保山市','昭通市','丽江市','普洱市','临沧市'], 
  '西藏自治区': ['拉萨市','日喀则市','昌都市','林芝市','山南市','那曲市'], 
  '陕西省': ['西安市','铜川市','宝鸡市','咸阳市','渭南市','延安市','汉中市','榆林市','安康市','商洛市'], 
  '甘肃省': ['兰州市','嘉峪关市','金昌市','白银市','天水市','武威市','张掖市','平凉市','酒泉市','庆阳市','定西市','陇南市'], 
  '青海省': ['西宁市','海东市'], 
  '宁夏回族自治区': ['银川市','石嘴山市','吴忠市','固原市','中卫市'], 
  '新疆维吾尔自治区': ['乌鲁木齐市','克拉玛依市','吐鲁番市','哈密市'], 
  '台湾省': ['台北市','新北市','桃园市','台中市','台南市','高雄市','基隆市','新竹市','嘉义市'], 
  '香港特别行政区': ['香港特别行政区'], 
  '澳门特别行政区': ['澳门特别行政区'] 
};
var MUNICIPALITIES = ['北京市','天津市','上海市','重庆市']; function isMunicipality(p) { return MUNICIPALITIES.indexOf(p) !== -1; }
function fillCountryOptions(selected) { var sel = $('regionCountry'); if (!sel) return; sel.innerHTML = ''; var o0 = document.createElement('option'); o0.value = ''; o0.textContent = '请选择国家 / 地区'; sel.appendChild(o0); for (var i = 0; i < REGION_COUNTRIES.length; i++) { var o = document.createElement('option'); o.value = REGION_COUNTRIES[i]; o.textContent = REGION_COUNTRIES[i]; sel.appendChild(o); } sel.value = (selected && REGION_COUNTRIES.indexOf(selected) !== -1) ? selected : ''; }
function fillProvinceOptions(selected) { var sel = $('regionProvince'); if (!sel) return; sel.innerHTML = ''; var o0 = document.createElement('option'); o0.value = ''; o0.textContent = '请选择省份'; sel.appendChild(o0); var keys = Object.keys(CHINA_PROVINCES); for (var i = 0; i < keys.length; i++) { var o = document.createElement('option'); o.value = keys[i]; o.textContent = keys[i]; sel.appendChild(o); } sel.value = (selected && CHINA_PROVINCES[selected]) ? selected : ''; }
function fillCityOptions(province, selected) { var sel = $('regionCity'); if (!sel) return; sel.innerHTML = ''; var o0 = document.createElement('option'); o0.value = ''; o0.textContent = '请选择城市'; sel.appendChild(o0); var cities = CHINA_PROVINCES[province]; if (!cities) return; for (var i = 0; i < cities.length; i++) { var o = document.createElement('option'); o.value = cities[i]; o.textContent = cities[i]; sel.appendChild(o); } sel.value = (selected && cities.indexOf(selected) !== -1) ? selected : ''; }
function updateRegionVisibility() { var country = $('regionCountry').value; var pw = $('regionProvinceWrap'), cw = $('regionCityWrap'); if (country === '中国') { pw.style.display = 'block'; var p = $('regionProvince').value; cw.style.display = (p && !isMunicipality(p)) ? 'block' : 'none'; } else { pw.style.display = 'none'; cw.style.display = 'none'; } }
function openRegionModal() { if (currentUser === GUEST_NAME) return; var me = getUserObj(currentUser); var cur = (me.region || '').trim(); var country = '', province = '', city = ''; if (cur) { var parts = cur.split(' · '); country = parts[0] || ''; province = parts[1] || ''; city = parts[2] || ''; } fillCountryOptions(country); if (country === '中国' && province) { fillProvinceOptions(province); if (!isMunicipality(province)) fillCityOptions(province, city); else $('regionCity').innerHTML = ''; } else { fillProvinceOptions(''); $('regionCity').innerHTML = ''; } updateRegionVisibility(); $('regionModal').classList.add('show'); }
function closeRegionModal() { $('regionModal').classList.remove('show'); }
if ($('regionCountry')) $('regionCountry').onchange = function () { if (this.value === '中国') fillProvinceOptions(''); updateRegionVisibility(); };
if ($('regionProvince')) $('regionProvince').onchange = function () { if (this.value && !isMunicipality(this.value)) fillCityOptions(this.value, ''); else $('regionCity').innerHTML = ''; updateRegionVisibility(); };
if ($('regionCancel')) $('regionCancel').onclick = closeRegionModal;
if ($('regionModal')) $('regionModal').onclick = function (e) { if (e.target === $('regionModal')) closeRegionModal(); };
if ($('regionSave')) $('regionSave').onclick = async function () { var country = $('regionCountry').value; if (!country) { showAlert({ title: '提示', message: '请选择国家 / 地区', type: 'warn' }); return; } var region = country; if (country === '中国') { var province = $('regionProvince').value; if (province) { region = country + ' · ' + province; if (!isMunicipality(province)) { var city = $('regionCity').value; if (city) region = country + ' · ' + province + ' · ' + city; } } } try { await api('PATCH', '/api/users/' + currentUser, { region: region }); await refreshUsers(); closeRegionModal(); renderProfile(currentUser); } catch (err) { showAlert({ title: '保存失败', message: err.message, type: 'warn' }); } };

function ageSegmentFromBirth(ym) {
  if (!ym) return '';
  var parts = String(ym).split('-'); var y = parseInt(parts[0], 10), mo = parseInt(parts[1], 10);
  if (!y || !mo) return '';
  var now = new Date(); var age = now.getFullYear() - y; if (now.getMonth() + 1 < mo) age--;
  if (age < 12) return '12周岁以下';
  else if (age < 14) return '12周岁及以上，14周岁以下';
  else if (age < 16) return '14周岁及以上，16周岁以下';
  else if (age < 18) return '16周岁及以上，18周岁以下';
  else return '18周岁及以上';
}
function openAgeModal() {
  if (currentUser === GUEST_NAME) return;
  var me = getUserObj(currentUser); var cur = me.age || '';
  $('ageBirthInput').value = ''; setMsg($('ageMsg'), ''); ageSelectedValue = '';
  var opts = document.querySelectorAll('.age-option');
  for (var i = 0; i < opts.length; i++) opts[i].classList.toggle('selected', opts[i].getAttribute('data-age') === cur);
  $('ageModal').classList.add('show');
}
var ageSelectedValue = '';
if ($('ageOptions')) $('ageOptions').onclick = function (e) {
  var b = e.target.closest ? e.target.closest('.age-option') : null; if (!b) return;
  var opts = document.querySelectorAll('.age-option'); for (var i = 0; i < opts.length; i++) opts[i].classList.toggle('selected', opts[i] === b);
  ageSelectedValue = b.getAttribute('data-age'); $('ageBirthInput').value = '';
};
if ($('ageBirthInput')) $('ageBirthInput').oninput = function () { if (this.value) { ageSelectedValue = ''; var opts = document.querySelectorAll('.age-option'); for (var i = 0; i < opts.length; i++) opts[i].classList.remove('selected'); } };
if ($('ageCancel')) $('ageCancel').onclick = function () { $('ageModal').classList.remove('show'); };
if ($('ageSave')) $('ageSave').onclick = async function () {
  var birth = $('ageBirthInput').value.trim(); var ageVal = birth ? ageSegmentFromBirth(birth) : ageSelectedValue;
  if (!ageVal) { setMsg($('ageMsg'), '请选择年龄段或填写出生年月'); return; }
  try { await api('PATCH', '/api/users/' + currentUser, { age: ageVal }); await refreshUsers(); $('ageModal').classList.remove('show'); renderProfile(currentUser); } catch (err) { setMsg($('ageMsg'), err.message); }
};
function openDeleteAccountModal() {
  if (currentUser === GUEST_NAME || currentUser === '系统' || isSuperUser(currentUser)) { showAlert({ title: '提示', message: '该账号不可注销', type: 'warn' }); return; }
  $('deleteAccountPwd').value = ''; setMsg($('deleteAccountMsg'), ''); $('deleteAccountModal').classList.add('show');
  setTimeout(function () { try { $('deleteAccountPwd').focus(); } catch (e) {} }, 50);
}
if ($('deleteAccountCancel')) $('deleteAccountCancel').onclick = function () { $('deleteAccountModal').classList.remove('show'); };
if ($('deleteAccountSubmit')) $('deleteAccountSubmit').onclick = async function () {
  var pwd = $('deleteAccountPwd').value; if (!pwd) { setMsg($('deleteAccountMsg'), '请输入密码'); return; }
  var btn = this; btn.disabled = true; btn.textContent = '注销中...';
  try {
    await api('POST', '/api/account/delete', { password: pwd });
    try { localStorage.removeItem('token'); } catch (e) {}
    currentToken = ''; currentUser = ''; isAdmin = false; allUsers = []; allPosts = []; allNotices = [];
    $('deleteAccountModal').classList.remove('show'); showPage('loginPage');
  } catch (err) { setMsg($('deleteAccountMsg'), err.message); btn.disabled = false; btn.textContent = '确认注销'; }
};

if ($('avatarInput')) {
  $('avatarInput').onchange = function (e) { var file = e.target.files && e.target.files[0]; if (!file) return; if (!file.type || file.type.indexOf('image/') !== 0) { showAlert({ title: '提示', message: '请选择图片文件', type: 'warn' }); e.target.value = ''; return; } resizeImage(file, 240, async function (dataUrl) { try { await api('PATCH', '/api/users/' + currentUser, { avatar: dataUrl }); await refreshUsers(); renderProfile(currentUser); refreshTopAvatar(); } catch (err) { showAlert({ title: '上传失败', message: err.message, type: 'warn' }); } }); e.target.value = ''; };
}
function resizeImage(file, maxSize, callback) { var reader = new FileReader(); reader.onload = function (ev) { var img = new Image(); img.onload = function () { var ratio = Math.min(maxSize / img.width, maxSize / img.height, 1); var w = Math.round(img.width * ratio), h = Math.round(img.height * ratio); var canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h; var ctx = canvas.getContext('2d'); ctx.drawImage(img, 0, 0, w, h); try { callback(canvas.toDataURL('image/jpeg', 0.85)); } catch (err) { callback(ev.target.result); } }; img.onerror = function () { showAlert({ title: '出错了', message: '图片加载失败', type: 'danger' }); }; img.src = ev.target.result; }; reader.onerror = function () { showAlert({ title: '出错了', message: '文件读取失败', type: 'danger' }); }; reader.readAsDataURL(file); }
function refreshTopAvatar() { var avs = document.querySelectorAll('.user-avatar-mini'); for (var i = 0; i < avs.length; i++) applyAvatar(avs[i], currentUser); }

async function loginAs(user) {
  try { localStorage.setItem('token', currentToken); } catch (e) {}
  currentUser = user.username; isAdmin = (user.role === 'super' || user.role === 'admin');
  await refreshUsers(); await refreshPosts(); await refreshNotices(); await refreshTags();
  var names = document.querySelectorAll('.user-name'); for (var i = 0; i < names.length; i++) names[i].textContent = user.username;
  refreshTopAvatar(); if (typeof updateAdminButtons === 'function') updateAdminButtons();
  $('searchInput').value = ''; filterTag = ''; filterKeyword = '';
  renderFilterTabs(); renderTagPicker();
  updateNoticeBadge(); pageHistory = ['homePage'];
  var curPath = location.pathname;
  if (curPath === '/' || curPath === '/login' || curPath === '/register') { try { history.replaceState(null, '', '/main'); } catch (e) {} navigateToPath('/main'); }
  else navigateToPath(curPath);
}

if ($('toRegister')) $('toRegister').onclick = function () { setMsg($('regMsg'), ''); showPage('registerPage'); };
if ($('toLogin')) $('toLogin').onclick = function () { setMsg($('loginMsg'), ''); showPage('loginPage'); };
if ($('regBtn')) $('regBtn').onclick = async function () { var u = $('regUser').value.trim(); var p = $('regPass').value; var p2 = $('regPass2').value; if (u === GUEST_NAME || u === 'shizhuantouya' || u === '系统') { setMsg($('regMsg'), '用户名不可用'); return; } if (u.length < 2) { setMsg($('regMsg'), '用户名至少 2 个字符'); return; } if (p.length < 4) { setMsg($('regMsg'), '密码至少 4 位'); return; } if (p !== p2) { setMsg($('regMsg'), '两次密码不一致'); return; } try { var data = await api('POST', '/api/register', { username: u, password: p }); currentToken = data.token; $('regUser').value = ''; $('regPass').value = ''; $('regPass2').value = ''; await loginAs(data.user); } catch (err) { setMsg($('regMsg'), err.message); } };
var loginMethod = 'username';
function setLoginMethod(method) {
  loginMethod = method;
  var nameBtn = $('loginMethodName'), idBtn = $('loginMethodId');
  if (nameBtn) nameBtn.classList.toggle('active', method === 'username');
  if (idBtn) idBtn.classList.toggle('active', method === 'id');
  var label = $('loginUserLabel'), input = $('loginUser');
  if (method === 'id') {
    if (label) label.textContent = '唯一 ID';
    if (input) input.placeholder = '请输入注册分配的唯一 ID';
  } else {
    if (label) label.textContent = '用户名';
    if (input) input.placeholder = '请输入用户名';
  }
}
if ($('loginMethodName')) $('loginMethodName').onclick = function () { setLoginMethod('username'); };
if ($('loginMethodId')) $('loginMethodId').onclick = function () { setLoginMethod('id'); };
if ($('loginBtn')) $('loginBtn').onclick = async function () { var u = $('loginUser').value.trim(); var p = $('loginPass').value; if (!u || !p) { setMsg($('loginMsg'), '账号或密码不完整'); return; } var body = loginMethod === 'id' ? { id: u, password: p } : { username: u, password: p }; try { var data = await api('POST', '/api/login', body); currentToken = data.token; $('loginUser').value = ''; $('loginPass').value = ''; await loginAs(data.user); } catch (err) { setMsg($('loginMsg'), err.message); } };

document.addEventListener('click', async function (e) {
  var t = e.target.closest ? e.target.closest('[data-action]') : null; if (!t) return; var action = t.getAttribute('data-action');
  if (action === 'theme') toggleTheme(); else if (action === 'notice') { await refreshNotices(); renderNotices(); showPage('noticePage'); }
  else if (action === 'myProfile') { openUserProfile(currentUser, 'homePage'); }
  else if (action === 'admin') { if (typeof renderAdmin === 'function') { await refreshUsers(); await refreshPosts(); renderAdmin(); showPage('adminPage'); } }
  else if (action === 'logout') { showConfirm({ title: '退出账号', message: '确定要退出当前账号吗？', onOk: function () { api('POST', '/api/logout').catch(function(){}); try { localStorage.removeItem('token'); } catch (e) {} currentToken = ''; currentUser = ''; isAdmin = false; allUsers = []; allPosts = []; allNotices = []; filterTag = ''; filterKeyword = ''; adminKeyword = ''; if ($('searchInput')) $('searchInput').value = ''; if ($('postList')) $('postList').innerHTML = ''; if ($('listEnd')) $('listEnd').textContent = ''; if (typeof updateAdminButtons === 'function') updateAdminButtons(); updateNoticeBadge(); setMsg($('loginMsg'), ''); showPage('loginPage'); } }); }
});

if ($('noticeTabs')) $('noticeTabs').onclick = function (e) { var b = e.target.closest ? e.target.closest('.notice-tab') : null; if (!b) return; var tabs = document.querySelectorAll('.notice-tab'); for (var i = 0; i < tabs.length; i++) tabs[i].classList.remove('active'); b.classList.add('active'); noticeTab = b.getAttribute('data-tab'); renderNotices(); };
if ($('filterTabs')) $('filterTabs').onclick = function (e) { var b = e.target.closest ? e.target.closest('.filter-tab') : null; if (!b) return; var tabs = document.querySelectorAll('.filter-tab'); for (var i = 0; i < tabs.length; i++) tabs[i].classList.remove('active'); b.classList.add('active'); filterTag = b.getAttribute('data-tag') || ''; window.scrollTo(0, 0); applyFilter(); };
if ($('homeInstBtn')) $('homeInstBtn').onclick = function () { openInstitutionPicker('home'); };
if ($('homeInstClearBtn')) $('homeInstClearBtn').onclick = function () { homeInstitution = ''; var hd = $('homeInstDisplay'); if (hd) hd.textContent = '全部机构'; this.style.display = 'none'; window.scrollTo(0, 0); applyFilter(); };
if ($('searchInput')) $('searchInput').oninput = debounce(function () { filterKeyword = this.value; window.scrollTo(0, 0); applyFilter(); }, 160);

function switchEditorMode(mode) { editorMode = mode; var btns = document.querySelectorAll('.mode-btn'); for (var i = 0; i < btns.length; i++) { btns[i].classList.toggle('active', btns[i].getAttribute('data-mode') === mode); } $('mdEditorWrap').style.display = (mode === 'markdown') ? '' : 'none'; $('textEditorWrap').style.display = (mode === 'text') ? '' : 'none'; }
function switchMdView(view) { mdView = view; var segs = document.querySelectorAll('#postViewSwitch .view-seg'); for (var i = 0; i < segs.length; i++) segs[i].classList.toggle('active', segs[i].getAttribute('data-view') === view); var isEdit = (view === 'edit'); $('mdToolbar').style.display = isEdit ? '' : 'none'; $('mdEditArea').style.display = isEdit ? '' : 'none'; $('mdPreviewArea').style.display = isEdit ? 'none' : ''; if (!isEdit) updateMdPreview(); }
function updateMdPreview() { var ta = $('mdEditArea'); if (!ta) return; $('mdPreviewArea').innerHTML = safeMd(ta.value); }
function insertMd(before, after, placeholder) { var ta = $('mdEditArea'); if (!ta) return; var start = ta.selectionStart; var end = ta.selectionEnd; var text = ta.value; var selected = text.slice(start, end) || placeholder || ''; var insert = before + selected + after; ta.value = text.slice(0, start) + insert + text.slice(end); var newStart = start + before.length; var newEnd = newStart + selected.length; ta.focus(); ta.setSelectionRange(newStart, newEnd); if (mdView === 'preview') updateMdPreview(); }
function insertImageMd(url) { var ta = $('mdEditArea'); if (!ta) return; var start = ta.selectionStart; var text = ta.value; var md = '![图片](' + url + ')'; ta.value = text.slice(0, start) + md + text.slice(start); var pos = start + md.length; ta.focus(); ta.setSelectionRange(pos, pos); if (mdView === 'preview') updateMdPreview(); }
function renderTextImageGrid() { var grid = $('imageGrid'); if (!grid) return; grid.innerHTML = ''; textImages.forEach(function (url, i) { var cell = el('div', 'img-cell'); cell.style.backgroundImage = 'url(' + url + ')'; var del = el('button', 'img-del', '×'); del.type = 'button'; del.onclick = function (e) { e.stopPropagation(); textImages.splice(i, 1); renderTextImageGrid(); }; cell.appendChild(del); grid.appendChild(cell); }); if (textImages.length < 9) { var add = el('button', 'img-add-cell', '+'); add.type = 'button'; add.onclick = function () { $('postImageInput').click(); }; grid.appendChild(add); } }
function readFileAsDataURL(file) { return new Promise(function (resolve, reject) { var reader = new FileReader(); reader.onload = function (ev) { resolve(ev.target.result); }; reader.onerror = function () { reject(new Error('文件读取失败')); }; reader.readAsDataURL(file); }); }

function resetEditor() { if (!$('postTitle')) return; $('postTitle').value = ''; $('mdEditArea').value = ''; $('mdPreviewArea').innerHTML = ''; $('textArea').value = ''; textImages = []; renderTextImageGrid(); setMsg($('editorMsg'), ''); editorTag = ''; postInstitutions = []; var pd = $('postInstDisplay'); if (pd) pd.textContent = '未选择机构'; postVisibility = 'all'; var pvs = $('postVisibilitySel'); if (pvs) pvs.value = 'all'; var opts = document.querySelectorAll('.tag-option'); for (var i = 0; i < opts.length; i++) opts[i].classList.remove('selected'); switchEditorMode('markdown'); switchMdView('edit'); }
if ($('newPostBtn')) $('newPostBtn').onclick = function () { if (!isSuperUser(currentUser) && currentUser !== '系统') { var me = allUsers.find(function (x) { return x.username === currentUser; }); if (me && me.ban) { showAlert({ title: '无法发帖', message: '你被禁言至 ' + fullTime(me.ban.until) + '，暂时无法发帖和评论', type: 'warn' }); return; } } resetEditor(); showPage('editorPage'); setTimeout(function () { $('postTitle').focus(); }, 50); };
if ($('homeMapListBtn')) $('homeMapListBtn').onclick = function () { if (typeof openMapAdmin === 'function') openMapAdmin(); };

var modeBtns = document.querySelectorAll('.mode-btn'); for (var mi = 0; mi < modeBtns.length; mi++) { modeBtns[mi].onclick = function () { switchEditorMode(this.getAttribute('data-mode')); }; }
var viewSegs = document.querySelectorAll('#postViewSwitch .view-seg'); for (var vsi = 0; vsi < viewSegs.length; vsi++) { viewSegs[vsi].onclick = function () { switchMdView(this.getAttribute('data-view')); }; }
if ($('mdToolbar')) { $('mdToolbar').onclick = function (e) { var b = e.target.closest ? e.target.closest('button[data-md]') : null; if (!b) return; var action = b.getAttribute('data-md'); if (action === 'h1') insertMd('# ', '\n', '标题'); else if (action === 'h2') insertMd('## ', '\n', '标题'); else if (action === 'h3') insertMd('### ', '\n', '标题'); else if (action === 'bold') insertMd('**', '**', '加粗文字'); else if (action === 'italic') insertMd('*', '*', '斜体文字'); else if (action === 'strike') insertMd('~~', '~~', '删除线'); else if (action === 'link') insertMd('[', '](https://)', '链接文字'); else if (action === 'image') $('postImageInput').click(); else if (action === 'code') insertMd('`', '`', '代码'); else if (action === 'quote') insertMd('> ', '\n', '引用'); else if (action === 'list') insertMd('- ', '\n', '列表项'); else if (action === 'hr') insertMd('\n---\n', ''); }; }
if ($('mdEditArea')) { $('mdEditArea').oninput = function () { if (mdView === 'preview') updateMdPreview(); }; attachMention($('mdEditArea')); }
if ($('textArea')) { attachMention($('textArea')); }
if ($('postImageInput')) { $('postImageInput').onchange = async function (e) { var files = e.target.files ? Array.prototype.slice.call(e.target.files) : []; if (!files.length) return; var targetMode = editorMode; e.target.value = ''; for (var i = 0; i < files.length; i++) { var file = files[i]; if (!file.type || file.type.indexOf('image/') !== 0) continue; if (file.size > 5 * 1024 * 1024) { showAlert({ title: '提示', message: '图片「' + file.name + '」超过 5MB，已跳过', type: 'warn' }); continue; } try { var dataUrl = await readFileAsDataURL(file); var r = await api('POST', '/api/upload', { data: dataUrl }); if (targetMode === 'text') { if (textImages.length >= 9) { showAlert({ title: '提示', message: '最多 9 张图片', type: 'warn' }); break; } textImages.push(r.url); renderTextImageGrid(); } else { insertImageMd(r.url); } } catch (err) { showAlert({ title: '上传失败', message: err.message, type: 'warn' }); } } }; }
if ($('tagPicker')) $('tagPicker').onclick = function (e) { var b = e.target.closest ? e.target.closest('.tag-option') : null; if (!b) return; var opts = document.querySelectorAll('.tag-option'); for (var i = 0; i < opts.length; i++) opts[i].classList.remove('selected'); b.classList.add('selected'); editorTag = b.getAttribute('data-tag'); setMsg($('editorMsg'), ''); };
if ($('cancelBtn')) $('cancelBtn').onclick = function () { resetEditor(); showPage('homePage'); };
if ($('cancelTopBtn')) $('cancelTopBtn').onclick = function () { resetEditor(); showPage('homePage'); };
if ($('postInstBtn')) $('postInstBtn').onclick = function () { openInstitutionPicker('post'); };
if ($('postVisibilitySel')) $('postVisibilitySel').onchange = function () { postVisibility = this.value; };

if ($('publishBtn')) $('publishBtn').onclick = async function () { var title = $('postTitle').value.trim(); if (!title) { setMsg($('editorMsg'), '请填写标题'); return; } if (!editorTag) { setMsg($('editorMsg'), '请选择类型'); return; } var payload = { title: title, tag: editorTag, institutions: postInstitutions, visibility: postVisibility }; if (editorMode === 'markdown') { var body = $('mdEditArea').value.trim(); if (!body) { setMsg($('editorMsg'), '请填写正文'); return; } payload.body = body; payload.contentType = 'markdown'; } else { var body2 = $('textArea').value.trim(); if (!body2 && textImages.length === 0) { setMsg($('editorMsg'), '请填写正文或添加图片'); return; } payload.body = body2; payload.contentType = 'text'; payload.images = textImages.slice(); } try { await api('POST', '/api/posts', payload); await refreshPosts(); resetEditor(); filterTag = ''; filterKeyword = ''; $('searchInput').value = ''; var tabs = document.querySelectorAll('.filter-tab'); for (var i = 0; i < tabs.length; i++) tabs[i].classList.toggle('active', tabs[i].getAttribute('data-tag') === ''); showPage('homePage'); applyFilter(); } catch (err) { setMsg($('editorMsg'), err.message); } };

if ($('detailBackBtn')) $('detailBackBtn').onclick = function () { goBackPage(); };
if ($('noticeBackBtn')) $('noticeBackBtn').onclick = function () { goBackPage(); };
if ($('profileBackBtn')) $('profileBackBtn').onclick = function () { goBackPage(); };
if ($('adminBackBtn')) $('adminBackBtn').onclick = function () { goBackPage(); };

if ($('noticeReadAllBtn')) $('noticeReadAllBtn').onclick = async function () { try { await api('POST', '/api/notices/read-all', { tab: noticeTab }); } catch (e) {} await refreshNotices(); updateNoticeBadge(); renderNotices(); };

if ($('institutionSearchInput')) { $('institutionSearchInput').oninput = debounce(function () { renderInstitutionList(this.value); }, 150); }
if ($('noticeSearchInput')) { $('noticeSearchInput').oninput = debounce(function () { noticeKeyword = this.value; renderNotices(); }, 200); }
if ($('institutionConfirmBtn')) $('institutionConfirmBtn').onclick = function () { confirmInstitutionSelection(); };
if ($('institutionClearBtn')) $('institutionClearBtn').onclick = function () { institutionPickerSelection = []; renderInstitutionList($('institutionSearchInput') ? $('institutionSearchInput').value : ''); renderInstitutionSelection(); };
if ($('institutionModal')) $('institutionModal').onclick = function (e) { if (e.target === $('institutionModal')) $('institutionModal').classList.remove('show'); };

var _mentionPopup = null, _mentionTarget = null;
function _mentionEl() { if (!_mentionPopup) { _mentionPopup = el('div', 'mention-popup'); _mentionPopup.style.display = 'none'; document.body.appendChild(_mentionPopup); } return _mentionPopup; }
function _mentionQuery(ta) {
  var val = ta.value, pos = ta.selectionStart || 0; var before = val.slice(0, pos);
  var idx = before.lastIndexOf('@'); if (idx === -1) return null;
  var after = before.slice(idx + 1); if (after.indexOf(' ') !== -1 || after.indexOf('\n') !== -1) return null;
  return after;
}
function _hideMention() { if (_mentionPopup) _mentionPopup.style.display = 'none'; _mentionTarget = null; }
function _showMention(ta) {
  var q = _mentionQuery(ta); if (q === null) { _hideMention(); return; }
  _mentionTarget = ta;
  var users = allUsers.filter(function (u) { if (u.username === currentUser || u.deleted || u.username === '系统' || u.username === GUEST_NAME) return false; if (q && u.username.toLowerCase().indexOf(q.toLowerCase()) !== 0) return false; return true; });
  var popup = _mentionEl();
  if (users.length === 0) { popup.style.display = 'none'; return; }
  popup.innerHTML = '';
  users.slice(0, 8).forEach(function (u) { var item = el('div', 'mention-item', '@' + u.username); item.onmousedown = function (e) { e.preventDefault(); _pickMention(u.username); }; popup.appendChild(item); });
  var rect = ta.getBoundingClientRect();
  popup.style.left = rect.left + 'px'; popup.style.top = (rect.bottom + window.scrollY) + 'px';
  popup.style.width = Math.max(rect.width, 200) + 'px'; popup.style.display = 'block';
}
function _pickMention(name) {
  if (!_mentionTarget) return; var ta = _mentionTarget;
  var val = ta.value, pos = ta.selectionStart || 0; var before = val.slice(0, pos);
  var idx = before.lastIndexOf('@'); if (idx === -1) { _hideMention(); return; }
  ta.value = val.slice(0, idx) + '@' + name + ' ' + val.slice(pos);
  var cursor = idx + name.length + 2; ta.focus(); try { ta.setSelectionRange(cursor, cursor); } catch (e) {}
  _hideMention();
}
function attachMention(ta) {
  if (!ta || ta.getAttribute('data-mention')) return; ta.setAttribute('data-mention', '1');
  ta.addEventListener('input', function () { var q = _mentionQuery(ta); if (q !== null) _showMention(ta); else _hideMention(); });
  ta.addEventListener('blur', function () { setTimeout(_hideMention, 200); });
  ta.addEventListener('keydown', function (e) { if (e.key === 'Escape') _hideMention(); });
}
document.addEventListener('click', function (e) { if (_mentionPopup && !_mentionPopup.contains(e.target)) _hideMention(); });

setupObserver(); applyTheme(getTheme());
(async function () { try { var token = localStorage.getItem('token'); if (token) { currentToken = token; var me = await api('GET', '/api/me'); await loginAs(me); } else { history.replaceState(null, '', '/login'); showPage('loginPage', false); } } catch (e) { try { localStorage.removeItem('token'); } catch (err) {} history.replaceState(null, '', '/login'); showPage('loginPage', false); } })();