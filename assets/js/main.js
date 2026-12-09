/* 作品集前端：数据来自 data/bundle.js（window.__PORTFOLIO__）
 * 有本地服务时（node server.js）额外启用上传 / 编辑 / 扫描 */
(function () {
  'use strict';

  var DATA = window.__PORTFOLIO__ || { profile: {}, works: [], categories: [] };
  var state = {
    works: (DATA.works || []).slice(),
    profile: DATA.profile || {},
    categories: DATA.categories || [],
    filter: { group: 'all', cat: 'all' },
    admin: false,
    visible: [],
    modalIdx: -1,
    editing: null,
    uploadCat: null,
  };

  var $ = function (s, el) { return (el || document).querySelector(s); };
  var $$ = function (s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function catOf(w) {
    return state.categories.find(function (c) { return c.group === w.group && c.cat === w.cat; }) || null;
  }
  function catText(w) {
    var c = catOf(w);
    return c ? c.groupLabel + ' · ' + c.label : (w.group === 'ai' ? 'AI 生成' : '实拍');
  }
  function isAI(w) { return w.group === 'ai'; }

  function fmtDur(sec) {
    var s = Math.round(Number(sec));
    if (!s || !isFinite(s)) return '';
    var m = Math.floor(s / 60);
    var r = s % 60;
    return m + ':' + (r < 10 ? '0' : '') + r;
  }

  /* ---------- 主题 ---------- */
  function initTheme() {
    var saved = null;
    try { saved = localStorage.getItem('pf-theme'); } catch (e) {}
    if (saved === 'dark' || saved === 'light') document.documentElement.setAttribute('data-theme', saved);
    $('#themeToggle').addEventListener('click', function () {
      var cur = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', cur);
      try { localStorage.setItem('pf-theme', cur); } catch (e) {}
    });
  }

  /* ---------- 个人资料 ---------- */
  function renderProfile() {
    var p = state.profile || {};
    var name = p.name || '你的姓名';
    document.title = name + ' — 作品集';

    $('#navName').textContent = name;
    $('#footName').textContent = name;
    var introName = $('#introName');
    if (introName) introName.textContent = name;
    $('#footYear').textContent = '© ' + new Date().getFullYear() + ' · ' + (p.enName || '').toUpperCase();

    $('#heroEyebrow').textContent = p.status || p.title || '';
    $('#heroName').textContent = name;
    $('#heroTagline').textContent = p.tagline || p.title || '';

    var meta = [
      ['毕业院校', p.school],
      ['专业', p.major],
      ['学历', [p.degree, p.gradYear ? p.gradYear + ' 届' : ''].filter(Boolean).join(' · ')],
      ['所在城市', p.city],
    ].filter(function (m) { return m[1]; });
    $('#heroMeta').innerHTML = meta.map(function (m) {
      return '<div><dt>' + esc(m[0]) + '</dt><dd>' + esc(m[1]) + '</dd></div>';
    }).join('');
    $('#heroMeta').hidden = !meta.length;

    // 首屏数据
    var statItems = [
      ['作品', activeWorks().length],
      ['分类', state.categories.length],
      ['工具', (p.tools || []).length],
    ];
    $('#stats').innerHTML = statItems.map(function (s) {
      return '<li><b data-count="' + s[1] + '">0</b><span>' + esc(s[0]) + '</span></li>';
    }).join('');

    // 头像
    var box = $('#avatarBox');
    if (p.avatar) {
      box.innerHTML = '<img src="' + esc(p.avatar) + '" alt="' + esc(name) + '" loading="lazy" />';
    } else {
      box.textContent = name.slice(0, 1);
    }

    // 自我介绍
    var about = Array.isArray(p.about) ? p.about : String(p.about || '').split('\n');
    about = about.filter(function (t) { return String(t).trim(); });
    $('#aboutText').innerHTML = about.length
      ? about.map(function (t) { return '<p>' + esc(t) + '</p>'; }).join('')
      : '<p>还没有填写自我介绍。</p>';

    // 教育 / 经历
    function tl(items) {
      return (items || []).map(function (it) {
        return '<li><span class="tl__period">' + esc(it.period || '') + '</span>' +
          '<div><div class="tl__title">' + esc(it.school || it.org || '') + '</div>' +
          (it.major || it.role ? '<div class="tl__sub">' + esc(it.major || it.role) + '</div>' : '') +
          (it.note ? '<div class="tl__note">' + esc(it.note) + '</div>' : '') +
          '</div></li>';
      }).join('');
    }
    var edu = tl(p.education);
    $('#eduList').innerHTML = edu || '<li><span class="tl__period">—</span><div class="tl__sub">暂未填写</div></li>';
    var exp = tl(p.experience);
    $('#expList').innerHTML = exp || '<li><span class="tl__period">—</span><div class="tl__sub">暂未填写</div></li>';
    $('#expList').parentNode.hidden = !exp;

    function chips(arr) {
      return (arr || []).map(function (t) { return '<span>' + esc(t) + '</span>'; }).join('');
    }
    $('#skillList').innerHTML = chips(p.skills) || '<span>暂未填写</span>';
    $('#toolList').innerHTML = chips(p.tools) || '<span>暂未填写</span>';

    var awards = p.awards || [];
    $('#awardBlock').hidden = !awards.length;
    $('#awardList').innerHTML = awards.map(function (a) {
      return '<li><span class="tl__period">' + esc(a.year || '') + '</span><div class="tl__title">' + esc(a.title || '') + '</div></li>';
    }).join('');

    // 简历
    var resume = p.resume || '';
    $('#resumeDesc').textContent = resume
      ? 'PDF 附件，点击可在线预览或下载。'
      : '还没有上传简历。启动本地服务后，在「管理素材 → 简历/头像」里上传 PDF。';
    $('#resumeView').disabled = !resume;
    var dl = $('#resumeDownload');
    dl.hidden = !resume;
    dl.href = resume || '#';
    $('#resumeModalDownload').href = resume || '#';
    $('#resumeModalDownload').hidden = !resume;
    $('#resumePreviewBtn').disabled = !resume;
    $('.resume__hint').hidden = !resume;
    $('#resumePaper').innerHTML = resume
      ? '<iframe src="' + esc(resume) + '#toolbar=0&navpanes=0&view=FitH" title="简历预览" loading="lazy"></iframe>'
      : '<span class="doc-fallback">简历 PDF 预览<br/>（上传后显示）</span>';
    $('#heroResumeBtn').disabled = !resume;

    // 联系
    var mail = p.email || 'your@email.com';
    $('#mailText').innerHTML = mail.split('').map(function (ch, i) {
      return '<span class="mail-char" style="--i:' + i + '">' + esc(ch) + '</span>';
    }).join('');
    var items = [];
    if (p.email) items.push(['邮箱', '<button class="v" type="button" data-copy="' + esc(p.email) + '">' + esc(p.email) + '</button>']);
    if (p.wechat) items.push(['微信', '<button class="v" type="button" data-copy="' + esc(p.wechat) + '">' + esc(p.wechat) + ' <span class="mono">复制</span></button>']);
    if (p.phone) items.push(['电话', '<a class="v" href="tel:' + esc(p.phone) + '">' + esc(p.phone) + '</a>']);
    if (p.city) items.push(['城市', '<span class="v">' + esc(p.city) + '</span>']);
    (p.links || []).forEach(function (l) {
      if (!l || !l.url) return;
      items.push([l.label || '链接', '<a class="v" href="' + esc(l.url) + '" target="_blank" rel="noopener">' + esc(l.label || l.url) + ' ↗</a>']);
    });
    $('#contactList').innerHTML = items.map(function (it) {
      return '<div class="contact__item"><span class="k">' + esc(it[0]) + '</span>' + it[1] + '</div>';
    }).join('');

    splitAll();
    buildMarquee();
    initCounters();
  }

  /* ---------- 筛选 ---------- */
  function activeWorks() {
    return state.works.filter(function (w) { return !w.missing; });
  }

  function countOf(group, cat) {
    return activeWorks().filter(function (w) {
      if (group !== 'all' && w.group !== group) return false;
      if (cat !== 'all' && w.cat !== cat) return false;
      return true;
    }).length;
  }

  function renderFilters() {
    var html = '';
    html += '<button class="chip' + (state.filter.group === 'all' ? ' is-active' : '') + '" type="button" data-group="all" data-cat="all">全部<small>' + countOf('all', 'all') + '</small></button>';

    ['ai', 'live'].forEach(function (g) {
      var cats = state.categories.filter(function (c) { return c.group === g; });
      if (!cats.length) return;
      html += '<span class="filters__group"><span class="filters__label">' + esc(cats[0].groupLabel) + '</span>';
      cats.forEach(function (c) {
        var active = state.filter.group === g && state.filter.cat === c.cat;
        html += '<button class="chip' + (active ? ' is-active' : '') + '" type="button" data-group="' + c.group + '" data-cat="' + c.cat + '">' + esc(c.label) + '<small>' + countOf(c.group, c.cat) + '</small></button>';
      });
      html += '</span>';
    });
    $('#filters').innerHTML = html;
  }

  function filteredWorks() {
    return activeWorks().filter(function (w) {
      if (state.filter.group !== 'all' && w.group !== state.filter.group) return false;
      if (state.filter.cat !== 'all' && w.cat !== state.filter.cat) return false;
      return true;
    });
  }

  /* ---------- 作品网格 ---------- */
  function cardHTML(w, i) {
    var sub = [w.role, w.client].filter(Boolean).join(' · ');
    var dur = fmtDur(w.duration);
    var poster = w.poster
      ? '<img src="' + esc(w.poster) + '" alt="" loading="lazy" />'
      : '';
    var idx = (i + 1 < 10 ? '0' : '') + (i + 1);
    return '<article class="card reveal" style="--d:' + Math.min(i, 6) * 70 + 'ms">' +
      '<button class="card__media" type="button" data-i="' + i + '" data-cursor="PLAY" aria-label="播放 ' + esc(w.title) + '">' +
      poster +
      '<video muted playsinline preload="none"></video>' +
      '<span class="card__glare"></span>' +
      '<span class="card__badge' + (isAI(w) ? ' is-ai' : '') + '"><i></i>' + esc(catText(w)) + '</span>' +
      (dur ? '<span class="card__dur">' + dur + '</span>' : '') +
      '<span class="card__play"><span>▶</span></span>' +
      '</button>' +
      '<div class="card__body"><div class="card__row">' +
      '<span class="card__idx mono">' + idx + '</span>' +
      '<h3 class="card__title">' + esc(w.title) + '</h3>' +
      '<span class="mono">' + esc(w.year || '') + '</span>' +
      '</div>' + (sub ? '<p class="card__sub">' + esc(sub) + '</p>' : '') + '</div>' +
      '</article>';
  }

  function renderGrid() {
    state.visible = filteredWorks();
    var grid = $('#grid');
    var empty = $('#empty');
    if (!state.visible.length) {
      grid.innerHTML = '';
      empty.hidden = false;
      empty.innerHTML = state.admin
        ? '<strong>这个分类还没有作品</strong>点右上角「管理素材」直接拖视频上传，或把文件放进 <code>videos/</code> 对应文件夹后刷新。'
        : '<strong>这个分类还没有作品</strong>视频素材上传后会自动显示在这里。';
    } else {
      empty.hidden = true;
      grid.innerHTML = state.visible.map(cardHTML).join('');
    }
    var total = activeWorks().length;
    $('#worksSub').textContent = total
      ? '共 ' + total + ' 个作品 · 点击任意作品查看详情与完整播放。'
      : '点击任意作品可查看详情与完整播放。';
    observeReveal();
    bindCards();
  }

  function bindCards() {
    var canHover = window.matchMedia('(hover: hover)').matches;
    $$('.card__media').forEach(function (btn) {
      var video = $('video', btn);
      btn.addEventListener('mouseenter', function () {
        if (!canHover) return;
        var w = state.visible[Number(btn.dataset.i)];
        if (!w || !w.file) return;
        if (!video.getAttribute('src')) video.setAttribute('src', w.file);
        var p = video.play();
        if (p && p.then) p.then(function () { btn.classList.add('is-playing'); }).catch(function () {});
        else btn.classList.add('is-playing');
      });
      btn.addEventListener('mouseleave', function () {
        video.pause();
        btn.classList.remove('is-playing');
      });
      btn.addEventListener('mousemove', function (e) {
        if (!canHover) return;
        var r = btn.getBoundingClientRect();
        var px = (e.clientX - r.left) / r.width;
        var py = (e.clientY - r.top) / r.height;
        btn.style.setProperty('--rx', ((0.5 - py) * 9).toFixed(2) + 'deg');
        btn.style.setProperty('--ry', ((px - 0.5) * 9).toFixed(2) + 'deg');
        btn.style.setProperty('--gx', (px * 100).toFixed(1) + '%');
        btn.style.setProperty('--gy', (py * 100).toFixed(1) + '%');
        btn.classList.add('is-tilt');
      });
      btn.addEventListener('mouseleave', function () {
        btn.classList.remove('is-tilt');
        btn.style.setProperty('--rx', '0deg');
        btn.style.setProperty('--ry', '0deg');
      });
      btn.addEventListener('click', function () {
        openModal(Number(btn.dataset.i), btn);
      });
    });
  }

  /* ---------- 首屏精选 ---------- */
  function renderShowreel() {
    var list = activeWorks();
    var w = list.find(function (x) { return x.featured; }) || list[0];
    var media = $('#showreelMedia');
    if (!w) {
      media.classList.add('is-empty');
      media.innerHTML = '精选作品（上传视频后自动显示）';
      $('#showreelTitle').textContent = '精选作品';
      $('#showreelTag').textContent = '';
      return;
    }
    media.classList.remove('is-empty');
    media.innerHTML = (w.poster ? '<img src="' + esc(w.poster) + '" alt="" />' : '') +
      '<span class="card__play" style="opacity:1"><span>▶</span></span>';
    $('#showreelTitle').textContent = w.title;
    $('#showreelTag').textContent = catText(w);
    media.onclick = function () {
      var idx = state.visible.indexOf(w);
      if (idx >= 0) openModal(idx, media);
      else {
        state.filter = { group: 'all', cat: 'all' };
        renderFilters();
        renderGrid();
        openModal(state.visible.indexOf(w), media);
      }
    };
  }

  /* ---------- 播放弹窗 ---------- */
  function embedUrl(url) {
    if (!url) return '';
    var bv = /bilibili\.com\/video\/(BV[0-9A-Za-z]+)/.exec(url);
    if (bv) return 'https://player.bilibili.com/player.html?bvid=' + bv[1] + '&autoplay=0&high_quality=1';
    var yt = /(?:youtube\.com\/watch\?v=|youtu\.be\/)([0-9A-Za-z_-]{6,})/.exec(url);
    if (yt) return 'https://www.youtube.com/embed/' + yt[1];
    return '';
  }

  function openModal(idx, trigger) {
    var w = state.visible[idx];
    if (!w) return;
    state.modalIdx = idx;
    state.modalTrigger = trigger || null;

    $('#modalTags').innerHTML =
      '<span class="tag ' + (isAI(w) ? 'tag--ai' : '') + '">' + esc(catText(w)) + '</span>' +
      (w.year ? '<span class="tag">' + esc(w.year) + '</span>' : '');
    $('#modalTitle').textContent = w.title || '';

    var stage = $('#modalStage');
    var emb = embedUrl(w.link);
    if (emb) {
      stage.innerHTML = '<iframe src="' + esc(emb) + '" allow="fullscreen; picture-in-picture" allowfullscreen></iframe>';
    } else if (w.file) {
      stage.innerHTML = '<video src="' + esc(w.file) + '" controls autoplay playsinline' + (w.poster ? ' poster="' + esc(w.poster) + '"' : '') + '></video>';
    } else {
      stage.innerHTML = '<p style="color:#74726c;padding:40px">该作品暂无可播放文件</p>';
    }

    var rows = [];
    if (w.year) rows.push(['年份', w.year]);
    if (w.role) rows.push(['角色', w.role]);
    if (w.client) rows.push(['客户', w.client]);
    if (fmtDur(w.duration)) rows.push(['时长', fmtDur(w.duration)]);
    $('#modalMeta').innerHTML = rows.map(function (r) {
      return '<dt>' + esc(r[0]) + '</dt><dd>' + esc(r[1]) + '</dd>';
    }).join('');
    $('#modalMeta').hidden = !rows.length;
    $('#modalDesc').textContent = w.desc || '';
    $('#modalDesc').hidden = !w.desc;
    $('#modalTools').innerHTML = (w.tools || []).map(function (t) { return '<span>' + esc(t) + '</span>'; }).join('');
    $('#modalTools').hidden = !(w.tools && w.tools.length);
    var link = $('#modalLink');
    link.hidden = !w.link;
    link.href = w.link || '#';

    var modal = $('#videoModal');
    modal.hidden = false;
    document.body.style.overflow = 'hidden';
    $('#modalClose').focus();
  }

  function closeModal() {
    var modal = $('#videoModal');
    if (modal.hidden) return;
    var v = $('video', $('#modalStage'));
    if (v) v.pause();
    $('#modalStage').innerHTML = '';
    modal.hidden = true;
    document.body.style.overflow = '';
    state.modalIdx = -1;
    if (state.modalTrigger) state.modalTrigger.focus();
  }

  function stepModal(delta) {
    if (state.modalIdx < 0) return;
    var n = state.visible.length;
    if (!n) return;
    openModal((state.modalIdx + delta + n) % n, state.modalTrigger);
  }

  /* ---------- 简历弹窗 ---------- */
  function openResume(trigger) {
    var r = state.profile.resume;
    if (!r) return;
    state.resumeTrigger = trigger || null;
    $('#resumeFrameBox').innerHTML = '<iframe src="' + esc(r) + '#toolbar=0&navpanes=0&view=FitH" title="简历"></iframe>';
    $('#resumeModal').hidden = false;
    document.body.style.overflow = 'hidden';
    $('#resumeModalClose').focus();
  }
  function closeResume() {
    var m = $('#resumeModal');
    if (m.hidden) return;
    $('#resumeFrameBox').innerHTML = '';
    m.hidden = true;
    document.body.style.overflow = '';
    if (state.resumeTrigger) state.resumeTrigger.focus();
  }

  /* ---------- 提示条 ---------- */
  var toastTimer = null;
  function toast(msg) {
    var t = $('#toast');
    t.textContent = msg;
    t.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('is-on'); }, 2600);
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast('已复制：' + text); }, fallback);
    } else fallback();
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); toast('已复制：' + text); } catch (e) { toast(text); }
      document.body.removeChild(ta);
    }
  }

  /* ---------- 入场动画 ---------- */
  var io = null;
  function observeReveal() {
    if (!('IntersectionObserver' in window)) {
      $$('.reveal').forEach(function (el) { el.classList.add('is-in'); });
      return;
    }
    if (!io) {
      io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (en.isIntersecting) {
            en.target.classList.add('is-in');
            io.unobserve(en.target);
          }
        });
      }, { threshold: 0.08, rootMargin: '0px 0px -40px 0px' });
    }
    $$('.reveal:not(.is-in)').forEach(function (el) { io.observe(el); });
  }

  /* ---------- 动效层 ---------- */

  /* 字符逐个升起：把文字拆成 <span class="char"><span class="char__in">字</span></span> */
  function splitText(el) {
    if (!el) return;
    var already = !!el.querySelector('.char');
    var text = already ? (el.dataset.text || '') : el.textContent;
    el.dataset.text = text;
    var tokens = text.match(/[\u4e00-\u9fa5]|[A-Za-z0-9&·.+-]+|\s+|./g) || [];
    var i = 0;
    el.innerHTML = tokens.map(function (tk) {
      if (/^\s+$/.test(tk)) return '<span class="char char--space"> </span>';
      return '<span class="char" style="--i:' + (i++) + '"><span class="char__in">' + esc(tk) + '</span></span>';
    }).join('');
    el.setAttribute('aria-label', text);
  }
  function splitAll() {
    $$('[data-split]').forEach(splitText);
  }

  /* 数字滚动 */
  function initCounters() {
    var els = $$('[data-count]');
    if (!els.length) return;
    function run(el) {
      var target = Number(el.dataset.count) || 0;
      if (!target) { el.textContent = '0'; return; }
      var dur = 1300;
      var t0 = performance.now();
      (function step(now) {
        var p = Math.min(1, (now - t0) / dur);
        var e = 1 - Math.pow(1 - p, 3);
        el.textContent = String(Math.round(target * e));
        if (p < 1) requestAnimationFrame(step);
      })(t0);
    }
    if (!('IntersectionObserver' in window)) { els.forEach(run); return; }
    var o = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { run(en.target); o.unobserve(en.target); }
      });
    }, { threshold: 0.3 });
    els.forEach(function (el) { o.observe(el); });
  }

  /* 跑马灯：内容重复两遍，配合 translateX(-50%) 无限循环 */
  function buildMarquee() {
    var items = state.categories.map(function (c) { return c.groupLabel + ' ' + c.label; });
    if (state.profile.name) items.push(state.profile.name);
    if (!items.length) return;
    var html = '';
    for (var k = 0; k < 2; k++) {
      items.forEach(function (t, i) {
        html += '<span class="marquee__item' + (i % 2 ? ' is-outline' : '') + '">' + esc(t) + '<i>✦</i></span>';
      });
    }
    var track = $('#marquee');
    if (track) track.innerHTML = html;
  }

  /* 文字乱码解码（导航悬停） */
  function initScramble() {
    var pool = '!<>-_\\/[]{}=+*^?#';
    $$('[data-scramble]').forEach(function (el) {
      var orig = el.textContent;
      var timer = null;
      el.addEventListener('mouseenter', function () {
        var frame = 0;
        var total = 9;
        clearInterval(timer);
        timer = setInterval(function () {
          frame++;
          var done = (frame / total) * orig.length;
          el.textContent = orig.split('').map(function (ch, i) {
            if (ch === ' ') return ' ';
            return i < done ? orig[i] : pool[Math.floor(Math.random() * pool.length)];
          }).join('');
          if (frame >= total) { clearInterval(timer); el.textContent = orig; }
        }, 34);
      });
    });
  }

  /* 自定义光标：细点 + 跟随圆环，悬停视频变成 PLAY 圆 */
  function initCursor() {
    var cur = $('#cursor');
    if (!cur) return;
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    document.documentElement.classList.add('has-cursor');
    var label = $('#cursorLabel');
    var mx = window.innerWidth / 2, my = window.innerHeight / 2, cx = mx, cy = my;
    window.addEventListener('mousemove', function (e) {
      mx = e.clientX; my = e.clientY;
      cur.classList.add('is-on');
    }, { passive: true });
    document.addEventListener('mouseleave', function () { cur.classList.remove('is-on'); });
    document.addEventListener('mousedown', function () { cur.classList.add('is-down'); });
    document.addEventListener('mouseup', function () { cur.classList.remove('is-down'); });
    document.addEventListener('mouseover', function (e) {
      var play = e.target.closest('[data-cursor]');
      var link = e.target.closest('a, button, .chip, .tab, label, input, textarea, select');
      cur.classList.toggle('is-play', !!play);
      cur.classList.toggle('is-link', !!link && !play);
      label.textContent = play ? play.getAttribute('data-cursor') : '';
    });
    (function loop() {
      cx += (mx - cx) * 0.22;
      cy += (my - cy) * 0.22;
      cur.style.transform = 'translate3d(' + cx.toFixed(2) + 'px,' + cy.toFixed(2) + 'px,0)';
      requestAnimationFrame(loop);
    })();
  }

  /* 滚动进度条 + 视差 */
  function initScrollFx() {
    var bar = $('#progress');
    var items = $$('[data-parallax]');
    var ticking = false;
    function update() {
      ticking = false;
      var y = window.scrollY;
      var h = document.documentElement.scrollHeight - window.innerHeight;
      if (bar) bar.style.transform = 'scaleX(' + (h > 0 ? Math.min(1, y / h) : 0).toFixed(4) + ')';
      items.forEach(function (el) {
        var sp = parseFloat(el.dataset.parallax) || 0.15;
        var r = el.getBoundingClientRect();
        var off = (r.top + r.height / 2 - window.innerHeight / 2) * -sp;
        el.style.transform = 'translate3d(0,' + off.toFixed(1) + 'px,0)';
      });
    }
    window.addEventListener('scroll', function () {
      if (!ticking) { ticking = true; requestAnimationFrame(update); }
    }, { passive: true });
    update();
  }

  /* 磁吸按钮 */
  function initMagnetic() {
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    $$('.btn, .icon-btn, .brand').forEach(function (el) {
      el.addEventListener('mousemove', function (e) {
        var r = el.getBoundingClientRect();
        var x = (e.clientX - r.left - r.width / 2) * 0.28;
        var y = (e.clientY - r.top - r.height / 2) * 0.38;
        el.style.transform = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0)';
      });
      el.addEventListener('mouseleave', function () { el.style.transform = ''; });
    });
  }

  /* 开场幕布 */
  function playIntro() {
    var el = $('#intro');
    if (!el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { el.remove(); return; }
    setTimeout(function () { el.classList.add('is-out'); }, 900);
    setTimeout(function () { el.remove(); }, 2400);
  }

  /* ---------- 本地管理 ---------- */
  function api(path, opts) {
    return fetch(path, opts || {}).then(function (r) { return r.json(); });
  }

  function refreshFromServer() {
    return api('/api/scan').then(function (r) {
      if (r && r.ok) {
        state.works = r.works;
        renderAll();
      }
    }).catch(function () {});
  }

  function renderAll() {
    renderProfile();
    renderFilters();
    renderGrid();
    renderShowreel();
    if (state.admin) renderWorksList();
  }

  function openDrawer() {
    $('#drawer').hidden = false;
    document.body.style.overflow = 'hidden';
    fillProfileForm();
    renderWorksList();
    renderUploadCats();
  }
  function closeDrawer() {
    $('#drawer').hidden = true;
    document.body.style.overflow = '';
  }

  function renderUploadCats() {
    if (!state.uploadCat) state.uploadCat = state.categories[0];
    $('#uploadCat').innerHTML = state.categories.map(function (c) {
      var on = state.uploadCat && state.uploadCat.group === c.group && state.uploadCat.cat === c.cat;
      return '<button class="chip' + (on ? ' is-active' : '') + '" type="button" data-group="' + c.group + '" data-cat="' + c.cat + '">' + esc(c.groupLabel + ' · ' + c.label) + '</button>';
    }).join('');
  }

  function renderWorksList() {
    var box = $('#wlist');
    if (!state.works.length) {
      box.innerHTML = '<li class="hint">还没有作品，先去「上传」页拖几个视频进来。</li>';
      return;
    }
    box.innerHTML = state.works.map(function (w, i) {
      return '<li><button type="button" data-file="' + esc(w.file) + '">' +
        '<span class="w-thumb">' + (w.poster ? '<img src="' + esc(w.poster) + '" alt="" loading="lazy" />' : '') + '</span>' +
        '<span><span class="w-title">' + esc(w.title || '未命名') + '</span><br/><span class="w-sub">' + esc(catText(w)) + (w.year ? ' · ' + esc(w.year) : '') + '</span></span>' +
        (w.missing ? '<span class="w-flag">文件缺失</span>' : '<span class="mono">编辑</span>') +
        '</button></li>';
    }).join('');
  }

  function fillEditor(w) {
    state.editing = w;
    $('#editor').hidden = false;
    $('#editorFile').textContent = w.file;
    $('#fTitle').value = w.title || '';
    $('#fYear').value = w.year || '';
    $('#fRole').value = w.role || '';
    $('#fClient').value = w.client || '';
    $('#fTools').value = (w.tools || []).join(', ');
    $('#fDesc').value = w.desc || '';
    $('#fOrder').value = w.order != null ? w.order : 999;
    $('#fLink').value = w.link || '';
    $('#fFeatured').checked = !!w.featured;
    var sel = $('#fCat');
    sel.innerHTML = state.categories.map(function (c) {
      return '<option value="' + c.group + '/' + c.cat + '">' + esc(c.groupLabel + ' · ' + c.label) + '</option>';
    }).join('');
    sel.value = w.group + '/' + w.cat;
    $('#editor').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  function saveEditor() {
    var w = state.editing;
    if (!w) return;
    var parts = $('#fCat').value.split('/');
    var payload = {
      file: w.file,
      title: $('#fTitle').value.trim() || w.title,
      year: $('#fYear').value.trim(),
      role: $('#fRole').value.trim(),
      client: $('#fClient').value.trim(),
      tools: $('#fTools').value.split(/[,，]/).map(function (t) { return t.trim(); }).filter(Boolean),
      desc: $('#fDesc').value.trim(),
      order: Number($('#fOrder').value) || 999,
      link: $('#fLink').value.trim(),
      featured: $('#fFeatured').checked,
      group: parts[0],
      cat: parts[1],
    };
    api('/api/work', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }).then(function (r) {
      if (r && r.ok) {
        toast('已保存');
        $('#editor').hidden = true;
        state.editing = null;
        return refreshFromServer();
      }
      toast('保存失败：' + ((r && r.error) || '未知错误'));
    }).catch(function () { toast('保存失败，请确认本地服务在运行'); });
  }

  function deleteWork() {
    var w = state.editing;
    if (!w) return;
    if (!window.confirm('确定删除「' + (w.title || w.file) + '」？视频文件和封面会一起删除，不可恢复。')) return;
    api('/api/work?file=' + encodeURIComponent(w.file), { method: 'DELETE' }).then(function (r) {
      if (r && r.ok) {
        toast('已删除');
        $('#editor').hidden = true;
        state.editing = null;
        return refreshFromServer();
      }
      toast('删除失败：' + ((r && r.error) || '未知错误'));
    }).catch(function () { toast('删除失败'); });
  }

  /* ---------- 上传 ---------- */
  function enqueue(files) {
    var list = Array.prototype.slice.call(files).filter(function (f) {
      return /\.(mp4|mov|webm|m4v|mkv|avi)$/i.test(f.name);
    });
    if (!list.length) { toast('请选择视频文件（MP4 / MOV / WebM 等）'); return; }
    if (!state.uploadCat) state.uploadCat = state.categories[0];
    $('#queueHint').hidden = true;
    var queue = $('#queue');

    list.forEach(function (file) {
      var li = document.createElement('li');
      li.innerHTML = '<span class="q-name"></span><span class="q-state">等待中</span><span class="q-bar"><i></i></span>';
      $('.q-name', li).textContent = file.name;
      queue.appendChild(li);
      var bar = $('.q-bar i', li);
      var st = $('.q-state', li);
      var cat = state.uploadCat;

      var xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/upload?group=' + encodeURIComponent(cat.group) + '&cat=' + encodeURIComponent(cat.cat) + '&name=' + encodeURIComponent(file.name));
      xhr.upload.onprogress = function (e) {
        if (!e.lengthComputable) return;
        var pct = Math.round((e.loaded / e.total) * 100);
        bar.style.width = pct + '%';
        st.textContent = pct + '%';
      };
      xhr.onload = function () {
        var ok = xhr.status === 200;
        li.classList.add(ok ? 'is-done' : 'is-error');
        st.textContent = ok ? '完成' : '失败';
        if (ok) {
          state.pendingUploads = (state.pendingUploads || 0) + 1;
          if (state.pendingUploads >= list.length) {
            state.pendingUploads = 0;
            refreshFromServer().then(function () { toast('上传完成，可在「作品」页补全说明'); });
          }
        }
      };
      xhr.onerror = function () { li.classList.add('is-error'); st.textContent = '网络错误'; };
      xhr.send(file);
    });
  }

  /* ---------- 资料表单 ---------- */
  var P_FIELDS = ['Name', 'EnName', 'Title', 'Tagline', 'Status', 'School', 'Major', 'Degree', 'GradYear', 'City', 'Phone', 'Email', 'Wechat'];

  function fillProfileForm() {
    var p = state.profile || {};
    P_FIELDS.forEach(function (k) {
      var el = $('#p' + k);
      if (el) el.value = p[k.charAt(0).toLowerCase() + k.slice(1)] || '';
    });
    $('#pAbout').value = (p.about || []).join('\n');
    $('#pSkills').value = (p.skills || []).join(', ');
    $('#pTools').value = (p.tools || []).join(', ');
    $('#pLinks').value = (p.links || []).map(function (l) { return (l.label || '') + '|' + (l.url || ''); }).join('\n');
    $('#resumeCur').textContent = '当前：' + (p.resume || '未上传');
    $('#avatarCur').textContent = '当前：' + (p.avatar || '未上传');
  }

  function saveProfile() {
    var p = JSON.parse(JSON.stringify(state.profile || {}));
    P_FIELDS.forEach(function (k) {
      var el = $('#p' + k);
      if (el) p[k.charAt(0).toLowerCase() + k.slice(1)] = el.value.trim();
    });
    p.about = $('#pAbout').value.split('\n').map(function (t) { return t.trim(); }).filter(Boolean);
    p.skills = $('#pSkills').value.split(/[,，]/).map(function (t) { return t.trim(); }).filter(Boolean);
    p.tools = $('#pTools').value.split(/[,，]/).map(function (t) { return t.trim(); }).filter(Boolean);
    p.links = $('#pLinks').value.split('\n').map(function (line) {
      var i = line.indexOf('|');
      if (i < 0) return null;
      return { label: line.slice(0, i).trim(), url: line.slice(i + 1).trim() };
    }).filter(function (l) { return l && l.url; });

    api('/api/profile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(p),
    }).then(function (r) {
      if (r && r.ok) {
        state.profile = p;
        renderAll();
        toast('资料已保存');
      } else toast('保存失败');
    }).catch(function () { toast('保存失败，请确认本地服务在运行'); });
  }

  function uploadSimple(input, url, okMsg) {
    var f = input.files && input.files[0];
    if (!f) return;
    fetch(url + '?name=' + encodeURIComponent(f.name), { method: 'POST', body: f })
      .then(function (r) { return r.json(); })
      .then(function (r) {
        if (!r.ok) { toast('上传失败：' + (r.error || '未知错误')); return; }
        return reloadBundle().then(function () {
          fillProfileForm();
          renderAll();
          toast(okMsg);
        });
      })
      .catch(function () { toast('上传失败，请确认本地服务在运行'); })
      .then(function () { input.value = ''; });
  }

  /* 重新拉取 bundle.js（用于简历/头像上传后拿到最新 profile） */
  function reloadBundle() {
    return new Promise(function (resolve) {
      var s = document.createElement('script');
      s.src = 'data/bundle.js?t=' + Date.now();
      s.onload = function () {
        var d = window.__PORTFOLIO__ || {};
        state.profile = d.profile || state.profile || {};
        state.works = d.works || state.works;
        state.categories = d.categories || state.categories;
        s.remove();
        resolve();
      };
      s.onerror = function () { s.remove(); resolve(); };
      document.head.appendChild(s);
    });
  }

  /* ---------- 事件绑定 ---------- */
  function bind() {
    // 导航
    var nav = $('#nav');
    var onScroll = function () { nav.classList.toggle('is-scrolled', window.scrollY > 8); };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    $('#burger').addEventListener('click', function () {
      var open = nav.classList.toggle('is-open');
      this.setAttribute('aria-expanded', String(open));
    });
    $$('.nav__links a').forEach(function (a) {
      a.addEventListener('click', function () { nav.classList.remove('is-open'); });
    });

    // 筛选（带切换动画）
    $('#filters').addEventListener('click', function (e) {
      var btn = e.target.closest('.chip');
      if (!btn) return;
      state.filter = { group: btn.dataset.group, cat: btn.dataset.cat };
      renderFilters();
      var grid = $('#grid');
      grid.classList.add('is-swapping');
      setTimeout(function () {
        renderGrid();
        grid.classList.remove('is-swapping');
      }, 210);
    });

    // 弹窗
    $$('[data-close]').forEach(function (el) {
      el.addEventListener('click', function () {
        if (el.closest('#videoModal')) closeModal();
        else if (el.closest('#resumeModal')) closeResume();
        else if (el.closest('#drawer')) closeDrawer();
      });
    });
    $('#modalPrev').addEventListener('click', function () { stepModal(-1); });
    $('#modalNext').addEventListener('click', function () { stepModal(1); });
    $('#resumeView').addEventListener('click', function () { openResume(this); });
    $('#heroResumeBtn').addEventListener('click', function () { openResume(this); });
    $('#resumePreviewBtn').addEventListener('click', function () { openResume(this); });

    document.addEventListener('keydown', function (e) {
      if (!$('#videoModal').hidden) {
        if (e.key === 'Escape') closeModal();
        else if (e.key === 'ArrowLeft') stepModal(-1);
        else if (e.key === 'ArrowRight') stepModal(1);
      } else if (!$('#resumeModal').hidden) {
        if (e.key === 'Escape') closeResume();
      } else if (!$('#drawer').hidden) {
        if (e.key === 'Escape') closeDrawer();
      }
    });

    // 复制
    $('#mailBtn').addEventListener('click', function () {
      if (state.profile.email) copyText(state.profile.email);
    });
    $('#contactList').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-copy]');
      if (btn) copyText(btn.dataset.copy);
    });

    // 管理抽屉
    $('#adminOpen').addEventListener('click', openDrawer);
    $$('.tab').forEach(function (tab) {
      tab.addEventListener('click', function () {
        $$('.tab').forEach(function (t) { t.classList.toggle('is-active', t === tab); });
        $$('.pane').forEach(function (p) { p.classList.toggle('is-active', p.dataset.pane === tab.dataset.tab); });
      });
    });

    var drop = $('#drop');
    var fileInput = $('#fileInput');
    drop.addEventListener('click', function () { fileInput.click(); });
    fileInput.addEventListener('change', function () { enqueue(fileInput.files); fileInput.value = ''; });
    ['dragenter', 'dragover'].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('is-over'); });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('is-over'); });
    });
    drop.addEventListener('drop', function (e) { enqueue(e.dataTransfer.files); });

    $('#uploadCat').addEventListener('click', function (e) {
      var btn = e.target.closest('.chip');
      if (!btn) return;
      state.uploadCat = state.categories.find(function (c) {
        return c.group === btn.dataset.group && c.cat === btn.dataset.cat;
      });
      renderUploadCats();
    });

    $('#wlist').addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-file]');
      if (!btn) return;
      var w = state.works.find(function (x) { return x.file === btn.dataset.file; });
      if (w) fillEditor(w);
    });
    $('#editorClose').addEventListener('click', function () { $('#editor').hidden = true; state.editing = null; });
    $('#editorSave').addEventListener('click', saveEditor);
    $('#editorDelete').addEventListener('click', deleteWork);
    $('#profileSave').addEventListener('click', saveProfile);

    $('#resumeInput').addEventListener('change', function () {
      uploadSimple(this, '/api/resume', '简历已上传');
    });
    $('#avatarInput').addEventListener('change', function () {
      uploadSimple(this, '/api/avatar', '头像已上传');
    });
  }

  /* ---------- 启动 ---------- */
  function init() {
    initTheme();
    bind();
    renderAll();
    observeReveal();
    initCursor();
    initScrollFx();
    initMagnetic();
    initScramble();
    playIntro();

    // 探测本地服务：有则开启上传/管理能力
    api('/api/ping').then(function (r) {
      if (r && r.ok) {
        state.admin = true;
        $('#adminOpen').hidden = false;
        renderGrid();
        return refreshFromServer();
      }
    }).catch(function () { /* 纯静态模式：只读展示 */ });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
