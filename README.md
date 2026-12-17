# 国外说唱歌手分级榜单（10 档 · 154 位歌手）

纯前端说唱歌手 Tier List 分级榜单网页，适配手机与桌面浏览器，无需后端、数据库或 API Key。

## 功能特点
- **10 档分级**：`goat`、`amazing`、`great`、`good`、`decent`、`mid`、`not good`、`fucking ass`、`haven't listened to enough/don't know`、`why did they even put you on this list`。
- **154 位国外说唱歌手**：全部预置 Wikimedia Commons / 维基百科词条本人照片，本地化存储，秒加载无跨域空白卡。
- **移动端触摸拖拽**：基于 SortableJS，支持手机端与桌面端在 10 档与待排区自由拖拽排序。
- **搜索添加歌手**：支持在线搜索添加名单外歌手（优先维基百科 REST API 本人照片，查不到自动用 iTunes Search API 专辑封面兜底）。
- **高清 PNG 导出**：基于 html2canvas，一键导出 ≥ 1080px 宽的完整分级表图片，无空白卡、不含界面按钮。
- **本地自动保存**：排位结果实时写入 `localStorage`，刷新不丢失；提供带二次确认的「清空重排」。

## 本地运行
直接双击 `启动服务.bat`，或在项目根目录运行：

```bash
python -m http.server 8090 --bind 0.0.0.0
```

浏览器打开 `http://localhost:8090` 即可使用（也可直接部署到 GitHub Pages / Netlify / Cloudflare Pages）。
