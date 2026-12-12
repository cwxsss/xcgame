# 桌游应用目录

- `games/<游戏名>/`：该游戏的规则、界面、机器人、样式和 `assets/` 资源。
- `shared/`：跨游戏复用的大厅、计时、回合提醒、扑克音效及公共样式。
- 目录根部：应用入口、大厅、语音和后台管理等应用级功能。

`tabletop.css` 和 `mini-games.css` 按原有覆盖顺序引入公共及各游戏样式；调整样式文件时请保持导入顺序。大厅封面直接引用对应游戏的资源。

执行 `pnpm --dir examples/react-web run tabletop:build` 构建桌游应用。此命令禁用 Parcel 缓存，避免增量构建复用旧的 HTML，导致新增的图片模块无法解析。构建脚本会把动态选择的音频和图片复制到发布目录，保留 `/audio/` 和 `/images/` 的原有访问路径。其他静态资源由 Parcel 根据引用打包。

构建后可从仓库根目录运行 `pnpm run test:tabletop:rooms`，在本地临时服务上检查各游戏房间及动态资源。该检查需要可用的 Playwright 和 Chromium；也可通过 `PLAYWRIGHT_MODULE_DIR` 指定已有的 Playwright 安装目录。

新增游戏时，将专属文件放在 `games/<游戏名>/` 下，并在 `TabletopApp.jsx` 和 `examples/react-web/tabletop-server.js` 注册；只有实际跨游戏复用的内容才放入 `shared/`。
