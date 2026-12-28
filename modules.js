var checkinTimer = null; var checkinKeyword = ''; var memberKeyword = ''; var currentChatUser = ''; var communityTab = 'members';

function renderCheckin() {
  var list = $('checkinList'); if (!list) return; list.innerHTML = ''; var kw = checkinKeyword.trim().toLowerCase();
  var checkinPosts = allPosts.filter(function (p) { if (p.tag !== '打卡器') return false; if (kw) { var matchTitle = p.title.toLowerCase().indexOf(kw) !== -1; var matchAuthor = p.author.toLowerCase().indexOf(kw) !== -1; var matchReason = p.checkin && p.checkin.reason && p.checkin.reason.toLowerCase().indexOf(kw) !== -1; if (!matchTitle && !matchAuthor && !matchReason) return false; } return true; });
  checkinPosts.sort(function(a, b) { return b.time - a.time; });
  var now = Date.now(); var myActiveCheckins = allPosts.filter(function (p) { return p.tag === '打卡器' && p.author === currentUser && p.checkin && p.checkin.status === 'active' && p.checkin.nextDueAt && now < p.checkin.nextDueAt; });
  var batchBtn = $('batchCheckinBtn'); if (batchBtn) { if (myActiveCheckins.length > 0) { batchBtn.style.display = 'block'; batchBtn.textContent = '一键打卡 (' + myActiveCheckins.length + ')'; } else { batchBtn.style.display = 'none'; } }
  if (checkinPosts.length === 0) { list.appendChild(el('div', 'empty-post', '暂无打卡器')); return; }
  checkinPosts.forEach(function (post) {
    var ci = post.checkin; if (!ci) return; var isMine = (post.author === currentUser); var isActive = ci.status === 'active' && ci.nextDueAt && now < ci.nextDueAt;
    var card = el('div', 'checkin-card'); var head = el('div', 'checkin-card-head'); var titleStr = post.title; if (titleStr === post.author + '的打卡') { titleStr = '“' + post.author + '”的打卡'; }
    head.appendChild(el('div', 'checkin-card-title', titleStr));
    var statusText = '监控中', statusCls = 'active';
    if (!isActive) { if (ci.status === 'cancelled') { statusText = '已取消'; statusCls = 'cancelled'; } else { statusText = '已中断'; statusCls = 'interrupted'; card.style.borderColor = 'var(--danger)'; } }
    head.appendChild(el('span', 'checkin-card-status ' + statusCls, statusText)); card.appendChild(head);
    var info = el('div', 'checkin-card-info'); var meta = el('div', 'checkin-card-meta'); meta.appendChild(document.createTextNode('发起人：')); meta.appendChild(inlineAvatar(post.author)); var a = el('span', null, post.author); makeNameClickable(a, post.author, 'checkinPage'); meta.appendChild(a); info.appendChild(meta);
    var d = Math.floor(ci.intervalMinutes / 1440), h = Math.floor((ci.intervalMinutes % 1440) / 60), m = ci.intervalMinutes % 60; var intervalText = '每 '; if (d > 0) intervalText += d + ' 天 '; if (h > 0) intervalText += h + ' 小时 '; if (m > 0) intervalText += m + ' 分钟'; if (intervalText === '每 ') intervalText += '0 分钟';
    info.appendChild(el('div', 'checkin-card-meta', '频率：' + intervalText));
    if (ci.reason) info.appendChild(el('div', 'checkin-card-reason', '原因：' + ci.reason));
    card.appendChild(info);
    var footer = el('div', 'checkin-card-footer'); var timeDiv = el('div', 'checkin-card-time');
    if (isActive) { timeDiv.innerHTML = '距离断联：<span class="cd-txt" style="color:var(--danger); font-weight:700;">---</span>'; timeDiv.setAttribute('data-due', ci.nextDueAt); } else if (ci.status === 'interrupted' && ci.interruptedAt) { timeDiv.style.color = 'var(--danger)'; timeDiv.textContent = '中断于 ' + fullTime(ci.interruptedAt); } else if (ci.status === 'cancelled') { timeDiv.textContent = '已取消'; }
    footer.appendChild(timeDiv);
    var actions = el('div', 'checkin-card-actions');
    if (isMine && isActive) { var btn = el('button', 'checkin-card-btn', '立即打卡'); btn.type = 'button'; btn.onclick = async function (e) { e.stopPropagation(); btn.disabled = true; btn.textContent = '打卡中...'; try { await api('POST', '/api/posts/' + post.id + '/checkin'); await refreshPosts(); renderCheckin(); } catch (err) { showAlert({ title: '打卡失败', message: err.message, type: 'warn' }); btn.disabled = false; btn.textContent = '立即打卡'; } }; actions.appendChild(btn); }
    if (ci.status === 'interrupted') { var alertPost = allPosts.find(function (p) { return p.tag === '系统' && p.refPostId === post.id; }); if (alertPost) { var alertBtn = el('button', 'checkin-card-btn-ghost', '断联警报'); alertBtn.type = 'button'; alertBtn.style.color = 'var(--danger)'; alertBtn.style.borderColor = 'var(--danger)'; alertBtn.onclick = function (e) { e.stopPropagation(); openDetail(alertPost.id, 'checkinPage'); }; actions.appendChild(alertBtn); } }
    var detailBtn = el('button', 'checkin-card-btn-ghost', '查看详情'); detailBtn.type = 'button'; detailBtn.onclick = function (e) { e.stopPropagation(); openDetail(post.id, 'checkinPage'); }; actions.appendChild(detailBtn);
    if (canDeletePost(post)) {
      var delBtn = el('button', 'checkin-card-btn-ghost danger', '删除'); delBtn.type = 'button';
      delBtn.onclick = async function (e) {
        e.stopPropagation();
        if (post.tag === '打卡器' && !isSuperUser(currentUser) && !isNormalAdmin(currentUser)) { var pwd = prompt('请输入取消口令以删除该打卡器：'); if (!pwd) return; try { await api('DELETE', '/api/posts/' + post.id, { password: pwd }); await refreshPosts(); renderCheckin(); } catch (err) { showAlert({ title: '删除失败', message: err.message, type: 'warn' }); } } else { try { await api('DELETE', '/api/posts/' + post.id); await refreshPosts(); renderCheckin(); } catch (err) { showAlert({ title: '删除失败', message: err.message, type: 'warn' }); } }
      }; actions.appendChild(delBtn);
    }
    footer.appendChild(actions); card.appendChild(footer); card.onclick = function () { openDetail(post.id, 'checkinPage'); }; list.appendChild(card);
  }); updateCheckinCountdowns();
}

function updateCheckinCountdowns() {
  var now = Date.now(), hasExpired = false, nodes = document.querySelectorAll('.checkin-card-time[data-due]');
  for (var i = 0; i < nodes.length; i++) {
    var node = nodes[i], dueAt = parseInt(node.getAttribute('data-due')), cdTxt = node.querySelector('.cd-txt'); if (!cdTxt) continue; var diff = dueAt - now;
    if (diff <= 0) { hasExpired = true; cdTxt.textContent = '00分00秒'; continue; }
    var sec = Math.floor(diff / 1000), day = Math.floor(sec / 86400), hr = Math.floor((sec % 86400) / 3600), min = Math.floor((sec % 3600) / 60);
    var str = ''; if (day > 0) str += day + '天'; if (hr > 0) str += hr + '时'; str += min + '分' + (sec % 60) + '秒';
    cdTxt.style.opacity = (sec <= 10) ? (sec % 2 === 0 ? '0.5' : '1') : '1'; cdTxt.textContent = str;
  }
  if (hasExpired) refreshPosts().then(renderCheckin).catch(function (e) { console.warn(e); });
}
if ($('checkinSearchInput')) { $('checkinSearchInput').value = checkinKeyword; $('checkinSearchInput').oninput = debounce(function () { checkinKeyword = this.value; renderCheckin(); }, 200); }
if ($('batchCheckinBtn')) {
  $('batchCheckinBtn').onclick = async function () {
    var btn = this; if (btn.disabled) return; var myActive = allPosts.filter(function(p) { return p.author === currentUser && p.tag === '打卡器' && p.checkin && p.checkin.status === 'active'; }); if (myActive.length === 0) return;
    btn.disabled = true; btn.textContent = '打卡中...'; var successCount = 0, failCount = 0;
    for (var i = 0; i < myActive.length; i++) { try { await api('POST', '/api/posts/' + myActive[i].id + '/checkin'); successCount++; } catch (err) { failCount++; } }
    await refreshPosts(); renderCheckin(); btn.disabled = false;
    if (failCount > 0) { showAlert({ title: '部分打卡失败', message: '成功 ' + successCount + ' 个，失败 ' + failCount + ' 个', type: 'warn' }); } else if (successCount > 0) { showAlert({ title: '一键打卡成功', message: '已完成 ' + successCount + ' 个打卡', type: 'info' }); }
  };
}
if ($('newCheckinBtn')) {
  $('newCheckinBtn').onclick = function () {
    if (!isSuperUser(currentUser) && currentUser !== '系统') { var me = allUsers.find(function (x) { return x.username === currentUser; }); if (me && me.ban) { showAlert({ title: '无法发起', message: '你被禁言至 ' + fullTime(me.ban.until) + '，暂时无法发起打卡', type: 'warn' }); return; } }
    $('ncDays').value = '0'; $('ncHours').value = '0'; $('ncMinutes').value = '0'; $('ncReason').value = ''; $('ncCancelPwd').value = ''; $('ncAlert').value = ''; setMsg($('ncMsg'), ''); $('newCheckinModal').classList.add('show'); setTimeout(function () { $('ncDays').focus(); }, 50);
  };
}
if ($('ncCancel')) $('ncCancel').onclick = function () { $('newCheckinModal').classList.remove('show'); };
if ($('newCheckinModal')) $('newCheckinModal').onclick = function (e) { if (e.target === $('newCheckinModal')) $('newCheckinModal').classList.remove('show'); };
if ($('ncSubmit')) {
  $('ncSubmit').onclick = async function () {
    var payload = { title: currentUser + '的打卡', tag: '打卡器', intervalDays: parseInt($('ncDays').value, 10) || 0, intervalHours: parseInt($('ncHours').value, 10) || 0, intervalMinutes: parseInt($('ncMinutes').value, 10) || 0, reason: $('ncReason').value.trim(), cancelPassword: $('ncCancelPwd').value, alertText: $('ncAlert').value.trim() };
    try { await api('POST', '/api/posts', payload); await refreshPosts(); $('newCheckinModal').classList.remove('show'); renderCheckin(); } catch (err) { setMsg($('ncMsg'), err.message); }
  };
}
var cancelCheckinPost = null;
function openCancelCheckinModal(post) { cancelCheckinPost = post; var info = $('cancelCheckinInfo'); info.innerHTML = ''; info.appendChild(makeInfoRow('打卡器', post.title, true)); $('cancelCheckinPwd').value = ''; $('cancelCheckinModal').classList.add('show'); setTimeout(function () { $('cancelCheckinPwd').focus(); }, 50); }
if ($('cancelCheckinCancel')) $('cancelCheckinCancel').onclick = function () { $('cancelCheckinModal').classList.remove('show'); cancelCheckinPost = null; };
if ($('cancelCheckinModal')) $('cancelCheckinModal').onclick = function (e) { if (e.target === $('cancelCheckinModal')) { $('cancelCheckinModal').classList.remove('show'); cancelCheckinPost = null; } };
if ($('cancelCheckinSubmit')) {
  $('cancelCheckinSubmit').onclick = async function () {
    if (!cancelCheckinPost) return; var pwd = $('cancelCheckinPwd').value; if (!pwd) { showAlert({ title: '提示', message: '请输入取消口令', type: 'warn' }); return; }
    try { var pid = cancelCheckinPost.id; await api('POST', '/api/posts/' + pid + '/cancel-checkin', { password: pwd }); $('cancelCheckinModal').classList.remove('show'); cancelCheckinPost = null; await refreshPosts(); openDetail(pid, detailFromPage); } catch (err) { showAlert({ title: '取消失败', message: err.message, type: 'warn' }); }
  };
}

var mapChartInstance = null, mapGeoCache = null, mapCountCache = null, mapMode = 'all';
function renderMap() {
  var el2 = $('mapContent'); if (!el2) return; if (typeof echarts === 'undefined') { el2.innerHTML = '<div class="empty-post">地图库加载失败，检查网络</div>'; return; }
  if (mapChartInstance) { mapChartInstance.dispose(); mapChartInstance = null; } el2.innerHTML = ''; if (mapGeoCache && mapCountCache) { drawMap(); return; }
  Promise.all([ fetch('/provinces.json').then(function (r) { return r.json(); }), api('GET', '/api/map-data') ]).then(function (res2) { mapGeoCache = res2[0]; mapCountCache = res2[1]; if (!mapCountCache || (!mapCountCache.all && !mapCountCache.active)) { el2.innerHTML = '<div class="empty-post">地图数据格式错误，请重启服务器</div>'; return; } drawMap(); }).catch(function (err) { el2.innerHTML = '<div class="empty-post">地图数据加载失败</div>'; console.warn(err); });
}
function drawMap() {
  var el2 = $('mapContent'); var geo = mapGeoCache; var counts = (mapMode === 'active' ? mapCountCache.active : mapCountCache.all) || {};
  geo.features.forEach(function (f) { if (!f.properties) f.properties = {}; if (!f.properties.name && f.properties['地名']) f.properties.name = f.properties['地名']; }); echarts.registerMap('china', geo);
  var seriesData = Object.keys(counts).map(function (name) { return { name: name, value: counts[name] }; }); var maxVal = 1; seriesData.forEach(function (d) { if (d.value > maxVal) maxVal = d.value; });
  var _dark = (getTheme() === 'dark'); var _rangeColors = _dark ? ['#132a4a', '#2563eb', '#7dd3fc'] : ['#e0f2fe', '#38bdf8', '#0369a1']; var _emphasisArea = _dark ? '#1d4ed8' : '#fbbf24'; var _labelColor = _dark ? '#e2e8f0' : '#1e293b'; var _vmTextColor = _dark ? '#cbd5e1' : '#1e293b'; var _bgColor = _dark ? '#0b1220' : 'transparent';
  if (mapChartInstance) { mapChartInstance.dispose(); mapChartInstance = null; } mapChartInstance = echarts.init(el2);
  mapChartInstance.setOption({ backgroundColor: _bgColor, textStyle: { color: _labelColor }, tooltip: { trigger: 'item', formatter: function (p) { var v = p.value; if (isNaN(v) || v === undefined) v = 0; return p.name + '<br/>' + v + ' 所机构'; } }, visualMap: { min: 0, max: maxVal, left: 20, bottom: 20, text: ['多', '少'], calculable: true, textStyle: { color: _vmTextColor }, inRange: { color: _rangeColors } }, series: [{ type: 'map', map: 'china', layoutCenter: ['50%', '65%'], layoutSize: '120%', roam: true, itemStyle: _dark ? { areaColor: '#132a4a', borderColor: '#94a3b8', borderWidth: 0.6 } : { borderColor: '#94a3b8', borderWidth: 0.6 }, label: { show: false, color: _labelColor }, emphasis: { label: { show: true, color: _labelColor }, itemStyle: { areaColor: _emphasisArea } }, data: seriesData }] });
}
if ($('mapSwitch')) { $('mapSwitch').onclick = function (e) { var b = e.target.closest ? e.target.closest('button[data-mode]') : null; if (!b) return; var mode = b.getAttribute('data-mode'); if (mode === mapMode) return; mapMode = mode; var btns = this.querySelectorAll('button'); for (var i = 0; i < btns.length; i++) btns[i].classList.toggle('active', btns[i] === b); if (mapChartInstance && mapGeoCache && mapCountCache) drawMap(); }; }

function expandMapSearch() { $('mapSearchWrap').classList.add('expanded'); } function collapseMapSearch() { $('mapSearchWrap').classList.remove('expanded'); }
var runMapSearch = debounce(function (q) { doMapSearch(q); }, 180);
if ($('mapSearchInput')) { $('mapSearchInput').oninput = function () { var q = this.value.trim(); $('mapSearchWrap').classList.toggle('has-input', q.length > 0); runMapSearch(q); }; $('mapSearchInput').onfocus = function () { if (this.value.trim()) expandMapSearch(); }; $('mapSearchInput').onclick = function () { if (this.value.trim()) expandMapSearch(); }; }
if ($('mapSearchClear')) { $('mapSearchClear').onclick = function (e) { e.stopPropagation(); $('mapSearchInput').value = ''; $('mapSearchWrap').classList.remove('has-input'); collapseMapSearch(); $('mapSearchList').innerHTML = ''; }; }
document.addEventListener('click', function (e) { var wrap = $('mapSearchWrap'); if (!wrap) return; if (!wrap.contains(e.target)) collapseMapSearch(); });
async function doMapSearch(q) { var list = $('mapSearchList'); if (!list) return; if (!q) { list.innerHTML = ''; collapseMapSearch(); return; } expandMapSearch(); list.innerHTML = '<div class="empty-comment">搜索中...</div>'; try { var data = await api('GET', '/api/map-search?q=' + encodeURIComponent(q)); renderMapSearchResults(data.results || []); } catch (err) { list.innerHTML = '<div class="empty-comment">搜索失败：' + err.message + '</div>'; } }
function renderMapSearchResults(results) { var list = $('mapSearchList'); list.innerHTML = ''; if (!results.length) { list.appendChild(el('div', 'empty-comment', '没有匹配的机构')); return; } list.appendChild(el('div', 'map-search-count', '共 ' + results.length + ' 条')); for (var i = 0; i < results.length; i++) { var r = results[i]; var card = el('div', 'map-result-card'); var head = el('div', 'map-result-head'); head.appendChild(el('div', 'map-result-title', r.title)); var tag = el('span', 'map-result-tag ' + (r.cancelled ? 'cancelled' : 'active'), r.cancelled ? '注销' : '现存'); head.appendChild(tag); card.appendChild(head); if (r.rest) card.appendChild(el('div', 'map-result-body', r.rest)); list.appendChild(card); } }

var mapAdminAllEntries = [], mapAdminKeyword = '', mapAdminFiltered = [], mapAdminRendered = 0;
var MAP_ADMIN_PAGE = 60;
function openMapAdmin() { renderMapAdmin(); showPage('mapAdminPage'); }
async function renderMapAdmin() {
  var content = $('mapAdminContent'); if (!content) return; content.innerHTML = '<div class="empty-comment">加载中...</div>';
  try {
    var data = await api('GET', '/api/map-entries'); mapAdminAllEntries = data.entries || []; content.innerHTML = '';
    var head = el('div', 'map-admin-head'); head.appendChild(el('h2', null, '机构列表')); head.appendChild(el('div', 'map-admin-count', ''));
    var rightArea = el('div', 'map-admin-head-right');
    if (isAdmin) { var addBtn = el('button', 'btn-publish', '+ 添加条目'); addBtn.type = 'button'; addBtn.onclick = function () { openMapEntryModal(null); }; rightArea.appendChild(addBtn); }
    head.appendChild(rightArea); content.appendChild(head);
    var list = el('div', 'map-admin-list'); list.id = 'mapAdminList'; content.appendChild(list); renderMapAdminList();
    var si = $('mapAdminSearchInput'); if (si) { si.value = mapAdminKeyword; si.oninput = function () { mapAdminKeyword = this.value.trim().toLowerCase(); renderMapAdminList(); }; }
  } catch (err) { content.innerHTML = ''; content.appendChild(el('div', 'empty-post', '加载失败：' + err.message)); }
}
function renderMapAdminList() {
  var list = $('mapAdminList'); if (!list) return; list.innerHTML = ''; var kw = mapAdminKeyword; var filteredEntries = []; var kwForRequired = kw; var excluded = [];
  var exMatches = kw.match(/-\S+/g); if (exMatches) { exMatches.forEach(function(m) { excluded.push(m.slice(1).toLowerCase()); kwForRequired = kwForRequired.replace(m, ' '); }); }
  var required = kwForRequired.split(/[\s+]+/).filter(Boolean).map(function(s) { return s.toLowerCase(); });
  mapAdminAllEntries.forEach(function (entry) {
    var hay = ((entry.name || '') + ' ' + (entry.info || '')).toLowerCase(); var match = true;
    for (var i = 0; i < required.length; i++) { if (hay.indexOf(required[i]) === -1) { match = false; break; } }
    if (match) { for (var j = 0; j < excluded.length; j++) { if (hay.indexOf(excluded[j]) !== -1) { match = false; break; } } }
    if (match) filteredEntries.push(entry);
  });
  var countEl = document.querySelector('.map-admin-count'); if (countEl) { countEl.textContent = '共 ' + mapAdminAllEntries.length + ' 条' + (kw ? '，筛选出 ' + filteredEntries.length + ' 条' : ''); }
  mapAdminFiltered = filteredEntries; mapAdminRendered = 0;
  if (filteredEntries.length === 0) { list.appendChild(el('div', 'empty-post', '没有匹配的条目')); return; }
  mapAdminLoadMore();
}
function buildMapAdminItem(entry, idx) {
  var elItem = el('div', 'map-admin-item'); elItem.style.cursor = 'pointer'; elItem.appendChild(el('div', 'map-admin-idx', String(idx + 1))); var textWrap = el('div', 'map-admin-text');
  var titleRow = el('div'); titleRow.style.marginBottom = '4px'; titleRow.appendChild(el('b', null, entry.name || '（无名称）'));
  if (entry.cancelled) { var tag = el('span', 'tag-badge', '已注销'); tag.setAttribute('data-tag', '系统'); tag.style.marginLeft = '8px'; titleRow.appendChild(tag); }
  var rc = el('span', null, '相关帖子 ' + (entry.relatedCount || 0) + ' 篇'); rc.style.fontSize = '12px'; rc.style.color = 'var(--text-dim)'; rc.style.marginLeft = '8px'; titleRow.appendChild(rc);
  textWrap.appendChild(titleRow);
  if (entry.info) { var infoDiv = el('div'); infoDiv.style.fontSize = '12px'; infoDiv.style.color = 'var(--text-muted)'; infoDiv.textContent = entry.info; textWrap.appendChild(infoDiv); }
  elItem.appendChild(textWrap);
  if (isAdmin) { var actions = el('div', 'map-admin-actions');
    var editBtn = el('button', 'admin-toggle-btn', '编辑'); editBtn.type = 'button'; editBtn.onclick = function (e) { e.stopPropagation(); openMapEntryModal(entry); }; actions.appendChild(editBtn);
    var delBtn = el('button', 'admin-toggle-btn warn', '删除'); delBtn.type = 'button'; delBtn.onclick = function (e) { e.stopPropagation(); deleteMapEntry(entry); }; actions.appendChild(delBtn);
    elItem.appendChild(actions);
  }
  elItem.onclick = function () { openInstitutionDetail(entry.id); };
  return elItem;
}
function mapAdminLoadMore() {
  var list = $('mapAdminList'); if (!list) return;
  if (mapAdminRendered >= mapAdminFiltered.length) return;
  var frag = document.createDocumentFragment();
  var end = Math.min(mapAdminRendered + MAP_ADMIN_PAGE, mapAdminFiltered.length);
  for (var i = mapAdminRendered; i < end; i++) frag.appendChild(buildMapAdminItem(mapAdminFiltered[i], i));
  list.appendChild(frag);
  mapAdminRendered = end;
  if (mapAdminRendered < mapAdminFiltered.length) {
    var r = list.getBoundingClientRect();
    if (r.bottom < window.innerHeight + 600) mapAdminLoadMore();
  }
}
window.addEventListener('scroll', function () {
  var page = $('mapAdminPage'); if (!page || !page.classList.contains('active')) return;
  if (mapAdminRendered >= mapAdminFiltered.length) return;
  var list = $('mapAdminList'); if (!list) return;
  if (list.getBoundingClientRect().bottom < window.innerHeight + 600) mapAdminLoadMore();
});
var currentInstitutionId = null;
var currentGroupId = null;

function openInstitutionDetail(id) {
  currentInstitutionId = id;
  showPage('institutionDetailPage');
  var content = $('institutionDetailContent');
  content.innerHTML = '<div class="empty-comment">加载中...</div>';
  api('GET', '/api/map-entries/' + id).then(function(data) {
    var e = data.entry;
    var relatedCount = data.relatedCount || 0;
    content.innerHTML = '';
    var card = el('div', 'editor-card');
    card.appendChild(el('h2', null, e.name || '（无名称）'));
    var meta = el('div', 'post-meta');
    var statusTag = el('span', 'tag-badge', e.cancelled ? '已注销' : '现存');
    statusTag.setAttribute('data-tag', '系统');
    meta.appendChild(statusTag);
    card.appendChild(meta);
    if (e.info) { card.appendChild(el('div', 'detail-body', e.info)); }
    var relatedBtn = el('button', 'btn-publish', '查看相关帖子 (' + relatedCount + ')');
    relatedBtn.type = 'button';
    relatedBtn.style.marginTop = '12px';
    relatedBtn.onclick = function () {
      homeInstitution = e.name;
      var hd = $('homeInstDisplay');
      if (hd) hd.textContent = homeInstitution;
      var hc = $('homeInstClearBtn');
      if (hc) hc.style.display = 'inline-block';
      filterTag = '';
      var tabs = document.querySelectorAll('.filter-tab');
      for (var i = 0; i < tabs.length; i++) tabs[i].classList.toggle('active', tabs[i].getAttribute('data-tag') === '');
      showPage('homePage');
      applyFilter();
    };
    card.appendChild(relatedBtn);
    content.appendChild(card);
    var comments = e.comments || [];
    var section = el('div', 'comment-section');
    section.appendChild(el('h3', 'comment-title', '评论 (' + comments.length + ')'));
    var form = el('div', 'comment-form');
    var ta = document.createElement('textarea');
    ta.placeholder = '输入评论...';
    form.appendChild(ta);
    var footer = el('div', 'comment-form-footer');
    var sb = el('button', 'btn-publish-sm', '发表评论');
    sb.type = 'button';
    sb.onclick = function () {
      var t = ta.value.trim();
      if (!t) return;
      api('POST', '/api/map-entries/' + id + '/comments', { text: t }).then(function () {
        openInstitutionDetail(id);
      }).catch(function (err) { showAlert({ title: '评论失败', message: err.message, type: 'warn' }); });
    };
    footer.appendChild(sb);
    form.appendChild(footer);
    section.appendChild(form);
    var listWrap = el('div', 'comment-list');
    if (comments.length === 0) { listWrap.appendChild(el('div', 'empty-comment', '暂无评论')); }
    else { comments.forEach(function(c) { listWrap.appendChild(renderInstitutionComment(c, id)); }); }
    section.appendChild(listWrap);
    content.appendChild(section);
  }).catch(function(err) { content.innerHTML = '<div class="empty-post">加载失败：' + err.message + '</div>'; });
}

function renderInstitutionComment(c, instId) {
  var wrap = el('div', 'comment');
  var head = el('div', 'comment-head');
  var ac = 'comment-author';
  if (c.author === GUEST_NAME) ac += ' guest';
  if (isAdminRole(c.author)) ac += ' admin';
  head.appendChild(inlineAvatar(c.author));
  var a = el('span', ac, c.author);
  makeNameClickable(a, c.author, 'institutionDetailPage');
  head.appendChild(a);
  head.appendChild(el('span', 'comment-time', timeText(c.time)));
  wrap.appendChild(head);
  wrap.appendChild(el('div', 'comment-text', c.text));
  if (canDeleteComment(c)) {
    var db = el('button', 'reply-btn del', '删除');
    db.type = 'button';
    db.onclick = async function (e) {
      e.stopPropagation();
      try { await api('DELETE', '/api/map-entries/' + instId + '/comments/' + c.id); openInstitutionDetail(instId); }
      catch (err) { showAlert({ title: '删除失败', message: err.message, type: 'warn' }); }
    };
    wrap.appendChild(db);
  }
  return wrap;
}

if ($('institutionDetailBackBtn')) $('institutionDetailBackBtn').onclick = function () { goBackPage(); };

var mapEntryIdx = null;
function openMapEntryModal(entry) { var isNew = !entry || !entry.id; mapEntryIdx = isNew ? null : entry.id; $('mapEntryTitle').textContent = isNew ? '添加条目' : '编辑条目'; $('mapEntryName').value = isNew ? '' : (entry.name || ''); $('mapEntryInfo').value = isNew ? '' : (entry.info || ''); $('mapEntryCancelled').checked = isNew ? false : !!entry.cancelled; $('mapEntryNameCount').textContent = $('mapEntryName').value.length; $('mapEntryInfoCount').textContent = $('mapEntryInfo').value.length; $('mapEntryModal').classList.add('show'); setTimeout(function () { $('mapEntryName').focus(); }, 50); }
function closeMapEntryModal() { $('mapEntryModal').classList.remove('show'); mapEntryIdx = null; }
if ($('mapEntryName')) $('mapEntryName').oninput = function () { $('mapEntryNameCount').textContent = this.value.length; };
if ($('mapEntryInfo')) $('mapEntryInfo').oninput = function () { $('mapEntryInfoCount').textContent = this.value.length; };
if ($('mapEntryCancel')) $('mapEntryCancel').onclick = closeMapEntryModal;
if ($('mapEntryModal')) $('mapEntryModal').onclick = function (e) { if (e.target === $('mapEntryModal')) closeMapEntryModal(); };
if ($('mapEntrySave')) {
  $('mapEntrySave').onclick = async function () {
    var name = $('mapEntryName').value.trim(); var info = $('mapEntryInfo').value.trim(); var cancelled = $('mapEntryCancelled').checked; if (!name) { showAlert({ title: '提示', message: '请填写机构名称', type: 'warn' }); return; }
    try { if (mapEntryIdx === null) { await api('POST', '/api/map-entries', { name: name, info: info, cancelled: cancelled }); } else { await api('PATCH', '/api/map-entries/' + mapEntryIdx, { name: name, info: info, cancelled: cancelled }); } closeMapEntryModal(); mapCountCache = null; api('GET', '/api/map-data').then(function (c) { mapCountCache = c; }).catch(function (e) { console.warn(e); }); renderMapAdmin(); } catch (err) { showAlert({ title: '保存失败', message: err.message, type: 'warn' }); }
  };
}
function deleteMapEntry(entry) { var preview = ((entry.name || '') + ' ' + (entry.info || '')).slice(0, 80); showAlert({ title: '删除条目', message: '确定删除？\n\n' + preview, type: 'warn', onOk: async function () { try { await api('DELETE', '/api/map-entries/' + entry.id); mapCountCache = null; api('GET', '/api/map-data').then(function (c) { mapCountCache = c; }).catch(function (e) { console.warn(e); }); renderMapAdmin(); } catch (err) { showAlert({ title: '删除失败', message: err.message, type: 'warn' }); } } }); }
if ($('mapAdminBtn')) $('mapAdminBtn').onclick = openMapAdmin;
if ($('mapAdminBackBtn')) $('mapAdminBackBtn').onclick = function () { showPage('mapPage'); setTimeout(renderMap, 100); };
function openMapAddModal() { if (currentUser === GUEST_NAME) { showAlert({ title: '提示', message: '游客无法提交地图条目', type: 'warn' }); return; } $('mapAddName').value = ''; $('mapAddInfo').value = ''; $('mapAddNameCount').textContent = '0'; $('mapAddInfoCount').textContent = '0'; $('mapAddCancelled').checked = false; $('mapAddModal').classList.add('show'); setTimeout(function () { $('mapAddName').focus(); }, 50); }
function closeMapAddModal() { $('mapAddModal').classList.remove('show'); }
if ($('mapAddBtn')) $('mapAddBtn').onclick = openMapAddModal;
if ($('mapAddCancel')) $('mapAddCancel').onclick = closeMapAddModal;
if ($('mapAddModal')) $('mapAddModal').onclick = function (e) { if (e.target === $('mapAddModal')) closeMapAddModal(); };
if ($('mapAddName')) $('mapAddName').oninput = function () { $('mapAddNameCount').textContent = this.value.length; };
if ($('mapAddInfo')) $('mapAddInfo').oninput = function () { $('mapAddInfoCount').textContent = this.value.length; };
if ($('mapAddSubmit')) {
  $('mapAddSubmit').onclick = async function () {
    var name = $('mapAddName').value.trim(); var info = $('mapAddInfo').value.trim(); if (!name) { showAlert({ title: '提示', message: '请填写机构名称', type: 'warn' }); return; }
    try { var r = await api('POST', '/api/map-add', { name: name, info: info, cancelled: $('mapAddCancelled').checked }); closeMapAddModal(); if (r.direct) { showAlert({ title: '已添加', message: '条目已直接添加到地图', type: 'info' }); api('GET', '/api/map-data').then(function (c) { mapCountCache = c; if ($('mapPage').classList.contains('active') && mapGeoCache) drawMap(); }).catch(function (e) { console.warn(e); }); } else { showAlert({ title: '已提交', message: '等待管理员审核', type: 'info' }); } } catch (err) { showAlert({ title: '提交失败', message: err.message, type: 'warn' }); }
  };
}

async function processMapNotice(id, action) {
  try { await api('POST', '/api/map-notices/' + id + '/action', { action: action }); await refreshNotices(); renderNotices(); updateNoticeBadge(); if (action === 'approve') { mapCountCache = null; api('GET', '/api/map-data').then(function (c) { mapCountCache = c; if ($('mapPage').classList.contains('active') && mapGeoCache) drawMap(); }).catch(function (e) { console.warn(e); }); } showAlert({ title: '已处理', message: action === 'approve' ? '条目已添加到地图' : '已拒绝该提交', type: 'info' }); } catch (err) { showAlert({ title: '处理失败', message: err.message, type: 'warn' }); }
}
async function processVerifyNotice(id, action) {
  try { await api('POST', '/api/verify/' + id + '/action', { action: action }); await refreshUsers(); await refreshNotices(); renderNotices(); updateNoticeBadge(); showAlert({ title: '已处理', message: action === 'approve' ? '已通过认证申请，标识已佩戴' : '已拒绝认证申请', type: 'info' }); } catch (err) { showAlert({ title: '处理失败', message: err.message, type: 'warn' }); }
}

function accountStatusInfo(username) { var u = allUsers.find(function (x) { return x.username === username; }); if (!u || !u.ban) return { text: '正常', cls: 'normal' }; return { text: '禁言至 ' + fullTime(u.ban.until), cls: 'warn' }; }
function renderAdmin() {
  var content = $('adminContent'); if (!content) return; content.innerHTML = ''; if (!isAdminRole(currentUser)) { content.appendChild(el('div', 'empty-post', '无权访问工作台')); return; }
  var superMode = isSuperUser(currentUser); var accounts = []; var superU = allUsers.find(function (x) { return x.role === 'super'; });
  if (superMode && superU) { accounts.push({ username: superU.username, builtin: true, role: 'super' }); }
  allUsers.forEach(function (u) { if (u.role === 'super') return; if (u.username === '系统') return; accounts.push({ username: u.username, builtin: false, role: u.role }); });
  var totalUsers = accounts.length; var totalPosts = allPosts.length; var totalMuted = 0; allUsers.forEach(function (u) { if (u.ban) totalMuted++; }); var adminCount = 0; allUsers.forEach(function (u) { if (u.role === 'admin') adminCount++; });
  var head = el('div', 'admin-head'); head.appendChild(el('h2', null, '工作台')); head.appendChild(el('div', 'desc', superMode ? '管理所有账号' : '查看所有账号'));
  var sm = el('div', 'admin-summary'); sm.appendChild(makeSummaryCell(totalUsers, '账号总数')); sm.appendChild(makeSummaryCell(totalPosts, '帖子总数')); sm.appendChild(makeSummaryCell(totalMuted, '禁言中')); sm.appendChild(makeSummaryCell(adminCount, '管理员数')); head.appendChild(sm); content.appendChild(head);
  if (superMode) { var tagBox = renderTagAdmin(); if (tagBox) content.appendChild(tagBox); }
  var sw = el('div', 'admin-search'); var si = document.createElement('input'); si.type = 'text'; si.placeholder = '搜索用户名...'; si.value = adminKeyword; si.oninput = function () { adminKeyword = this.value.trim().toLowerCase(); renderAdminList(accounts); }; sw.appendChild(si); content.appendChild(sw);
  var lw = el('div', 'admin-list'); lw.id = 'adminList'; content.appendChild(lw); renderAdminList(accounts);
}
function renderTagAdmin() {
  if (typeof allTags === 'undefined') allTags = [];
  var box = el('div', 'tag-admin-box');
  box.appendChild(el('div', 'section-title', '主页类型管理（超级管理员）'));
  var list = el('div', 'tag-admin-list');
  allTags.forEach(function (t) {
    var row = el('div', 'tag-admin-row');
    row.appendChild(el('span', 'tag-admin-name', t));
    var del = el('button', 'tag-admin-del', '删除'); del.type = 'button';
    del.onclick = function () {
      if (allTags.length <= 1) { showAlert({ title: '提示', message: '至少保留一个类型', type: 'warn' }); return; }
      showConfirm({ title: '删除类型', message: '确定删除类型「' + t + '」吗？已有帖子不受影响。', onOk: async function () {
        try { allTags = await api('DELETE', '/api/tags/' + encodeURIComponent(t)); renderFilterTabs(); renderTagPicker(); renderAdmin(); } catch (err) { showAlert({ title: '删除失败', message: err.message, type: 'warn' }); }
      } });
    };
    row.appendChild(del); list.appendChild(row);
  });
  box.appendChild(list);
  var addRow = el('div', 'tag-admin-add');
  var input = document.createElement('input'); input.type = 'text'; input.maxLength = 10; input.placeholder = '新类型名称（最多 10 字）';
  var addBtn = el('button', 'tag-admin-add-btn', '添加'); addBtn.type = 'button';
  addBtn.onclick = async function () {
    var name = input.value.trim();
    if (!name) { showAlert({ title: '提示', message: '请输入类型名称', type: 'warn' }); return; }
    try { allTags = await api('POST', '/api/tags', { name: name }); input.value = ''; renderFilterTabs(); renderTagPicker(); renderAdmin(); } catch (err) { showAlert({ title: '添加失败', message: err.message, type: 'warn' }); }
  };
  addRow.appendChild(input); addRow.appendChild(addBtn); box.appendChild(addRow);
  return box;
}
function makeSummaryCell(num, lab) { var c = el('div', 'cell'); c.appendChild(el('div', 'num', String(num))); c.appendChild(el('div', 'lab', lab)); return c; }
function renderAdminList(accounts) { var lw = $('adminList'); if (!lw) return; lw.innerHTML = ''; var shown = 0; for (var i = 0; i < accounts.length; i++) { var acc = accounts[i]; if (adminKeyword && acc.username.toLowerCase().indexOf(adminKeyword) === -1) continue; lw.appendChild(buildAdminCard(acc)); shown++; } if (shown === 0) { var e = el('div', 'empty-post', '没有匹配的账号'); lw.appendChild(e); } }
function buildAdminCard(acc) {
  var isDel = isDeletedUser(acc.username);
  var card = el('div', 'admin-card'); if (isDel) card.classList.add('deleted'); var superMode = (isSuperUser(currentUser)); var head = el('div', 'admin-card-head'); var av = el('div', 'admin-avatar'); applyAvatar(av, acc.username); if (!isDel) av.onclick = function () { openUserProfile(acc.username, 'adminPage'); }; head.appendChild(av);
  var ne = el('span', 'admin-name', isDel ? '账号已注销' : acc.username); if (!isDel) ne.onclick = function () { openUserProfile(acc.username, 'adminPage'); }; head.appendChild(ne); var tba = trustedBadge(acc.username); if (tba) head.appendChild(tba);
  if (isDel) head.appendChild(el('span', 'admin-tag deleted', '已注销'));
  var tagCls = isAdminRole(acc.username) ? 'admin' : 'normal'; head.appendChild(el('span', 'admin-tag ' + tagCls, roleText(acc.username))); if (acc.username === currentUser) head.appendChild(el('span', 'profile-self-tag', '我')); var st = accountStatusInfo(acc.username); head.appendChild(el('span', 'admin-tag ' + st.cls, st.text));
  var uForTags = allUsers.find(function (x) { return x.username === acc.username; }); if (uForTags) { var vTags = renderVerifyTags(uForTags); for (var vi = 0; vi < vTags.length; vi++) head.appendChild(vTags[vi]); }
  card.appendChild(head); var u = allUsers.find(function (x) { return x.username === acc.username; });
  if (u) { var info = el('div', 'admin-info'); info.appendChild(makeAdminInfoItem('唯一ID', String(u.id !== undefined && u.id !== null ? u.id : ''))); info.appendChild(makeAdminInfoItem('注册时间', fullTime(u.createdAt))); info.appendChild(makeAdminInfoItem('最后活跃', fullTime(u.lastActive))); info.appendChild(makeAdminInfoItem('发帖数', countPostsBy(acc.username) + ' 篇')); card.appendChild(info); }
  var canManage = false; if (acc.username === currentUser) { var selfU = allUsers.find(function (x) { return x.username === currentUser; }); canManage = !!(selfU && selfU.verified && selfU.verified.indexOf('亲历者') !== -1); } else if (isSuperUser(acc.username)) canManage = false; else if (superMode) canManage = true; else if (isNormalAdmin(currentUser) && !isAdminRole(acc.username)) canManage = true;
  if (canManage) { var ac = el('div', 'admin-actions'); var mb = el('button', 'admin-toggle-btn warn', '管理'); mb.type = 'button'; mb.onclick = function () { openManageModal(acc.username); }; ac.appendChild(mb); card.appendChild(ac); }
  return card;
}
function makeAdminInfoItem(k, v) { var i = el('div', 'item'); i.appendChild(el('div', 'k', k)); i.appendChild(el('div', 'v', v)); return i; }
function openManageModal(username) {
  manageTarget = username; var u = allUsers.find(function (x) { return x.username === username; }); if (!u) return; var isDel = !!(u && u.deleted);
  if (isDel) {
    var curD = $('manageCurrent'); curD.innerHTML = '';
    var rd = el('div', 'row'); rd.appendChild(el('div', 'k', '唯一ID')); rd.appendChild(el('div', 'v hl', String(u.id !== undefined && u.id !== null ? u.id : ''))); curD.appendChild(rd);
    $('manageBody').innerHTML = '';
    $('manageModal').classList.add('show');
    return;
  }
  var isSelf = (username === currentUser); var isMuted = !!u.ban; var isAdminTarget = (u.role === 'admin'); var canTouchPerm = (isSuperUser(currentUser)) && !isSuperUser(username);
  var cur = $('manageCurrent'); cur.innerHTML = ''; var r1 = el('div', 'row'); r1.appendChild(el('div', 'k', '用户名')); r1.appendChild(el('div', 'v hl', username + '（' + roleText(username) + '）')); cur.appendChild(r1);
  var r2 = el('div', 'row'); r2.appendChild(el('div', 'k', '当前状态')); if (isMuted) r2.appendChild(el('div', 'v warn', '禁言中，至 ' + fullTime(u.ban.until) + '（剩余 ' + remainText(u.ban.until) + '）')); else r2.appendChild(el('div', 'v', '正常')); cur.appendChild(r2);
  var r3 = el('div', 'row'); r3.appendChild(el('div', 'k', '认证身份')); var vWrap = el('div', 'v'); var uv = u.verified || []; if (uv.length === 0) { vWrap.textContent = '无'; } else { for (var vi2 = 0; vi2 < uv.length; vi2++) { if (vi2 > 0) vWrap.appendChild(document.createTextNode(' ')); var vtag = el('span', 'verified-badge ' + (uv[vi2] === '线下志愿者' ? 'volunteer' : 'history'), uv[vi2]); vWrap.appendChild(vtag); } } r3.appendChild(vWrap); cur.appendChild(r3);
  if (isSuperUser(currentUser) || isNormalAdmin(currentUser)) {
    var tiWrap = el('div', 'row'); tiWrap.appendChild(el('div', 'k', '联系方式'));
    var tiV = el('div', 'v', '加载中...'); tiWrap.appendChild(tiV); cur.appendChild(tiWrap);
    api('GET', '/api/admin/trusted-info?username=' + encodeURIComponent(username)).then(function (data) {
      var ti = data && data.trustedInfo ? data.trustedInfo : {};
      var parts = [];
      if (ti.wechat) parts.push('微信：' + ti.wechat);
      if (ti.qq) parts.push('QQ：' + ti.qq);
      if (ti.phone) parts.push('手机：' + ti.phone);
      if (ti.note) parts.push('备注：' + ti.note);
      tiV.textContent = parts.length ? parts.join('；') : '未填写';
    }).catch(function () { tiV.textContent = '加载失败'; });
  }
  var body = $('manageBody'); body.innerHTML = '';
  if (!isSelf) {
    if (!isMuted) {
      body.appendChild(el('div', 'section-title', '选择操作（可多选）')); var g1 = el('div', 'opt-group'); var mi = el('label', 'opt-item'); var mc = document.createElement('input'); mc.type = 'checkbox'; mc.id = 'mngMuteChk'; mi.appendChild(mc); mi.appendChild(el('span', null, '禁言')); g1.appendChild(mi); body.appendChild(g1);
      var tw = el('div', ''); tw.id = 'mngMuteTimeWrap'; tw.style.display = 'none'; var tr = el('div', 'time-input-row'); var hi = document.createElement('input'); hi.type = 'number'; hi.min = '1'; hi.step = '1'; hi.value = '24'; hi.id = 'mngMuteHours'; tr.appendChild(hi); tr.appendChild(el('span', null, '小时')); tw.appendChild(tr);
      var ps = el('div', 'manage-presets'); [['1','1 时'],['24','1 天'],['72','3 天'],['168','7 天'],['720','30 天']].forEach(function (p) { var b = document.createElement('button'); b.type = 'button'; b.setAttribute('data-h', p[0]); b.textContent = p[1]; ps.appendChild(b); }); tw.appendChild(ps);
      var pv = el('div', 'time-preview'); pv.id = 'mngPreview'; tw.appendChild(pv); body.appendChild(tw);
      (function () { function upd() { if (!mc.checked) return; var h = parseInt(hi.value, 10); if (!h || h < 1) { pv.textContent = '请输入有效时长'; return; } pv.innerHTML = ''; pv.appendChild(document.createTextNode('解禁时间：')); pv.appendChild(el('b', null, fullTime(Date.now() + h * 3600000))); } mc.onchange = function () { tw.style.display = this.checked ? 'block' : 'none'; upd(); }; hi.oninput = upd; ps.onclick = function (e) { var b = e.target.closest ? e.target.closest('button[data-h]') : null; if (!b) return; hi.value = b.getAttribute('data-h'); upd(); }; })();
    } else {
      body.appendChild(el('div', 'section-title', '处理禁言（三选一）')); var ga = el('div', 'opt-group'); [['increase','增加禁言时间'],['decrease','减少禁言时间'],['lift','解除禁言']].forEach(function (o, idx) { var it = el('label', 'opt-item'); var r = document.createElement('input'); r.type = 'radio'; r.name = 'mngMuteOp'; r.value = o[0]; if (idx === 0) r.checked = true; it.appendChild(r); it.appendChild(el('span', null, o[1])); ga.appendChild(it); }); body.appendChild(ga);
      var aw = el('div', ''); aw.id = 'mngAdjTimeWrap'; var ar = el('div', 'time-input-row'); var ah = document.createElement('input'); ah.type = 'number'; ah.min = '1'; ah.step = '1'; ah.value = '24'; ah.id = 'mngAdjHours'; ar.appendChild(ah); ar.appendChild(el('span', null, '小时')); aw.appendChild(ar);
      var ap = el('div', 'manage-presets'); [['1','1 时'],['24','1 天'],['72','3 天'],['168','7 天'],['720','30 天']].forEach(function (p) { var b = document.createElement('button'); b.type = 'button'; b.setAttribute('data-h', p[0]); b.textContent = p[1]; ap.appendChild(b); }); aw.appendChild(ap);
      var av2 = el('div', 'time-preview'); av2.id = 'mngAdjPreview'; aw.appendChild(av2); body.appendChild(aw);
      (function () { function upd2() { var co = document.querySelector('input[name="mngMuteOp"]:checked'); if (!co) return; if (co.value === 'lift') { aw.style.display = 'none'; return; } aw.style.display = 'block'; var h = parseInt(ah.value, 10); if (!h || h < 1) { av2.textContent = '请输入有效时长'; return; } var delta = co.value === 'increase' ? h : -h; var nu = u.ban.until + delta * 3600000; if (nu <= Date.now()) av2.textContent = '禁言将被解除'; else { av2.innerHTML = ''; av2.appendChild(document.createTextNode('新解禁时间：')); av2.appendChild(el('b', null, fullTime(nu))); } } ga.onclick = function () { setTimeout(upd2, 0); }; ah.oninput = upd2; ap.onclick = function (e) { var b = e.target.closest ? e.target.closest('button[data-h]') : null; if (!b) return; ah.value = b.getAttribute('data-h'); upd2(); }; upd2(); })();
    }
  }
  var verifyTypes = ['亲历者', '线下志愿者'];
  var anyVerify = verifyTypes.some(function (t) { return u.verified && u.verified.indexOf(t) !== -1; });
  if (anyVerify) { body.appendChild(el('div', 'section-title', '认证操作')); var vg = el('div', 'opt-group'); verifyTypes.forEach(function (t) { if (u.verified && u.verified.indexOf(t) !== -1) { var vi = el('label', 'opt-item'); var vc = document.createElement('input'); vc.type = 'checkbox'; vc.id = 'mngRevokeVerifyChk_' + (t === '亲历者' ? 'witness' : 'volunteer'); vi.appendChild(vc); vi.appendChild(el('span', null, '取消' + t + '认证')); vg.appendChild(vi); } }); body.appendChild(vg); }
  if (canTouchPerm) { body.appendChild(el('div', 'section-title', '权限操作')); var pg = el('div', 'opt-group'); var pi = el('label', 'opt-item'); var pc = document.createElement('input'); pc.type = 'checkbox'; pc.id = 'mngPermChk'; pi.appendChild(pc); pi.appendChild(el('span', null, isAdminTarget ? '撤销管理员权限' : '设为管理员')); pg.appendChild(pi); body.appendChild(pg); }
  $('manageModal').classList.add('show');
}
function closeManageModal() { $('manageModal').classList.remove('show'); manageTarget = ''; }
if ($('manageCancel')) $('manageCancel').onclick = closeManageModal;
if ($('manageModal')) $('manageModal').onclick = function (e) { if (e.target === $('manageModal')) closeManageModal(); };
if ($('manageSubmit')) {
  $('manageSubmit').onclick = async function () {
    var username = manageTarget; if (!username) return; var u = allUsers.find(function (x) { return x.username === username; }); if (!u) return; var isSelf = (username === currentUser); var isMuted = !!u.ban; var canTouchPerm = (isSuperUser(currentUser)) && !isSuperUser(username); var tasks = [];
    var didRevoke = false; var verifyTypes = ['亲历者', '线下志愿者']; for (var vi2 = 0; vi2 < verifyTypes.length; vi2++) { var t = verifyTypes[vi2]; if (!u.verified || u.verified.indexOf(t) === -1) continue; var vc = $('mngRevokeVerifyChk_' + (t === '亲历者' ? 'witness' : 'volunteer')); if (vc && vc.checked) { try { await api('POST', '/api/admin/revoke-verify', { username: username, verifyType: t }); await refreshPosts(); didRevoke = true; } catch (err) { showAlert({ title: '取消认证失败', message: err.message, type: 'warn' }); return; } } }
    if (!isSelf) {
      if (!isMuted) { if ($('mngMuteChk').checked) { var h = parseInt($('mngMuteHours').value, 10); if (!h || h < 1) { showAlert({ title: '提示', message: '请输入有效时长', type: 'warn' }); return; } tasks.push(api('POST', '/api/admin/ban', { username: username, hours: h })); } }
      else {
        var co = document.querySelector('input[name="mngMuteOp"]:checked'); if (!co) return; var op = co.value;
        if (op === 'lift') tasks.push(api('POST', '/api/admin/unban', { username: username })); else { var h2 = parseInt($('mngAdjHours').value, 10); if (!h2 || h2 < 1) { showAlert({ title: '提示', message: '请输入有效时长', type: 'warn' }); return; } var delta = op === 'increase' ? h2 : -h2; var nu = u.ban.until + delta * 3600000; if (nu <= Date.now()) tasks.push(api('POST', '/api/admin/unban', { username: username })); else { var newH = Math.ceil((nu - Date.now()) / 3600000); tasks.push(api('POST', '/api/admin/ban', { username: username, hours: newH })); } }
      }
    }
    if (canTouchPerm) { var pc = $('mngPermChk'); if (pc && pc.checked) { var isAdminTarget = (u.role === 'admin'); tasks.push(api('POST', '/api/admin/set-role', { username: username, role: isAdminTarget ? 'user' : 'admin' })); } }
    if (tasks.length === 0 && !didRevoke) { showAlert({ title: '提示', message: '请至少选择一项操作', type: 'warn' }); return; }
    try { await Promise.all(tasks); await refreshUsers(); closeManageModal(); renderAdmin(); } catch (err) { showAlert({ title: '操作失败', message: err.message, type: 'warn' }); }
  };
}

function canProcessReport(notice) { if (isSuperUser(currentUser)) return true; if (isNormalAdmin(currentUser)) return !isAdminRole(notice.postAuthor); return false; }
function openActionModal(notice) {
  if (!canProcessReport(notice)) { showAlert({ title: '提示', message: '无权处理该举报', type: 'warn' }); return; } pendingReport = notice; var info = $('actionInfo'); info.innerHTML = ''; info.appendChild(makeInfoRow('举报人', notice.fromUser, false)); info.appendChild(makeInfoRow('被举报帖子', notice.postTitle || '（已删除）', true)); info.appendChild(makeInfoRow('帖子作者', (notice.postAuthor || '未知') + '（' + roleText(notice.postAuthor) + '）', false)); info.appendChild(makeInfoRow('举报原因', notice.reason || notice.text || '', false));
  var radios = document.querySelectorAll('input[name="mainAction"]'); for (var i = 0; i < radios.length; i++) radios[i].checked = (radios[i].value === 'none'); $('punishPanel').style.display = 'none'; $('punishDelete').checked = false; $('punishMute').checked = false; $('punishRevokeAdmin').checked = false; $('punishMuteHours').value = '24'; $('punishMuteTimeWrap').style.display = 'none'; var canRevoke = isNormalAdmin(notice.postAuthor); $('punishRevokeAdminWrap').style.display = canRevoke ? 'flex' : 'none'; $('actionModal').classList.add('show');
}
function closeActionModal() { $('actionModal').classList.remove('show'); pendingReport = null; }
if ($('actionCancel')) $('actionCancel').onclick = closeActionModal;
if ($('actionModal')) $('actionModal').onclick = function (e) { if (e.target === $('actionModal')) closeActionModal(); };
if ($('actionMainGroup')) { $('actionMainGroup').onclick = function () { setTimeout(function () { var c = document.querySelector('input[name="mainAction"]:checked'); $('punishPanel').style.display = (c && c.value === 'punish') ? 'block' : 'none'; }, 0); }; }
if ($('punishMute')) $('punishMute').onchange = function () { $('punishMuteTimeWrap').style.display = this.checked ? 'block' : 'none'; };
if ($('punishMuteTimeWrap')) { $('punishMuteTimeWrap').onclick = function (e) { var b = e.target.closest ? e.target.closest('button[data-h]') : null; if (!b) return; $('punishMuteHours').value = b.getAttribute('data-h'); }; }
if ($('actionSubmit')) {
  $('actionSubmit').onclick = async function () {
    if (!pendingReport) return; var checked = document.querySelector('input[name="mainAction"]:checked'); if (!checked) return; var main = checked.value; var body = { main: main };
    if (main === 'punish') { body.delete = $('punishDelete').checked; body.mute = $('punishMute').checked; body.muteHours = parseInt($('punishMuteHours').value, 10) || 0; body.revokeAdmin = $('punishRevokeAdmin').checked; if (!body.delete && !body.mute && !body.revokeAdmin) { showAlert({ title: '提示', message: '请至少选择一项处罚内容', type: 'warn' }); return; } if (body.mute && body.muteHours < 1) { showAlert({ title: '提示', message: '禁言时长至少 1 小时', type: 'warn' }); return; } }
    try { await api('POST', '/api/reports/' + pendingReport.id + '/action', body); closeActionModal(); await refreshPosts(); await refreshUsers(); await refreshNotices(); renderNotices(); } catch (err) { showAlert({ title: '处理失败', message: err.message, type: 'warn' }); }
  };
}
function updateAdminButtons() { var btns = document.querySelectorAll('.admin-only'); for (var i = 0; i < btns.length; i++) { if (isAdmin) btns[i].classList.add('show'); else btns[i].classList.remove('show'); } var mab = $('mapAdminBtn'); if (mab) mab.style.display = 'flex'; }

function updateSideMenu(pageId) {
  var menu = $('sideMenu'); if (!menu) return; var isMain = (pageId === 'homePage' || pageId === 'communityPage' || pageId === 'mapPage' || pageId === 'checkinPage' || pageId === 'verifyPage'); menu.style.display = isMain ? 'flex' : 'none'; if (!isMain) return;
  var items = menu.querySelectorAll('.side-item'); for (var i = 0; i < items.length; i++) { var it = items[i]; var isActive = false; if (it.id === 'sideVerifyBtn') isActive = (pageId === 'verifyPage'); else isActive = (it.getAttribute('data-page') === pageId); it.classList.toggle('active', isActive); it.setAttribute('aria-current', isActive ? 'page' : 'false'); }
  if (pageId === 'checkinPage') { if (!checkinTimer) { checkinTimer = setInterval(function () { var cp = $('checkinPage'); if (cp && cp.classList.contains('active')) { updateCheckinCountdowns(); } else { clearInterval(checkinTimer); checkinTimer = null; } }, 1000); } } else { if (checkinTimer) { clearInterval(checkinTimer); checkinTimer = null; } }
}
window.addEventListener('resize', function () { if (mapChartInstance && !mapChartInstance.isDisposed()) mapChartInstance.resize(); });

if ($('sideMenu')) {
  $('sideMenu').onclick = async function (e) {
    var b = e.target.closest ? e.target.closest('.side-item') : null; if (!b) return; if (b.id === 'sideVerifyBtn') { openVerifyModal(); return; } var page = b.getAttribute('data-page');
    if (page === 'homePage') { showPage('homePage'); applyFilter(); } else if (page === 'checkinPage') { await refreshPosts(); renderCheckin(); showPage('checkinPage'); } else if (page === 'communityPage') { showPage('communityPage'); switchCommunityTab(communityTab || 'members'); } else if (page === 'mapPage') { if ($('mapSearchInput')) { $('mapSearchInput').value = ''; $('mapSearchWrap').classList.remove('has-input'); collapseMapSearch(); $('mapSearchList').innerHTML = ''; } showPage('mapPage'); setTimeout(renderMap, 100); }
  };
}

async function switchCommunityTab(tab) {
  if (tab !== 'groups') tab = 'members';
  communityTab = tab;
  var tabs = document.querySelectorAll('.community-tab');
  for (var i = 0; i < tabs.length; i++) tabs[i].classList.toggle('active', tabs[i].getAttribute('data-tab') === tab);
  var mPanel = $('communityMembersPanel'), gPanel = $('communityGroupsPanel');
  if (mPanel) mPanel.style.display = (tab === 'members') ? '' : 'none';
  if (gPanel) gPanel.style.display = (tab === 'groups') ? '' : 'none';
  if (tab === 'members') { await refreshUsers(); renderMembers(); } else { renderGroups(); }
}

function renderMembers() {
  var content = $('membersContent'); if (!content) return; content.innerHTML = ''; var kw = memberKeyword.trim().toLowerCase(); var roleFilter = $('memberRoleFilter') ? $('memberRoleFilter').value : 'all';
  var list = allUsers.filter(function(u) { if (u.username === GUEST_NAME || u.username === '系统') return false; if (kw && u.username.toLowerCase().indexOf(kw) === -1) return false; if (roleFilter === 'admin') { return isAdminRole(u.username); } else if (roleFilter === 'verified') { return u.verified && u.verified.length > 0; } else if (roleFilter === '亲历者') { return u.verified && u.verified.indexOf('亲历者') !== -1; } else if (roleFilter === '线下志愿者') { return u.verified && u.verified.indexOf('线下志愿者') !== -1; } return true; });
  var roleWeight = { 'super': 4, 'admin': 3, 'user': 2, 'guest': 1 }; list.sort(function (a, b) { if (!!a.deleted !== !!b.deleted) return a.deleted ? 1 : -1; var wA = roleWeight[a.role] || 0; var wB = roleWeight[b.role] || 0; if (wA !== wB) return wB - wA; return (b.createdAt || 0) - (a.createdAt || 0); });
  if (list.length === 0) { content.appendChild(el('div', 'empty-post', '没有匹配的成员')); return; } var wrap = el('div', 'member-list'); for (var i = 0; i < list.length; i++) wrap.appendChild(buildMemberCard(list[i])); content.appendChild(wrap);
}
if ($('memberSearchInput')) { $('memberSearchInput').value = memberKeyword; $('memberSearchInput').oninput = debounce(function () { memberKeyword = this.value; renderMembers(); }, 200); }
if ($('memberRoleFilter')) { $('memberRoleFilter').onchange = function() { renderMembers(); }; }
if ($('communityTabs')) { $('communityTabs').onclick = function (e) { var b = e.target.closest ? e.target.closest('.community-tab') : null; if (!b) return; switchCommunityTab(b.getAttribute('data-tab')); }; }
function buildMemberCard(u) {
  var isDel = !!u.deleted;
  var card = el('div', 'member-card'); if (isDel) card.classList.add('deleted');
  card.style.position = 'relative';

  var av = el('div', 'member-avatar');
  applyAvatar(av, u.username);
  if (!isDel) av.onclick = function () { openChat(u.username); };
  card.appendChild(av);

  var info = el('div', 'member-info');
  var nameRow = el('div', 'member-name-row');
  var ne = el('span', 'member-name', isDel ? '账号已注销' : u.username);
  if (!isDel) ne.onclick = function () { openUserProfile(u.username, 'communityPage'); };
  nameRow.appendChild(ne);
  var tbm = trustedBadge(u.username); if (tbm) nameRow.appendChild(tbm);
  if (isDel) nameRow.appendChild(el('span', 'admin-tag deleted', '已注销'));
  nameRow.appendChild(el('span', 'profile-role ' + roleClass(u.username), roleText(u.username)));
  if (u.username === currentUser) nameRow.appendChild(el('span', 'profile-self-tag', '我'));
  if (u.title) nameRow.appendChild(el('span', 'user-title-badge', u.title));

  var vTags = renderVerifyTags(u);
  for (var v = 0; v < vTags.length; v++) nameRow.appendChild(vTags[v]);

  info.appendChild(nameRow);
  var hasBio = u.bio && u.bio.trim();
  info.appendChild(el('div', 'member-bio' + (hasBio ? '' : ' empty'), hasBio ? u.bio : '该用户未填写签名'));
  var hasRegion = u.region && u.region.trim();
  info.appendChild(el('div', 'member-region', '地区：' + (hasRegion ? u.region : '未填写')));

  card.appendChild(info);

  if (u.username !== currentUser && !isDel) {
    var dmBtn = el('button', 'post-mini-btn', '发私信');
    dmBtn.style.position = 'absolute';
    dmBtn.style.right = '18px';
    dmBtn.style.top = '18px';
    dmBtn.style.border = '1px solid var(--primary)';
    dmBtn.style.color = 'var(--primary)';
    dmBtn.style.background = 'var(--card)';
    dmBtn.onclick = function(e) { e.stopPropagation(); openChat(u.username); };
    card.appendChild(dmBtn);
  }

  return card;
}

function renderGroups() {
  var list = $('groupList'); if (!list) return; list.innerHTML = '<div class="empty-comment">加载中...</div>';
  api('GET', '/api/groups').then(function(groups) {
    list.innerHTML = ''; if (!groups.length) { list.appendChild(el('div', 'empty-post', '暂无组织，快来登记第一个吧！')); return; }
    groups.forEach(function(g) {
      var card = el('div', 'post'); card.appendChild(el('div', 'post-title', g.name)); var meta = el('div', 'post-meta'); meta.appendChild(el('span', 'post-author', '登记人：' + g.creator)); meta.appendChild(el('span', null, '· ' + g.members.length + ' 名成员')); card.appendChild(meta);
      if (g.desc) { if (typeof g.desc === 'string') card.appendChild(el('div', 'post-body', g.desc)); else if (g.desc.body) card.appendChild(el('div', 'post-body', g.desc.body)); }
      var footer = el('div', 'post-footer'); var actions = el('div', 'post-actions'); var viewBtn = el('button', 'post-mini-btn', '查看详情'); viewBtn.onclick = function(e) { e.stopPropagation(); openGroupDetail(g.id); }; actions.appendChild(viewBtn);
      if (g.members.includes(currentUser)) { actions.appendChild(el('span', 'profile-role user', '已加入')); } else { var btn = el('button', 'post-mini-btn', '申请加入'); btn.onclick = async function(e) { e.stopPropagation(); btn.disabled = true; btn.textContent = '申请中...'; try { await api('POST', '/api/groups/' + g.id + '/apply'); showAlert({ title: '已申请', message: '等待审核', type: 'info' }); btn.textContent = '已申请'; } catch(err) { showAlert({ title: '申请失败', message: err.message, type: 'warn' }); btn.disabled = false; btn.textContent = '申请加入'; } }; actions.appendChild(btn); }
      footer.appendChild(actions); card.appendChild(footer); card.onclick = function() { openGroupDetail(g.id); }; list.appendChild(card);
    });
  }).catch(function(err) { list.innerHTML = '<div class="empty-post">加载失败：' + err.message + '</div>'; });
}

if ($('newGroupBtn')) { $('newGroupBtn').onclick = function () { $('newGroupName').value = ''; var wrap = $('createGroupEditorWrap'); wrap.innerHTML = ''; createGroupEditorInst = buildSuperEditor({ type: 'markdown', body: '', images: [], view: 'edit' }); wrap.appendChild(createGroupEditorInst.root); showPage('createGroupPage'); }; }
if ($('createGroupBackBtn')) $('createGroupBackBtn').onclick = function () { showPage('communityPage'); switchCommunityTab('groups'); };
if ($('createGroupSubmitBtn')) { $('createGroupSubmitBtn').onclick = async function () { var name = $('newGroupName').value.trim(); if (!name) { setMsg($('createGroupMsg'), '请填写名称'); return; } if (name.length > 10) { setMsg($('createGroupMsg'), '名称不能超过 10 个字'); return; } var descData = createGroupEditorInst ? createGroupEditorInst.getValue() : { type: 'markdown', body: '', images: [] }; this.disabled = true; this.textContent = '提交中...'; try { await api('POST', '/api/groups', { name: name, desc: descData }); showPage('communityPage'); switchCommunityTab('groups'); } catch (err) { setMsg($('createGroupMsg'), err.message); } this.disabled = false; this.textContent = '提交登记'; }; }

function openEditGroupDescPage(g) {
  editingGroupId = g.id; $('editDescTitle').textContent = '修改组织简介 - ' + g.name; var wrap = $('editGroupDescEditorWrap'); wrap.innerHTML = ''; var m = g.desc || { type: 'markdown', body: '', images: [] }; if (typeof m === 'string') m = { type: 'markdown', body: m, images: [] }; editDescEditorInst = buildSuperEditor({ type: m.type, body: m.body || '', images: m.images || [], view: 'edit' }); wrap.appendChild(editDescEditorInst.root); showPage('editGroupDescPage');
}
if ($('editGroupDescBackBtn')) $('editGroupDescBackBtn').onclick = function () { showPage('groupDetailPage'); openGroupDetail(editingGroupId); };
if ($('editGroupDescSubmitBtn')) {
  $('editGroupDescSubmitBtn').onclick = async function () { var val = editDescEditorInst.getValue(); this.disabled = true; this.textContent = '保存中...'; try { await api('PATCH', '/api/groups/' + editingGroupId + '/desc', val); showPage('groupDetailPage'); openGroupDetail(editingGroupId); } catch (err) { setMsg($('editGroupDescMsg'), err.message); } this.disabled = false; this.textContent = '保存简介'; };
}

function openGroupDetail(id) {
  currentGroupId = id;
  showPage('groupDetailPage');
  var mainArea = document.querySelector('#groupDetailPage .main');
  mainArea.innerHTML = '<div id="groupDetailContent" style="display:flex; flex-direction:column; min-height:calc(100vh - 60px); width:100%; max-width:760px; margin:0 auto; padding:20px; box-sizing:border-box;"></div>';
  var content = document.getElementById('groupDetailContent');
  content.innerHTML = '<div class="empty-comment">加载中...</div>';
  api('GET', '/api/groups/' + id).then(function(g) {
    content.innerHTML = '';
    var headWrap = el('div', 'post');
    headWrap.style.marginBottom = '20px'; headWrap.style.width = '100%';
    headWrap.appendChild(el('div', 'post-title', g.name));
    var meta = el('div', 'post-meta');
    meta.appendChild(el('span', 'post-author', '登记人：' + g.creator));
    meta.appendChild(el('span', null, '· ' + g.members.length + ' 名成员'));
    headWrap.appendChild(meta);
    var isMember = g.members.includes(currentUser);
    var meObj = getUserObj(currentUser);
    var isWearingThis = (meObj && meObj.title === g.name);
    var isCreator = (g.creator === currentUser);

    var descWrap = el('div', 'report-info');
    descWrap.style.position = 'relative';
    descWrap.appendChild(el('div', 'v hl', '组织简介'));
    if (g.desc) {
      var m = g.desc; if (typeof m === 'string') m = { type: 'markdown', body: m, images: [] };
      if (m.body) {
        if (m.type === 'text') {
          var txt = el('div', 'material-block-body'); txt.style.whiteSpace = 'pre-wrap'; txt.textContent = m.body; descWrap.appendChild(txt);
          if (m.images && m.images.length) descWrap.appendChild(buildImageGrid(m.images));
        } else {
          var md = el('div', 'markdown-body material-block-body'); md.innerHTML = safeMd(m.body); descWrap.appendChild(md);
        }
      } else { descWrap.appendChild(el('div', 'material-block-body', '暂无简介')); }
    } else { descWrap.appendChild(el('div', 'material-block-body', '暂无简介')); }
    headWrap.appendChild(descWrap);
    
    var btnRow = el('div', 'editor-actions'); btnRow.style.justifyContent = 'flex-start'; btnRow.style.marginTop = '16px';
    if (isMember) {
      var titleBtn = el('button', 'btn-publish', isWearingThis ? '取消头衔' : '佩戴此组织头衔');
      titleBtn.style.padding = '8px 16px'; titleBtn.style.fontSize = '13px';
      titleBtn.onclick = async function() {
        this.disabled = true;
        try {
          await api('PATCH', '/api/users/' + currentUser, { title: isWearingThis ? '' : g.name });
          await refreshUsers(); openGroupDetail(id);
        } catch(err) { showAlert({ title: '操作失败', message: err.message, type: 'warn' }); this.disabled = false; }
      };
      btnRow.appendChild(titleBtn);
    }
    if (isCreator || isSuperUser(currentUser)) {
      var dissolveBtn = el('button', 'btn-cancel', '注销团体');
      dissolveBtn.type = 'button';
      dissolveBtn.style.padding = '8px 16px'; dissolveBtn.style.fontSize = '13px';
      dissolveBtn.style.borderColor = 'var(--danger)'; dissolveBtn.style.color = 'var(--danger)';
      var dissolveConfirm = false;
      var dissolveTimer = null;
      dissolveBtn.onclick = function () {
        if (!dissolveConfirm) {
          dissolveConfirm = true;
          dissolveBtn.textContent = '再次点击确认注销';
          dissolveTimer = setTimeout(function () { dissolveConfirm = false; dissolveBtn.textContent = '注销团体'; }, 3000);
          return;
        }
        if (dissolveTimer) { clearTimeout(dissolveTimer); dissolveTimer = null; }
        dissolveBtn.disabled = true; dissolveBtn.textContent = '注销中...';
        api('DELETE', '/api/groups/' + g.id).then(function () {
          showPage('communityPage'); switchCommunityTab('groups');
        }).catch(function (err) {
          showAlert({ title: '注销失败', message: err.message, type: 'warn' });
          dissolveConfirm = false;
          dissolveBtn.disabled = false; dissolveBtn.textContent = '注销团体';
        });
      };
      btnRow.appendChild(dissolveBtn);
    }
    headWrap.appendChild(btnRow);

    var memWrap = el('div', 'report-info');
    memWrap.appendChild(el('div', 'v hl', '成员列表')); var mList = el('div', 'member-list'); mList.style.marginTop = '10px'; g.members.forEach(function(uname) { var uObj = getUserObj(uname); if (uObj) mList.appendChild(buildMemberCard(uObj)); }); memWrap.appendChild(mList);
    headWrap.appendChild(memWrap);
    content.appendChild(headWrap);
  }).catch(function(err) { content.innerHTML = '<div class="empty-post">加载失败：' + err.message + '</div>'; });
}

if ($('groupDetailBackBtn')) $('groupDetailBackBtn').onclick = function () { showPage('communityPage'); switchCommunityTab('groups'); };

function openChat(username) {
  currentChatUser = username;
  showPage('chatPage');
  $('chatTitle').textContent = '与 ' + username + ' 私信中';
  $('chatContent').innerHTML = '<div class="empty-comment">加载中...</div>';
  api('GET', '/api/messages/' + encodeURIComponent(username)).then(function(msgs) {
    var content = $('chatContent');
    content.innerHTML = '';
    if (msgs.length === 0) { content.innerHTML = '<div class="empty-comment">暂无聊天记录</div>'; return; }
    msgs.forEach(function(m) {
      if (m.isRevoked) {
        var tipText = (m.from === currentUser) ? '你撤回了一条消息' : (m.from + ' 撤回了一条消息');
        var tip = el('div', 'chat-revoke-tip', tipText);
        content.appendChild(tip);
        return;
      }
      var isMe = m.from === currentUser;
      var row = el('div', 'chat-row' + (isMe ? ' mine' : ''));
      var av = el('div', 'chat-avatar');
      applyAvatar(av, m.from);
      var contentBox = el('div', 'chat-content');
      var metaBox = el('div', 'chat-meta', m.from + ' · ' + timeText(m.time));
      if (isMe) {
        var revokeBtn = el('span', null, ' 撤回');
        revokeBtn.style.cursor = 'pointer';
        revokeBtn.style.color = 'var(--danger)';
        revokeBtn.style.marginLeft = '5px';
        var revokeConfirm = false;
        var revokeTimer = null;
        revokeBtn.onclick = function() {
          if (!revokeConfirm) {
            revokeConfirm = true;
            revokeBtn.textContent = ' 再次点击撤回';
            revokeTimer = setTimeout(function () { revokeConfirm = false; revokeBtn.textContent = ' 撤回'; }, 3000);
            return;
          }
          if (revokeTimer) { clearTimeout(revokeTimer); revokeTimer = null; }
          revokeBtn.textContent = ' 撤回中...';
          api('POST', '/api/messages/' + m.id + '/revoke').then(function () {
            openChat(currentChatUser);
          }).catch(function (err) {
            showAlert({ title: '撤回失败', message: err.message, type: 'warn' });
            revokeConfirm = false;
            revokeBtn.textContent = ' 撤回';
          });
        };
        metaBox.appendChild(revokeBtn);
      }
      contentBox.appendChild(metaBox);
      var bubble = el('div', 'chat-bubble');
      if (m.type === 'image') {
        var img = document.createElement('img');
        img.src = m.content;
        img.style.cursor = 'zoom-in';
        img.onclick = function() { openImageViewer(m.content); };
        bubble.appendChild(img);
      } else {
        bubble.textContent = m.content;
      }
      contentBox.appendChild(bubble);
      row.appendChild(av);
      row.appendChild(contentBox);
      content.appendChild(row);
    });
    setTimeout(function(){ content.scrollTop = content.scrollHeight; }, 100);
  }).catch(function(err) { $('chatContent').innerHTML = '加载失败'; });
}

if ($('chatBackBtn')) $('chatBackBtn').onclick = function () { showPage('communityPage'); switchCommunityTab('members'); };
if ($('chatSendBtn')) { $('chatSendBtn').onclick = async function() { var text = $('chatInput').value.trim(); if (!text) return; $('chatInput').value = ''; try { await api('POST', '/api/messages/' + encodeURIComponent(currentChatUser), { type: 'text', content: text }); openChat(currentChatUser); } catch(err) { showAlert({ title: '发送失败', message: err.message, type: 'warn' }); } }; }
if ($('chatInput')) { $('chatInput').addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); var btn = $('chatSendBtn'); if (btn) btn.click(); } }); }
if ($('chatImgBtn')) {
  $('chatImgBtn').onclick = function() { $('chatFileInput').click(); };
  $('chatFileInput').onchange = async function(e) {
    var file = e.target.files && e.target.files[0]; if (!file) return; e.target.value = ''; if (file.size > 5 * 1024 * 1024) { showAlert({ title: '提示', message: '图片超过 5MB', type: 'warn' }); return; }
    $('chatImgBtn').textContent = '上传中...'; $('chatImgBtn').disabled = true;
    try { var dataUrl = await readFileAsDataURL(file); var r = await api('POST', '/api/upload', { data: dataUrl }); await api('POST', '/api/messages/' + encodeURIComponent(currentChatUser), { type: 'image', content: r.url }); openChat(currentChatUser); } catch(err) { showAlert({ title: '发送失败', message: err.message, type: 'warn' }); $('chatImgBtn').textContent = '发图'; $('chatImgBtn').disabled = false; }
  };
}