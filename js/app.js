/* =========================================================
 * app.js —— 作品集主逻辑
 * 数据来源优先级：本地数据库（IndexedDB） > data/site.json（发布用静态数据）
 * ========================================================= */
(function () {
  'use strict';

  /* ---------------- 默认资料（可在「管理 → 编辑资料」里改） ---------------- */
  var DEFAULT_PROFILE = {
    id: 'me',
    name: '你的姓名',
    enName: 'YOUR NAME',
    role: '视频创作者 / AIGC 视觉',
    tagline: '用镜头记录真实，用 AI 拓展想象。正在寻找视频编导、视觉创意相关岗位。',
    age: '24',
    school: '某某大学',
    major: '广播电视编导',
    degree: '本科',
    city: '中国 · 长沙',
    intent: '求职意向：视频编导 / AIGC 创意 / 视觉设计',
    email: 'yourname@example.com',
    phone: '138-0000-0000',
    wechat: 'your_wechat',
    avatar: '',
    bio: [
      '你好，我是你的姓名，一名专注于影像表达的视频创作者。既能扛机器实拍，也能用 AI 工具把想法快速变成画面。',
      '在校期间独立完成多支短片与宣传片的策划、拍摄与剪辑，熟悉从前期脚本到后期成片的完整流程。近一年持续实践 AIGC 工作流（AI 生成视频、图像、声音），积累了可复用的创作方法。',
      '我期待加入一个重视内容质量的团队，在真实项目里继续打磨叙事能力与审美。'
    ],
    skills: ['Premiere Pro', 'After Effects', 'DaVinci Resolve', '剪映', 'Photoshop', 'AI 视频生成', 'AI 图像生成', '分镜与脚本', '实拍与布光'],
    socials: [
      { label: '站酷', url: 'https://www.zcool.com.cn' },
      { label: 'Bilibili', url: 'https://space.bilibili.com' }
    ]
  };

  var state = {
    profile: null,
    videos: [],
    resume: null,
    filter: 'all',
    admin: false,
    currentId: null
  };

  var objectUrls = {}; // videoId -> blob url

  /* ---------------- 工具函数 ---------------- */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function uid() { return 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  function fmtDuration(sec) {
    if (!sec || !isFinite(sec)) return '';
    var s = Math.round(sec), m = Math.floor(s / 60), r = s % 60;
    return (m < 10 ? '0' : '') + m + ':' + (r < 10 ? '0' : '') + r;
  }

  function fmtSize(bytes) {
    if (!bytes) return '';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(0) + ' KB';
    return (bytes / 1024 / 1024).toFixed(1) + ' MB';
  }

  function fmtDate(ts) {
    if (!ts) return '';
    var d = new Date(ts);
    return d.getFullYear() + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + String(d.getDate()).padStart(2, '0');
  }

  function splitList(text) {
    return String(text || '').split(/[,，\n]/).map(function (s) { return s.trim(); }).filter(Boolean);
  }

  var toastTimer = null;
  function toast(msg) {
    var el = $('#toast');
    el.textContent = msg;
    el.hidden = false;
    requestAnimationFrame(function () { el.classList.add('is-show'); });
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.remove('is-show');
      setTimeout(function () { el.hidden = true; }, 320);
    }, 2600);
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    var ta = document.createElement('textarea');
    ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch (e) {}
    document.body.removeChild(ta);
    return Promise.resolve();
  }

  /* ---------------- 视频外链识别 ---------------- */
  function parseVideoUrl(url) {
    if (!url) return null;
    var u = url.trim();
    var bv = u.match(/bilibili\.com\/video\/(BV[0-9A-Za-z]+)/);
    if (bv) {
      var page = (u.match(/[?&]p=(\d+)/) || [])[1];
      return { type: 'iframe', src: 'https://player.bilibili.com/player.html?bvid=' + bv[1] + '&high_quality=1&danmaku=0&autoplay=0' + (page ? '&page=' + page : '') };
    }
    var yt = u.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([0-9A-Za-z_-]{6,})/);
    if (yt) return { type: 'iframe', src: 'https://www.youtube.com/embed/' + yt[1] };
    var vimeo = u.match(/vimeo\.com\/(\d+)/);
    if (vimeo) return { type: 'iframe', src: 'https://player.vimeo.com/video/' + vimeo[1] };
    return { type: 'video', src: u };
  }

  function videoSrc(v) {
    if (objectUrls[v.id]) return objectUrls[v.id];
    if (v.blob) {
      objectUrls[v.id] = URL.createObjectURL(v.blob);
      return objectUrls[v.id];
    }
    return v.url || '';
  }

  function revokeUrls() {
    Object.keys(objectUrls).forEach(function (k) { URL.revokeObjectURL(objectUrls[k]); });
    objectUrls = {};
  }

  /* ---------------- 读取视频信息 + 抽帧封面 ---------------- */
  function probeVideo(fileOrUrl) {
    return new Promise(function (resolve) {
      var isBlob = typeof fileOrUrl !== 'string';
      var src = isBlob ? URL.createObjectURL(fileOrUrl) : fileOrUrl;
      var video = document.createElement('video');
      var done = false;
      var result = { duration: 0, poster: '', width: 0, height: 0 };

      function finish() {
        if (done) return;
        done = true;
        if (isBlob) URL.revokeObjectURL(src);
        resolve(result);
      }
      function fail() { finish(); }

      video.preload = 'metadata';
      video.muted = true;
      video.playsInline = true;
      video.crossOrigin = 'anonymous';
      video.addEventListener('loadedmetadata', function () {
        result.duration = video.duration || 0;
        result.width = video.videoWidth;
        result.height = video.videoHeight;
        var target = Math.min(1.5, (video.duration || 0) / 3);
        try { video.currentTime = target; } catch (e) { fail(); }
      });
      video.addEventListener('seeked', function () {
        try {
          var w = 640;
          var h = Math.round(w * (video.videoHeight || 360) / (video.videoWidth || 640));
          var canvas = document.createElement('canvas');
          canvas.width = w; canvas.height = h;
          canvas.getContext('2d').drawImage(video, 0, 0, w, h);
          result.poster = canvas.toDataURL('image/jpeg', 0.72);
        } catch (e) { /* 跨域视频无法抽帧，忽略 */ }
        finish();
      });
      video.addEventListener('error', fail);
      setTimeout(fail, 8000);
      video.src = src;
    });
  }

  /* ---------------- 数据加载 ---------------- */
  function loadSeed() {
    return Promise.resolve(window.__PORTFOLIO_SEED__ || null);
  }

  function loadData() {
    var seedP = loadSeed();
    return Promise.all([
      DB.get('profile', 'me').catch(function () { return null; }),
      DB.getAll('videos').catch(function () { return []; }),
      DB.get('files', 'resume').catch(function () { return null; }),
      seedP
    ]).then(function (res) {
      var p = res[0], vids = res[1] || [], resume = res[2], seed = res[3];

      if (!p) {
        p = Object.assign({}, DEFAULT_PROFILE, seed && seed.profile ? seed.profile : { id: 'me' });
      }
      // 已下线字段：毕业时间 / 经历 / 获奖
      delete p.gradYear; delete p.timeline; delete p.awards;
      if (!vids.length && seed && Array.isArray(seed.videos)) vids = seed.videos;

      state.profile = p;
      state.videos = vids.sort(function (a, b) {
        if (!!b.pinned !== !!a.pinned) return b.pinned ? 1 : -1;
        return (b.order || 0) - (a.order || 0);
      });
      state.resume = resume || (seed && seed.resume) || null;
    });
  }

  /* ---------------- 渲染 ---------------- */
  function renderBindings() {
    $$('[data-bind]').forEach(function (el) {
      var key = el.getAttribute('data-bind');
      var val = state.profile[key];
      el.textContent = val || '';
      if (key === 'name') document.title = (val || '作品集') + ' · 作品集';
    });
    $('#year').textContent = new Date().getFullYear();
  }

  function renderHero() {
    var p = state.profile;

    // 大标题：拼音逐字从遮罩里升起
    var title = $('#heroTitle');
    var cn = p.name || '姓名';
    var py = String(p.pinyin || '').trim() || cn;
    title.setAttribute('aria-label', cn + ' ' + py);
    var idx = 0;
    title.innerHTML = py.split(/\s+/).map(function (word) {
      return '<span class="ht-word">' + word.split('').map(function (ch) {
        return '<span class="ht-mask"><span class="ht-ch" style="--i:' + (idx++) + '">' + esc(ch) + '</span></span>';
      }).join('') + '</span>';
    }).join('<span class="ht-gap"></span>');

    var items = [];
    if (p.age) items.push(p.age + ' 岁');
    if (p.school) items.push(p.school + (p.major ? ' · ' + p.major : ''));
    if (p.degree) items.push(p.degree);
    if (p.intent) items.push(p.intent.replace(/^求职意向[:：]\s*/, ''));
    $('#heroMeta').innerHTML = items.map(function (t, i) { return '<span style="--i:' + i + '">' + esc(t) + '</span>'; }).join('');
  }

  function renderAbout() {
    var p = state.profile;

    // 简介：首句保留导语样式，其余作编号能力卡片（紧凑双列）
    var bioArr = p.bio || [];

    // 头像
    var portrait = $('#portrait');
    if (p.avatar) {
      portrait.className = 'portrait reveal';
      portrait.innerHTML = '<img src="' + esc(p.avatar) + '" alt="' + esc(p.name) + '" />';
    } else {
      portrait.className = 'portrait is-empty reveal';
      portrait.innerHTML = 'PHOTO<br/>照片可上传';
    }

    // 基本信息
    var rows = [
      ['姓名', p.name], ['年龄', p.age ? p.age + ' 岁' : ''], ['毕业院校', p.school],
      ['专业', p.major], ['学历', p.degree],
      ['所在地', p.city], ['求职意向', (p.intent || '').replace(/^求职意向[:：]\s*/, '')]
    ].filter(function (r) { return r[1]; });
    $('#infoList').innerHTML = rows.map(function (r, i) {
      return '<div class="reveal" style="--i:' + i + '"><dt>' + esc(r[0]) + '</dt><dd>' + esc(r[1]) + '</dd></div>';
    }).join('');

    // 简介（首句作导语；其余合成一条时用整段排版，多条时才用卡片网格）
    var leadHtml = bioArr.length ? '<p class="reveal">' + esc(bioArr[0]) + '</p>' : '';
    var rest = bioArr.slice(1);
    var bodyHtml = '';
    if (rest.length === 1) {
      bodyHtml = '<p class="bio-single reveal">' + esc(rest[0]) + '</p>';
    } else if (rest.length > 1) {
      bodyHtml = '<div class="bio-grid">' + rest.map(function (t, i) {
        return '<div class="bio-point reveal" style="--i:' + i + '"><span class="bp-num mono">' + (i < 9 ? '0' : '') + (i + 1) + '</span><p>' + esc(t) + '</p></div>';
      }).join('') + '</div>';
    }
    $('#bio').innerHTML = leadHtml + bodyHtml;

    // 技能（编号列表）
    $('#skills').innerHTML = (p.skills || []).map(function (s, i) {
      return '<li class="reveal" style="--i:' + i + '"><span>' + (i < 9 ? '0' : '') + (i + 1) + '</span>' + esc(s) + '</li>';
    }).join('');
  }

  function catLabel(cat) { return cat === 'ai' ? 'AI 生成' : '实拍/AE'; }

  function visibleVideos() {
    return state.filter === 'all' ? state.videos : state.videos.filter(function (v) { return v.category === state.filter; });
  }

  function renderWork() {
    var list = visibleVideos();
    var total = state.videos.length;
    $('#workCount').textContent = (list.length < 10 ? '0' : '') + list.length + ' / ' + (total < 10 ? '0' : '') + total;

    $$('#filters .filter').forEach(function (b) {
      b.classList.toggle('is-active', b.getAttribute('data-filter') === state.filter);
    });

    var grid = $('#grid'), empty = $('#empty');
    if (!list.length) {
      grid.innerHTML = '';
      empty.hidden = false;
      return;
    }
    empty.hidden = true;

    grid.innerHTML = list.map(function (v, idx) {
      var info = v.blob ? { type: 'video' } : parseVideoUrl(v.url);
      var media;
      if (info && info.type === 'video' && (v.blob || v.url)) {
        media = '<video muted loop playsinline preload="metadata" data-src="' + esc(videoSrc(v)) + '"' +
          (v.poster ? ' poster="' + esc(v.poster) + '"' : '') + '></video>';
      } else if (v.poster) {
        media = '<img src="' + esc(v.poster) + '" alt="' + esc(v.title) + '" loading="lazy" />';
      } else {
        media = '<img src="' + placeholderPoster(v) + '" alt="" />';
      }

      var num = (idx < 9 ? '0' : '') + (idx + 1);
      return '<article class="card reveal" data-id="' + esc(v.id) + '" style="--i:' + (idx % 6) + '">' +
        '<div class="card-media">' + media +
          '<span class="badge' + (v.category === 'ai' ? ' is-ai' : '') + '">' + esc(catLabel(v.category)) + '</span>' +
          (v.duration ? '<span class="dur">' + fmtDuration(v.duration) + '</span>' : '') +
          '<div class="card-play"><span><svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M8 5.5v13l11-6.5z"/></svg></span></div>' +
        '</div>' +
        '<div class="card-body">' +
          '<div><h3 class="card-title">' + esc(v.title) + '</h3>' +
          (v.desc ? '<p class="card-sub">' + esc(v.desc) + '</p>' : '') + '</div>' +
          '<span class="card-meta">' + num + (v.year ? ' · ' + esc(v.year) : '') + '</span>' +
        '</div>' +
        (state.admin ? '<div class="card-tools">' +
          '<button data-action="edit-video" data-id="' + esc(v.id) + '">编辑</button>' +
          '<button data-action="pin-video" data-id="' + esc(v.id) + '">' + (v.pinned ? '取消置顶' : '置顶') + '</button>' +
          '<button class="danger" data-action="delete-video" data-id="' + esc(v.id) + '">删除</button>' +
        '</div>' : '') +
      '</article>';
    }).join('');

    // 悬停预览（仅本地/直链视频）
    $$('#grid .card').forEach(function (card) {
      var video = $('video', card);
      if (!video) return;
      card.addEventListener('mouseenter', function () {
        if (!video.src) video.src = video.getAttribute('data-src');
        var p = video.play();
        if (p && p.catch) p.catch(function () {});
      });
      card.addEventListener('mouseleave', function () { video.pause(); });
    });

    // 新渲染的卡片接入滚动入场/出场
    if (window.Motion) window.Motion.observe();
  }

  // 无封面时的占位图（按分类生成柔和渐变）
  function placeholderPoster(v) {
    var c1 = v.category === 'ai' ? '%23d8c3a5' : '%235b6b7a';
    var c2 = v.category === 'ai' ? '%232a2318' : '%23141a21';
    var svg = "<svg xmlns='http://www.w3.org/2000/svg' width='640' height='360'>" +
      "<defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='" + c1 + "'/><stop offset='1' stop-color='" + c2 + "'/></linearGradient></defs>" +
      "<rect width='640' height='360' fill='url(%23g)'/></svg>";
    return 'data:image/svg+xml;utf8,' + svg;
  }

  function renderResume() {
    var card = $('#resumeCard'), r = state.resume;
    var arrow = '<span class="arrow"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M7 17L17 7M9 7h8v8"/></svg></span>';
    if (r && (r.blob || r.url)) {
      card.innerHTML = '<div><h3>' + esc(r.name || '个人简历.pdf') + '</h3>' +
        '<p>点击查看完整简历附件，支持在线预览与下载。</p>' +
        '<div class="resume-meta mono"><span>PDF 附件</span><span>' + fmtSize(r.size) + '</span><span>更新于 ' + fmtDate(r.updatedAt) + '</span></div></div>' +
        '<div class="resume-cta"><span>查看简历</span>' + arrow + '</div>';
    } else {
      card.innerHTML = '<div><h3>简历附件</h3>' +
        '<p>还没有上传简历。' + (state.admin ? '点击这里上传 PDF 文件。' : '可稍后在「管理」中上传 PDF。') + '</p>' +
        '<div class="resume-meta mono"><span>PDF 附件</span><span>未上传</span></div></div>' +
        '<div class="resume-cta"><span>' + (state.admin ? '上传简历' : '查看简历') + '</span>' + arrow + '</div>';
    }
  }

  function renderContact() {
    var p = state.profile, items = [];
    var big = $('.contact-big');
    var bigText = (p.intent || '').replace(/^求职意向[:：]\s*/, '') || '期待与优秀的团队同行。';
    // 按 / 分段，段内不断行，避免「视觉设计」被从中间拆开
    big.innerHTML = bigText.split('/').map(function (s) {
      return '<span class="cb-seg">' + esc(s.trim()) + '</span>';
    }).join('<span class="cb-slash">/</span>');
    if (p.email) items.push({ label: 'Email', value: p.email, href: 'mailto:' + p.email, act: '发送邮件' });
    if (p.phone) items.push({ label: 'Phone', value: p.phone, href: 'tel:' + p.phone.replace(/[^\d+]/g, ''), act: '拨打电话' });
    if (p.wechat) items.push({ label: 'WeChat', value: p.wechat, copy: p.wechat, act: '复制' });
    (p.socials || []).forEach(function (s) {
      items.push({ label: s.label, value: s.url.replace(/^https?:\/\//, '').replace(/\/$/, ''), href: s.url, act: '访问', external: true });
    });

    $('#contactList').innerHTML = items.map(function (it) {
      var inner = '<span class="c-label">' + esc(it.label) + '</span>' +
        '<span class="c-value">' + esc(it.value) + '</span>' +
        '<span class="c-act">' + esc(it.act) + '</span>';
      if (it.copy) return '<li><button data-action="copy" data-value="' + esc(it.copy) + '">' + inner + '</button></li>';
      return '<li><a href="' + esc(it.href) + '"' + (it.external ? ' target="_blank" rel="noopener"' : '') + '>' + inner + '</a></li>';
    }).join('');
  }

  function renderAll() {
    renderBindings();
    renderHero();
    renderAbout();
    renderWork();
    renderResume();
    renderContact();
    if (window.Motion) window.Motion.observe();
  }

  /* ---------------- 灯箱播放 ---------------- */
  function openPlayer(id) {
    var v = state.videos.filter(function (x) { return x.id === id; })[0];
    if (!v) return;
    state.currentId = id;

    var stage = $('#playerStage');
    var info = v.blob ? { type: 'video', src: videoSrc(v) } : parseVideoUrl(v.url);
    stage.innerHTML = '';
    if (info && info.type === 'iframe') {
      stage.innerHTML = '<iframe src="' + esc(info.src) + '" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen></iframe>';
    } else if (info && info.src) {
      var video = document.createElement('video');
      video.src = info.src;
      video.controls = true;
      video.setAttribute('controlsList', 'nodownload');
      video.autoplay = true;
      video.playsInline = true;
      if (v.poster) video.poster = v.poster;
      video.addEventListener('contextmenu', function (e) { e.preventDefault(); });
      stage.appendChild(video);
    } else {
      stage.innerHTML = '<div class="empty" style="border:0;height:100%;display:grid;place-items:center;color:#888">暂无可播放的视频</div>';
    }

    var badge = $('#pBadge');
    badge.textContent = catLabel(v.category);
    badge.className = 'badge' + (v.category === 'ai' ? ' is-ai' : '');
    $('#pTitle').textContent = v.title;
    $('#pMeta').textContent = [v.year, v.duration ? fmtDuration(v.duration) : ''].filter(Boolean).join(' · ');
    $('#pDesc').textContent = v.desc || '';
    $('#pTools').innerHTML = (v.tools || []).map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('');

    $('#player').hidden = false;
    document.body.style.overflow = 'hidden';
  }

  function closePlayer() {
    var stage = $('#playerStage');
    var video = $('video', stage);
    if (video) { video.pause(); video.removeAttribute('src'); video.load(); }
    stage.innerHTML = '';
    $('#player').hidden = true;
    document.body.style.overflow = '';
    state.currentId = null;
  }

  function stepVideo(dir) {
    var list = visibleVideos();
    if (!list.length || !state.currentId) return;
    var i = list.findIndex(function (v) { return v.id === state.currentId; });
    var next = list[(i + dir + list.length) % list.length];
    closePlayer();
    openPlayer(next.id);
  }

  /* ---------------- 简历查看 ---------------- */
  function openResume() {
    var r = state.resume;
    if (!r || (!r.blob && !r.url)) {
      if (state.admin) { $('#fileResume').click(); return; }
      toast('还没有上传简历附件');
      return;
    }
    var url = r.blob ? URL.createObjectURL(r.blob) : r.url;
    $('#resumeFrame').innerHTML = '<iframe src="' + url + '#toolbar=1" title="简历预览"></iframe>';
    $('#resumeName').textContent = (r.name || '个人简历.pdf') + ' · ' + fmtSize(r.size);
    var dl = $('#resumeDownload');
    dl.href = url;
    dl.setAttribute('download', r.name || '个人简历.pdf');
    $('#resumeModal').hidden = false;
    document.body.style.overflow = 'hidden';
  }

  function closeResume() {
    var frame = $('#resumeFrame');
    var ifr = $('iframe', frame);
    if (ifr) URL.revokeObjectURL(ifr.src);
    frame.innerHTML = '';
    $('#resumeModal').hidden = true;
    document.body.style.overflow = '';
  }

  function handleResumeFile(file) {
    if (!file) return;
    if (!/pdf$/i.test(file.type || file.name)) { toast('请上传 PDF 格式的简历'); return; }
    var record = { id: 'resume', name: file.name, type: file.type, size: file.size, blob: file, updatedAt: Date.now() };
    DB.put('files', record).then(function () {
      state.resume = record;
      renderResume();
      toast('简历已更新');
      if (!$('#resumeModal').hidden) openResume();
    });
  }

  /* ---------------- 通用弹窗表单 ---------------- */
  var dialogSubmitHandler = null;

  function openDialog(title, fields, onSubmit, submitText) {
    $('#dialogTitle').textContent = title;
    $('#dialogSubmit').textContent = submitText || '保存';

    var html = fields.map(function (f) {
      if (f.type === 'row') {
        return '<div class="field-row">' + f.children.map(renderField).join('') + '</div>';
      }
      return renderField(f);
    }).join('');
    $('#dialogForm').innerHTML = html;
    dialogSubmitHandler = onSubmit;
    $('#dialog').hidden = false;
    document.body.style.overflow = 'hidden';
    var first = $('#dialogForm input, #dialogForm textarea, #dialogForm select');
    if (first) setTimeout(function () { first.focus(); }, 60);
  }

  function renderField(f) {
    var id = 'f_' + f.name;
    var head = '<label for="' + id + '">' + esc(f.label) + '</label>';
    var hint = f.hint ? '<span class="hint">' + esc(f.hint) + '</span>' : '';
    var v = f.value == null ? '' : f.value;

    if (f.type === 'textarea') {
      return '<div class="field">' + head + '<textarea id="' + id + '" name="' + f.name + '" rows="' + (f.rows || 4) + '">' + esc(v) + '</textarea>' + hint + '</div>';
    }
    if (f.type === 'select') {
      return '<div class="field">' + head + '<select id="' + id + '" name="' + f.name + '">' +
        f.options.map(function (o) {
          return '<option value="' + esc(o.value) + '"' + (o.value === v ? ' selected' : '') + '>' + esc(o.label) + '</option>';
        }).join('') + '</select>' + hint + '</div>';
    }
    if (f.type === 'file') {
      return '<div class="field">' + head +
        '<div class="dropzone" data-file-target="' + f.name + '"><strong>点击选择或拖入文件</strong><span class="hint">' + esc(f.hint || '') + '</span></div>' +
        '<input type="file" id="' + id + '" name="' + f.name + '" accept="' + esc(f.accept || '') + '" hidden />' + '</div>';
    }
    return '<div class="field">' + head + '<input type="' + (f.type || 'text') + '" id="' + id + '" name="' + f.name + '" value="' + esc(v) + '"' + (f.placeholder ? ' placeholder="' + esc(f.placeholder) + '"' : '') + ' />' + hint + '</div>';
  }

  function formValues() {
    var out = {};
    $$('#dialogForm [name]').forEach(function (el) { out[el.name] = el.value; });
    return out;
  }

  function closeDialog() {
    $('#dialog').hidden = true;
    document.body.style.overflow = '';
    dialogSubmitHandler = null;
  }

  /* ---------------- 编辑个人资料 ---------------- */
  function editProfile() {
    var p = state.profile;
    var lines = function (arr, fn) { return (arr || []).map(fn).join('\n'); };

    openDialog('编辑个人资料', [
      { type: 'row', children: [
        { name: 'name', label: '姓名', value: p.name },
        { name: 'enName', label: '英文名 / 拼音', value: p.enName }
      ]},
      { name: 'role', label: '身份标签', value: p.role, hint: '显示在导航栏右侧，例如：视频创作者 / AIGC 视觉' },
      { name: 'tagline', label: '首屏一句话介绍', value: p.tagline },
      { type: 'row', children: [
        { name: 'age', label: '年龄', value: p.age },
        { name: 'city', label: '所在地', value: p.city }
      ]},
      { type: 'row', children: [
        { name: 'school', label: '毕业院校', value: p.school },
        { name: 'major', label: '专业', value: p.major }
      ]},
      { type: 'row', children: [
        { name: 'degree', label: '学历', value: p.degree },
        { name: 'intent', label: '求职意向', value: p.intent }
      ]},
      { type: 'row', children: [
        { name: 'email', label: '邮箱', value: p.email },
        { name: 'phone', label: '电话', value: p.phone }
      ]},
      { name: 'wechat', label: '微信', value: p.wechat },
      { name: 'avatar', type: 'file', label: '头像 / 形象照', accept: 'image/*', hint: '建议 4:5 竖版，JPG 或 PNG' },
      { name: 'bio', type: 'textarea', rows: 6, label: '个人简介', value: (p.bio || []).join('\n'), hint: '每行一段，第一段会略大显示' },
      { name: 'skills', type: 'textarea', rows: 3, label: '技能与工具', value: (p.skills || []).join('，'), hint: '用逗号或换行分隔' },
      { name: 'socials', type: 'textarea', rows: 3, label: '社交主页', value: lines(p.socials, function (s) {
          return [s.label, s.url].join(' | ');
        }), hint: '每行一条，用 | 分隔：名称 | 链接' }
    ], function (vals, form) {
      var avatarInput = form.querySelector('input[name="avatar"]');
      var file = avatarInput && avatarInput.files && avatarInput.files[0];

      var next = Object.assign({}, p, {
        name: vals.name.trim() || p.name,
        enName: vals.enName.trim(),
        role: vals.role.trim(),
        tagline: vals.tagline.trim(),
        age: vals.age.trim(),
        city: vals.city.trim(),
        school: vals.school.trim(),
        major: vals.major.trim(),
        degree: vals.degree.trim(),
        intent: vals.intent.trim(),
        email: vals.email.trim(),
        phone: vals.phone.trim(),
        wechat: vals.wechat.trim(),
        bio: splitList(vals.bio),
        skills: splitList(vals.skills),
        socials: vals.socials.split('\n').map(function (l) { return l.split('|').map(function (s) { return s.trim(); }); })
          .filter(function (a) { return a[0]; })
          .map(function (a) { return { label: a[0], url: a[1] || '' }; })
      });
      // 已移除的字段不再保留
      delete next.gradYear; delete next.timeline; delete next.awards;

      var save = function () {
        return DB.put('profile', next).then(function () {
          state.profile = next;
          renderAll();
          toast('资料已保存');
        });
      };

      if (file) {
        return readImage(file, 720).then(function (dataUrl) {
          next.avatar = dataUrl;
          return save();
        });
      }
      return save();
    });
  }

  function readImage(file, maxW) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () {
        var img = new Image();
        img.onload = function () {
          var scale = Math.min(1, maxW / img.width);
          var c = document.createElement('canvas');
          c.width = Math.round(img.width * scale);
          c.height = Math.round(img.height * scale);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          resolve(c.toDataURL('image/jpeg', 0.86));
        };
        img.onerror = reject;
        img.src = reader.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  /* ---------------- 上传视频 ---------------- */
  function openUploadDialog() {
    openDialog('上传视频作品', [
      { name: 'category', type: 'select', label: '分类', value: state.filter === 'live' ? 'live' : 'ai',
        options: [{ value: 'ai', label: 'AI 生成' }, { value: 'live', label: '实拍/AE' }] },
      { name: 'drop', type: 'file', label: '视频文件', accept: 'video/*', hint: '支持 MP4 / MOV / WebM，可一次选多个；封面会自动从视频中抽取' }
    ], function (vals, form) {
      var input = form.querySelector('input[name="drop"]');
      var files = input && input.files ? Array.prototype.slice.call(input.files) : [];
      if (!files.length) { toast('请先选择视频文件'); return Promise.reject(); }
      return addFiles(files, vals.category);
    }, '开始上传');
  }

  function addFiles(files, category) {
    var bar = document.createElement('div');
    bar.className = 'progress';
    bar.innerHTML = '<i></i>';
    $('#dialogForm').appendChild(bar);
    var fill = bar.querySelector('i');

    var maxOrder = state.videos.reduce(function (m, v) { return Math.max(m, v.order || 0); }, 0);
    var chain = Promise.resolve();
    var added = [];

    files.forEach(function (file, i) {
      chain = chain.then(function () {
        return probeVideo(file).then(function (meta) {
          var rec = {
            id: uid(),
            title: file.name.replace(/\.[^.]+$/, ''),
            category: category,
            desc: '',
            year: String(new Date().getFullYear()),
            tools: [],
            blob: file,
            size: file.size,
            duration: meta.duration,
            poster: meta.poster,
            order: maxOrder + files.length - i,
            pinned: false,
            createdAt: Date.now()
          };
          added.push(rec);
          fill.style.width = Math.round((i + 1) / files.length * 100) + '%';
          return DB.put('videos', rec);
        });
      });
    });

    return chain.then(function () {
      state.videos = added.concat(state.videos);
      closeDialog();
      renderWork();
      toast('已添加 ' + added.length + ' 个作品，可点「编辑」补充说明');
    }).catch(function (err) {
      console.error(err);
      toast('上传失败：' + (err && err.message || '存储空间不足或浏览器限制'));
    });
  }

  /* ---------------- 外链作品 ---------------- */
  function openLinkDialog() {
    openDialog('添加外链作品', [
      { name: 'title', label: '标题', value: '' },
      { name: 'url', type: 'url', label: '视频链接', value: '', hint: '支持 Bilibili、YouTube、Vimeo 链接，或可直接播放的 MP4 地址' },
      { type: 'row', children: [
        { name: 'category', type: 'select', label: '分类', value: state.filter === 'live' ? 'live' : 'ai',
          options: [{ value: 'ai', label: 'AI 生成' }, { value: 'live', label: '实拍/AE' }] },
        { name: 'year', label: '年份', value: String(new Date().getFullYear()) }
      ]},
      { name: 'desc', type: 'textarea', rows: 3, label: '作品说明', value: '' },
      { name: 'tools', label: '工具 / 标签', value: '', hint: '用逗号分隔，例如：Midjourney，Runway，剪映' }
    ], function (vals) {
      if (!vals.title.trim() || !vals.url.trim()) { toast('请填写标题和链接'); return Promise.reject(); }
      var info = parseVideoUrl(vals.url);
      var maxOrder = state.videos.reduce(function (m, v) { return Math.max(m, v.order || 0); }, 0);
      var rec = {
        id: uid(), title: vals.title.trim(), category: vals.category, url: vals.url.trim(),
        desc: vals.desc.trim(), year: vals.year.trim(), tools: splitList(vals.tools),
        poster: '', duration: 0, order: maxOrder + 1, pinned: false, createdAt: Date.now()
      };
      var probe = info && info.type === 'video' ? probeVideo(rec.url) : Promise.resolve({ poster: '', duration: 0 });
      return probe.then(function (meta) {
        rec.poster = meta.poster || '';
        rec.duration = meta.duration || 0;
        return DB.put('videos', rec);
      }).then(function () {
        state.videos.unshift(rec);
        closeDialog();
        renderWork();
        toast('已添加外链作品');
      });
    });
  }

  /* ---------------- 编辑 / 删除 / 置顶 ---------------- */
  function editVideo(id) {
    var v = state.videos.filter(function (x) { return x.id === id; })[0];
    if (!v) return;
    openDialog('编辑作品', [
      { name: 'title', label: '标题', value: v.title },
      { type: 'row', children: [
        { name: 'category', type: 'select', label: '分类', value: v.category,
          options: [{ value: 'ai', label: 'AI 生成' }, { value: 'live', label: '实拍/AE' }] },
        { name: 'year', label: '年份', value: v.year || '' }
      ]},
      { name: 'desc', type: 'textarea', rows: 4, label: '作品说明', value: v.desc || '', hint: '建议写清：创作背景、你的角色、使用流程、成果数据' },
      { name: 'tools', label: '工具 / 标签', value: (v.tools || []).join('，'), hint: '用逗号分隔' },
      { name: 'replace', type: 'file', label: '替换视频文件（可选）', accept: 'video/*', hint: v.blob ? '当前为本地文件：' + fmtSize(v.size) : '当前为外链作品' }
    ], function (vals, form) {
      var input = form.querySelector('input[name="replace"]');
      var file = input && input.files && input.files[0];
      var next = Object.assign({}, v, {
        title: vals.title.trim() || v.title,
        category: vals.category,
        year: vals.year.trim(),
        desc: vals.desc.trim(),
        tools: splitList(vals.tools)
      });
      var done = function () {
        return DB.put('videos', next).then(function () {
          state.videos = state.videos.map(function (x) { return x.id === id ? next : x; });
          if (objectUrls[id]) { URL.revokeObjectURL(objectUrls[id]); delete objectUrls[id]; }
          closeDialog();
          renderWork();
          toast('已保存');
        });
      };
      if (file) {
        return probeVideo(file).then(function (meta) {
          next.blob = file; next.size = file.size;
          next.duration = meta.duration; next.poster = meta.poster || next.poster;
          return done();
        });
      }
      return done();
    });
  }

  function deleteVideo(id) {
    var v = state.videos.filter(function (x) { return x.id === id; })[0];
    if (!v) return;
    if (!confirm('确定删除《' + v.title + '》？此操作无法撤销。')) return;
    DB.delete('videos', id).then(function () {
      if (objectUrls[id]) { URL.revokeObjectURL(objectUrls[id]); delete objectUrls[id]; }
      state.videos = state.videos.filter(function (x) { return x.id !== id; });
      renderWork();
      toast('已删除');
    });
  }

  function pinVideo(id) {
    var v = state.videos.filter(function (x) { return x.id === id; })[0];
    if (!v) return;
    v.pinned = !v.pinned;
    DB.put('videos', v).then(function () {
      state.videos.sort(function (a, b) {
        if (!!b.pinned !== !!a.pinned) return b.pinned ? 1 : -1;
        return (b.order || 0) - (a.order || 0);
      });
      renderWork();
      toast(v.pinned ? '已置顶' : '已取消置顶');
    });
  }

  /* ---------------- 导入 / 导出 ---------------- */
  function exportData() {
    var videos = state.videos.map(function (v) {
      var copy = Object.assign({}, v);
      delete copy.blob; // 本地文件无法导出为 JSON，发布时请改用外链
      return copy;
    });
    var payload = { version: 1, exportedAt: new Date().toISOString(), profile: state.profile, videos: videos };
    var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'portfolio-data.json';
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    toast('已导出（本地视频文件需重新上传或改用外链）');
  }

  function importData(file) {
    var reader = new FileReader();
    reader.onload = function () {
      var data;
      try { data = JSON.parse(reader.result); } catch (e) { toast('文件格式错误'); return; }
      var jobs = [];
      if (data.profile) {
        data.profile.id = 'me';
        jobs.push(DB.put('profile', data.profile).then(function () { state.profile = data.profile; }));
      }
      if (Array.isArray(data.videos)) {
        data.videos.forEach(function (v) { jobs.push(DB.put('videos', v)); });
        state.videos = data.videos.concat(state.videos.filter(function (x) {
          return !data.videos.some(function (y) { return y.id === x.id; });
        }));
      }
      Promise.all(jobs).then(function () { renderAll(); toast('导入完成'); });
    };
    reader.readAsText(file);
  }

  /* ---------------- 主题 / 管理模式 ---------------- */
  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    try { localStorage.setItem('portfolio_theme', theme); } catch (e) {}
  }

  function toggleAdmin() {
    state.admin = !state.admin;
    document.body.classList.toggle('admin-on', state.admin);
    $('#adminToggle').textContent = state.admin ? '完成' : '管理';
    $('#adminToggle2').textContent = state.admin ? '退出管理' : '进入管理';
    renderWork();
    renderResume();
    toast(state.admin ? '已进入管理模式：可上传作品、编辑资料与简历' : '已退出管理模式');
  }

  /* ---------------- 事件绑定 ---------------- */
  function bindEvents() {
    document.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-action]');
      if (!btn) return;
      var action = btn.getAttribute('data-action');
      var id = btn.getAttribute('data-id');

      switch (action) {
        case 'toggle-theme':
          applyTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
          break;
        case 'toggle-admin': toggleAdmin(); break;
        case 'open-resume': openResume(); break;
        case 'close-resume': closeResume(); break;
        case 'close-player': closePlayer(); break;
        case 'close-dialog': closeDialog(); break;
        case 'prev-video': stepVideo(-1); break;
        case 'next-video': stepVideo(1); break;
        case 'edit-profile': editProfile(); break;
        case 'open-upload': openUploadDialog(); break;
        case 'open-link': openLinkDialog(); break;
        case 'edit-video': editVideo(id); break;
        case 'delete-video': deleteVideo(id); break;
        case 'pin-video': pinVideo(id); break;
        case 'upload-resume': $('#fileResume').click(); break;
        case 'export-data': exportData(); break;
        case 'import-data': $('#fileImport').click(); break;
        case 'copy':
          copyText(btn.getAttribute('data-value')).then(function () { toast('已复制：' + btn.getAttribute('data-value')); });
          break;
      }
    });

    // 点击卡片打开播放（管理模式下点按钮不触发）
    $('#grid').addEventListener('click', function (e) {
      if (e.target.closest('[data-action]')) return;
      var card = e.target.closest('.card');
      if (card) openPlayer(card.getAttribute('data-id'));
    });

    // 筛选
    $('#filters').addEventListener('click', function (e) {
      var b = e.target.closest('.filter');
      if (!b) return;
      state.filter = b.getAttribute('data-filter');
      renderWork();
    });

    // 简历卡片键盘可达
    $('#resumeCard').addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openResume(); }
    });

    // 弹窗表单提交
    $('#dialogForm').addEventListener('submit', function (e) {
      e.preventDefault();
      if (!dialogSubmitHandler) return;
      var r = dialogSubmitHandler(formValues(), e.target);
      if (r && r.then) {
        var btn = $('#dialogSubmit');
        btn.disabled = true;
        r.then(closeDialog).catch(function () {}).then(function () { btn.disabled = false; });
      }
    });
    $('#dialogSubmit').addEventListener('click', function (e) {
      e.preventDefault();
      $('#dialogForm').requestSubmit();
    });

    // 弹窗内 dropzone
    $('#dialogForm').addEventListener('click', function (e) {
      var zone = e.target.closest('.dropzone');
      if (!zone) return;
      var input = $('#dialogForm input[name="' + zone.getAttribute('data-file-target') + '"]');
      if (input) input.click();
    });
    $('#dialogForm').addEventListener('change', function (e) {
      if (e.target.type === 'file') {
        var zone = $('#dialogForm .dropzone[data-file-target="' + e.target.name + '"]');
        if (zone && e.target.files.length) {
          var names = Array.prototype.map.call(e.target.files, function (f) { return f.name; }).join('、');
          zone.innerHTML = '<strong>已选择 ' + e.target.files.length + ' 个文件</strong><span class="hint">' + esc(names) + '</span>';
        }
      }
    });
    $('#dialogForm').addEventListener('dragover', function (e) {
      var zone = e.target.closest('.dropzone');
      if (zone) { e.preventDefault(); zone.classList.add('is-over'); }
    });
    $('#dialogForm').addEventListener('dragleave', function (e) {
      var zone = e.target.closest('.dropzone');
      if (zone) zone.classList.remove('is-over');
    });
    $('#dialogForm').addEventListener('drop', function (e) {
      var zone = e.target.closest('.dropzone');
      if (!zone) return;
      e.preventDefault();
      zone.classList.remove('is-over');
      var input = $('#dialogForm input[name="' + zone.getAttribute('data-file-target') + '"]');
      if (input && e.dataTransfer.files.length) {
        input.files = e.dataTransfer.files;
        input.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });

    // 简历文件
    $('#fileResume').addEventListener('change', function (e) {
      handleResumeFile(e.target.files[0]);
      e.target.value = '';
    });
    // 导入
    $('#fileImport').addEventListener('change', function (e) {
      if (e.target.files[0]) importData(e.target.files[0]);
      e.target.value = '';
    });

    // 键盘
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (!$('#dialog').hidden) closeDialog();
        else if (!$('#player').hidden) closePlayer();
        else if (!$('#resumeModal').hidden) closeResume();
      }
      if (!$('#player').hidden) {
        if (e.key === 'ArrowLeft') stepVideo(-1);
        if (e.key === 'ArrowRight') stepVideo(1);
      }
    });

    // 导航滚动态
    var nav = $('#nav');
    window.addEventListener('scroll', function () {
      nav.classList.toggle('is-scrolled', window.scrollY > 30);
    }, { passive: true });
  }

  /* ---------------- 启动 ---------------- */
  function init() {
    try {
      var saved = localStorage.getItem('portfolio_theme');
      if (saved) applyTheme(saved);
    } catch (e) {}

    bindEvents();

    loadData().then(function () {
      renderAll();
      if (window.Motion) window.Motion.init();
    }).catch(function (err) {
      console.error(err);
      state.profile = DEFAULT_PROFILE;
      state.videos = [];
      renderAll();
      if (window.Motion) window.Motion.init();
      toast('本地数据库不可用，已以示例内容显示');
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
