/* =========================================================
 * db.js —— 发布版数据层
 * 内容全部来自 data/seed.js，不使用浏览器本地数据库，
 * 因此页面上的任何改动都不会影响访客看到的内容。
 * ========================================================= */
(function (global) {
  'use strict';
  global.DB = {
    get: function () { return Promise.resolve(null); },
    getAll: function () { return Promise.resolve([]); },
    put: function () { return Promise.resolve(); },
    delete: function () { return Promise.resolve(); },
    clear: function () { return Promise.resolve(); }
  };
})(window);
