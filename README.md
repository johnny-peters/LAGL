# LAGL · Live A Good Life

面向普通人的静态生活最佳实践站点。页面默认秒速加载同源 `content/`，并在后台静默校验 GitHub 仓库 [vaekeen/LAGL](https://github.com/vaekeen/LAGL) 的 `main` 分支（`raw.githubusercontent.com/vaekeen/LAGL/main/content/...`）；同源缺失时自动直接从 GitHub Raw 拉取。

## 本地预览

直接双击 `index.html`（`file://` 协议）会被浏览器的跨域安全策略拦截，请使用静态服务器预览：

```powershell
cd E:\projcs\LAGL
python -m http.server 4173
```

随后在浏览器打开 `http://127.0.0.1:4173`。

## 推送到 GitHub 后生效

仓库配置位于 `js/config.js`（默认指向 `vaekeen/LAGL` 的 `main` 分支）。将本项目推送到 `main` 分支后，页面就会自动从 `https://raw.githubusercontent.com/vaekeen/LAGL/main/content/...` 拉取最新 Markdown 内容，顶栏状态徽章会显示「内容源：GitHub Raw」。

```powershell
git init -b main
git remote add origin https://github.com/vaekeen/LAGL.git
git add .
git commit -m "init LAGL static site"
git push -u origin main
```

## 目录说明

- `index.html`：今日生活面板、四组十二模块导航、正文阅读区与健康档案抽屉
- `css/app.css`：浅色阅读排版与移动端响应式样式
- `js/config.js`：GitHub 仓库与路径配置
- `js/content.js`：内容索引、Markdown 拉取（远端优先 + 本地回退）、frontmatter 解析与安全渲染
- `js/profile.js`：本机体检档案（`localStorage` 键 `lagl.profile`）、食谱忌口与过敏原过滤、可解释步数计算
- `js/today.js`：今日条稳定抽取、模块切换与页面交互
- `vendor/`：`marked` 与 `DOMPurify` 的本地副本
- `content/manifest.json` 与 `content/<module>/*.md`：四组十二模块正文及 30 份一日食谱（覆盖粤式、川湘、江浙、北方、西北、日韩、东南亚、西式轻食、素食、快手等风味）

## 免责声明

本站内容为一般性生活参考，不能代替医生的诊断和治疗；体检异常以医嘱为准。所有体检异常项与过敏原设置仅保存在当前浏览器本地，不上传任何服务器。
