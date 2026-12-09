# 陈锋 · 视频创作者 / AIGC 视觉 —— 个人作品集

静态作品集站点，可直接托管在 GitHub Pages。

## 目录结构

| 路径 | 内容 |
|---|---|
| `index.html` | 页面骨架 |
| `css/style.css` | 样式（含动效与移动端适配） |
| `js/app.js` | 渲染与交互（播放器、筛选、灯箱） |
| `js/motion.js` | 动效层（滚动进度、视差、入场、磁吸按钮） |
| `js/db.js` | 发布版数据层占位，不使用浏览器本地数据库 |
| `data/seed.js` | **唯一内容源**：个人资料、作品清单、简历 |
| `assets/posters/` | 作品封面（w01–w12.jpg） |
| `assets/videos/` | 作品视频（w01–w12.mp4） |
| `assets/img/` | 头像 |

## 改内容

只改 `data/seed.js`：

- `profile`：姓名、简介、技能、联系方式
- `videos`：每支作品的标题、分类、说明、工具、时长、封面与视频路径
- `resume`：有简历 PDF 时填 `url`，没有就留空（页面会自动隐藏简历板块）

作品顺序由 `pinned`（置顶优先）和 `order`（大的在前）决定。

## 视频规格

H.264 的 mp4，单文件不超过 100MB（建议 80MB 内）。换视频时文件名保持 `w01.mp4` 这种格式，或改 `data/seed.js` 里对应的 `url`。

## 本地预览

双击 `index.html` 即可；或者：

```
node serve.js
```

然后打开 http://localhost:8080 。

## 部署

仓库推送到 GitHub 后，在 Settings → Pages 里把 Source 选成 `main` 分支的根目录，站点会发布到
`https://<用户名>.github.io/<仓库名>/`。
