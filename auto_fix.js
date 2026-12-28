const fs = require('fs');

console.log('🚀 正在自动修复代码...\n');

// ========== 1. 修复 server.js ==========
if (fs.existsSync('server.js')) {
    let s = fs.readFileSync('server.js', 'utf8');
    
    // 1. 允许用户佩戴头衔
    if (!s.includes('title: u.title ||')) {
        s = s.replace("verifyStatus: u.verifyReq ? u.verifyReq.status : ''", "verifyStatus: u.verifyReq ? u.verifyReq.status : '',\n    title: u.title || ''");
    }
    if (!s.includes('uu.title = b.title')) {
        s = s.replace("if (typeof b.region === 'string') uu.region = b.region.slice(0, 60);", "if (typeof b.region === 'string') uu.region = b.region.slice(0, 60);\n    if (typeof b.title === 'string') uu.title = b.title.slice(0, 20);");
    }
    
    // 2. 删除群聊限制，公开简介
    s = s.replace(/if\s*\(!isMember\)\s*\{\s*delete\s*ret\.messages;\s*delete\s*ret\.desc;\s*\}/g, 'delete ret.messages;');
    fs.writeFileSync('server.js', s);
    console.log('✅ server.js 自动修复完成');
}

// ========== 2. 修复 app.js ==========
if (fs.existsSync('app.js')) {
    let a = fs.readFileSync('app.js', 'utf8');
    
    // 1. 帖子卡片增加头衔
    if (!a.includes('authorObj.title')) {
        let target = "var a = el('span', authorClass(post.author), post.author);\n  makeNameClickable(a, post.author, 'homePage');\n  meta.appendChild(a);";
        let fix = target + "\n  var authorObj = getUserObj(post.author);\n  if (authorObj && authorObj.title) meta.appendChild(el('span', 'user-title-badge', authorObj.title));";
        a = a.replace(target, fix);
    }

    // 2. 评论节点增加头衔
    if (!a.includes('cObj.title')) {
        let target2 = "var a = el('span', ac, c.author);\n  makeNameClickable(a, c.author, 'detailPage');\n  head.appendChild(a);";
        let fix2 = target2 + "\n  var cObj = getUserObj(c.author);\n  if (cObj && cObj.title) head.appendChild(el('span', 'user-title-badge', cObj.title));";
        a = a.replace(target2, fix2);
    }
    
    fs.writeFileSync('app.js', a);
    console.log('✅ app.js 自动修复完成');
}

// ========== 3. 修复 modules.js ==========
if (fs.existsSync('modules.js')) {
    let m = fs.readFileSync('modules.js', 'utf8');
    
    // 替换整个 openGroupDetail 函数（去聊天、加佩戴）
    let start = m.indexOf('function openGroupDetail(id) {');
    let end = m.indexOf('if ($(\'groupDetailBackBtn\'))');
    if (start !== -1 && end !== -1) {
        let newFn = `function openGroupDetail(id) {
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
          await refreshUsers(); showAlert({ title: '成功', message: isWearingThis ? '已取消头衔' : '已佩戴头衔', type: 'info' }); openGroupDetail(id);
        } catch(err) { showAlert({ title: '操作失败', message: err.message, type: 'warn' }); this.disabled = false; }
      };
      btnRow.appendChild(titleBtn);
    }
    headWrap.appendChild(btnRow);

    var memWrap = el('div', 'report-info');
    memWrap.appendChild(el('div', 'v hl', '成员列表')); memWrap.appendChild(el('div', 'v', g.members.join('、')));
    headWrap.appendChild(memWrap);
    content.appendChild(headWrap);
  }).catch(function(err) { content.innerHTML = '<div class="empty-post">加载失败：' + err.message + '</div>'; });
}

`;
        m = m.slice(0, start) + newFn + m.slice(end);
        fs.writeFileSync('modules.js', m);
        console.log('✅ modules.js 自动修复完成');
    }
}

// ========== 4. 修复 style-v2.css ==========
if (fs.existsSync('style-v2.css')) {
    let c = fs.readFileSync('style-v2.css', 'utf8');
    if (!c.includes('.user-title-badge')) {
        c += `\n.user-title-badge { display: inline-block; padding: 1px 6px; border-radius: 4px; font-size: 11px; font-weight: 700; line-height: 1.4; white-space: nowrap; background: rgba(245, 158, 11, .15); color: #d97706; border: 1px solid rgba(245, 158, 11, .3); margin-left: 6px; }\n`;
        fs.writeFileSync('style-v2.css', c);
        console.log('✅ style-v2.css 自动修复完成');
    }
}

console.log('\n🎉 全部搞定！请重启服务器，然后按 Ctrl+F5 刷新网页。');