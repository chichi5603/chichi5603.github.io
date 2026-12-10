/* =========================================================
 * motion.js —— 动效层
 * 滚动进度条 / 视差 / 遮罩入场 / 磁吸按钮 / 光标环 / 导航高亮
 * ========================================================= */
(function () {
  'use strict';

  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var finePointer = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  var Motion = {};

  /* ---------- 入场/出场：可重触发，方向感知 ---------- */
  var io = null;
  Motion.observe = function () {
    var els = Array.prototype.slice.call(document.querySelectorAll('.reveal:not(.is-in), .mask:not(.is-in), .section-head:not(.is-in)'));
    if (!els.length) return;
    if (!('IntersectionObserver' in window) || reduced) {
      els.forEach(function (el) { el.classList.add('is-in'); });
      return;
    }
    if (!io) {
      io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          var el = en.target;
          if (en.isIntersecting) {
            el.classList.add('is-in');
            el.classList.remove('is-up');
          } else {
            // 出场：从上方离开向上收起，从下方离开向下落回
            el.classList.toggle('is-up', en.boundingClientRect.top < 0);
            el.classList.remove('is-in');
          }
        });
      }, { threshold: 0.1, rootMargin: '0px 0px -40px 0px' });
    }

    els.forEach(function (el, i) {
      if (el.classList.contains('mask') && !el.querySelector('.mask-inner')) {
        el.innerHTML = '<span class="mask-inner">' + el.innerHTML + '</span>';
      }
      if (el.classList.contains('reveal') && !el.dataset.delaySet) {
        el.style.transitionDelay = Math.min(i % 4, 3) * 70 + 'ms';
        el.dataset.delaySet = '1';
      }
      io.observe(el);
    });
  };

  /* ---------- 滚动进度条 + 视差 ---------- */
  function initScroll() {
    var bar = document.getElementById('scrollProgress');
    var items = Array.prototype.slice.call(document.querySelectorAll('[data-parallax]'));
    var ticking = false;

    function update() {
      var y = window.scrollY || document.documentElement.scrollTop;
      var max = document.documentElement.scrollHeight - window.innerHeight;
      if (bar) bar.style.transform = 'scaleX(' + (max > 0 ? Math.min(y / max, 1) : 0) + ')';

      var cue = document.getElementById('scrollCue');
      if (cue) cue.style.opacity = Math.max(0, 1 - y / 260).toFixed(2);

      // 首屏内容随滚动淡出下沉，回滚时恢复
      var heroInner = document.querySelector('.hero-inner');
      if (heroInner && !reduced) {
        var p = Math.min(y / (window.innerHeight * 0.65), 1);
        heroInner.style.opacity = (1 - p).toFixed(2);
        heroInner.style.transform = 'translate3d(0,' + (y * 0.16).toFixed(1) + 'px,0)';
      }

      if (!reduced && y < window.innerHeight * 1.4) {
        items.forEach(function (el) {
          var speed = parseFloat(el.getAttribute('data-parallax')) || 0;
          el.style.transform = 'translate3d(0,' + (y * speed).toFixed(1) + 'px,0)';
        });
      }
      ticking = false;
    }

    window.addEventListener('scroll', function () {
      if (!ticking) { ticking = true; requestAnimationFrame(update); }
    }, { passive: true });
    update();
  }

  /* ---------- 自定义光标：隐藏系统鼠标，用光环 + 中心点代替 ---------- */
  function initCursor() {
    if (!finePointer || reduced) return;
    var ring = document.getElementById('cursor');
    var dot = document.getElementById('cursorDot');
    if (!ring || !dot) return;

    // 只有 JS 正常运行时才隐藏系统鼠标，避免脚本异常时页面无法操作
    document.documentElement.classList.add('has-custom-cursor');

    var tx = 0, ty = 0, cx = 0, cy = 0, raf = null, on = false;

    function kick() { if (!raf) raf = requestAnimationFrame(loop); }

    function loop() {
      cx += (tx - cx) * 0.2;
      cy += (ty - cy) * 0.2;
      var scale = ring.classList.contains('is-down') ? 0.7 : ring.classList.contains('is-play') ? 1 : (ring.classList.contains('is-hover') ? 1.65 : 1);
      ring.style.transform = 'translate3d(' + cx.toFixed(1) + 'px,' + cy.toFixed(1) + 'px,0) scale(' + scale + ')';
      raf = (Math.abs(tx - cx) > 0.1 || Math.abs(ty - cy) > 0.1) ? requestAnimationFrame(loop) : null;
    }

    function show(v) {
      on = v;
      ring.classList.toggle('is-on', v);
      dot.classList.toggle('is-on', v);
    }

    window.addEventListener('mousemove', function (e) {
      tx = e.clientX; ty = e.clientY;
      dot.style.transform = 'translate3d(' + tx + 'px,' + ty + 'px,0)';
      if (!on) show(true);
      kick();
    }, { passive: true });

    var HOVER_SEL = 'a, button, .card, .resume-card, .dropzone, .filter, input, textarea, select, [role="button"]';
    document.addEventListener('mouseover', function (e) {
      if (e.target.closest('.card-media')) {
        ring.classList.add('is-play');
        ring.classList.remove('is-hover');
        dot.classList.add('is-hide');
        kick();
        return;
      }
      if (e.target.closest(HOVER_SEL)) { ring.classList.add('is-hover'); kick(); }
    });
    document.addEventListener('mouseout', function (e) {
      if (e.target.closest('.card-media') && !(e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest('.card-media'))) {
        ring.classList.remove('is-play');
        dot.classList.remove('is-hide');
        kick();
      }
      if (e.target.closest(HOVER_SEL)) { ring.classList.remove('is-hover'); kick(); }
    });
    document.addEventListener('mousedown', function () { ring.classList.add('is-down'); kick(); });
    document.addEventListener('mouseup', function () { ring.classList.remove('is-down'); kick(); });
    document.documentElement.addEventListener('mouseleave', function () { show(false); });
    window.addEventListener('blur', function () { show(false); });
  }

  /* ---------- 磁吸按钮 ---------- */
  function initMagnetic() {
    if (!finePointer || reduced) return;
    document.addEventListener('mousemove', function (e) {
      var btn = e.target.closest('.magnetic');
      if (!btn) return;
      var r = btn.getBoundingClientRect();
      var dx = (e.clientX - (r.left + r.width / 2)) * 0.22;
      var dy = (e.clientY - (r.top + r.height / 2)) * 0.32;
      btn.style.transform = 'translate3d(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px,0)';
    });
    document.addEventListener('mouseout', function (e) {
      var btn = e.target.closest('.magnetic');
      if (btn) btn.style.transform = '';
    });
  }

  /* ---------- 首屏：跟随鼠标的柔光 ---------- */
  function initHeroSpot() {
    if (reduced) return;
    var hero = document.getElementById('hero');
    if (!hero) return;
    hero.addEventListener('mousemove', function (e) {
      var r = hero.getBoundingClientRect();
      hero.style.setProperty('--mx', ((e.clientX - r.left) / r.width * 100).toFixed(2) + '%');
      hero.style.setProperty('--my', ((e.clientY - r.top) / r.height * 100).toFixed(2) + '%');
      hero.classList.add('is-hover');
    }, { passive: true });
    hero.addEventListener('mouseleave', function () { hero.classList.remove('is-hover'); });
  }

  /* ---------- 导航当前区块高亮 ---------- */
  function initNav() {
    var links = Array.prototype.slice.call(document.querySelectorAll('#navLinks a'));
    if (!links.length || !('IntersectionObserver' in window)) return;
    var map = {};
    links.forEach(function (a) { map[a.getAttribute('href').slice(1)] = a; });

    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) {
          links.forEach(function (a) { a.classList.remove('is-current'); });
          var link = map[en.target.id];
          if (link) link.classList.add('is-current');
        }
      });
    }, { rootMargin: '-45% 0px -50% 0px' });

    Object.keys(map).forEach(function (id) {
      var sec = document.getElementById(id);
      if (sec) io.observe(sec);
    });
  }

  Motion.init = function () {
    initScroll();
    initCursor();
    initMagnetic();
    initHeroSpot();
    initNav();
    Motion.observe();
  };

  window.Motion = Motion;
})();
