# 宝石商人皮肤

`index.js` 注册两套牌桌皮肤。

- **古典写实**（`original`，默认）的 90 张资源牌共用 25 幅重绘场景。
  一级使用 `assets/card-art/l1/` 中的五幅矿场图。二级的运输与工坊、三级的城市与商铺
  分别位于 `l2/` 和 `l3/`，每种折扣色各有两幅画。由 `cardSceneKey` 按原牌编号
  区分同色场景，`-alt` 表示第二幅。宝石、分数和费用由牌桌根据卡牌数据绘制。
  10 张贵族牌各自使用 `assets/card-art/nobles/` 中的完整重绘牌面，
  分数和接待条件已画入图中。`20010` 对应 `noble-7`，要求黑、红、白加成各 3。
- **萌兽绘本**（`classic`）的资源牌沿用动物插画。等级牌使用
  `assets/storybook/animal-tiers.webp`，从左到右依次为一级白兔、二级雄鹿、三级白虎。
  `assets/storybook/animal-nobles.webp` 的十个头像按 `NOBLES` 的顺序排成两行，每行五个。
  接待动画、玩家头像旁的徽章和详情页沿用同一贵族的头像。

古典写实的等级牌位于 `assets/card-backs/redraw/`，手机牌堆使用
`assets/card-backs/mobile/` 图集的第二行。萌兽绘本的手机牌堆按余量绘制纸张厚度。
购买、预留和翻牌动画复用牌桌的牌面和单张等级牌。

两套皮肤的宝石银行和个人筹码共用 `assets/tokens/` 下的六张 PNG。蓝宝石和牌面角标
都顺时针旋转 15°。筹码飞行动画沿用相同的彩色数字样式。

浏览器按皮肤 ID 保存选择。修改显示名称不会影响已有选择或对局数据。

`layout.css` 负责电脑和手机的共同布局适配；新增皮肤时保留同样的
`cardImage`、`nobleImage` 接口，并为该皮肤提供对应的样式和素材。

## 萌兽绘本的资源牌

`assets/storybook/resource-animals.webp` 是 4 × 4 图集。按行从左到右，
依次放置一级的五种动物、二级的五种动物、雄鹿、三级的五种动物。
同一等级内按 `COLORS` 的顺序匹配折扣色。二级 3 分牌统一使用雄鹿。

| 等级         | 白   | 蓝   | 绿   | 红   | 黑   |
| ------------ | ---- | ---- | ---- | ---- | ---- |
| 一级         | 白兔 | 翠鸟 | 陆龟 | 松鼠 | 刺猬 |
| 二级 1～2 分 | 雪鸮 | 水獭 | 大象 | 赤狐 | 乌鸦 |
| 三级         | 白虎 | 虎鲸 | 金雕 | 雄狮 | 黑豹 |

## 同一局牌的显示效果

| 古典写实 · 手机                                | 萌兽绘本 · 手机                               |
| ---------------------------------------------- | --------------------------------------------- |
| ![古典写实手机牌桌](previews/original-390.png) | ![萌兽绘本手机牌桌](previews/classic-390.png) |

![萌兽绘本桌面牌桌](previews/classic-1920.png)

## 本地验证

先在仓库根目录按照项目说明构建引擎和桌游应用。安装了 Playwright 与 Chromium 后，
可以用下面的 PowerShell 命令检查两套皮肤。使用外部安装时，将
`PLAYWRIGHT_MODULE_DIR` 指向 Playwright 模块目录，
`PLAYWRIGHT_EXECUTABLE_PATH` 指向 Chromium 可执行文件。

```powershell
pnpm exec node scripts/test-splendor-original-art.cjs
$env:TABLETOP_TEST_DIST = (Resolve-Path 'examples/react-web/dist/tabletop').Path
foreach ($count in 2, 3, 4) {
  $env:SPLENDOR_TEST_PLAYERS = "$count"
  pnpm run test:tabletop:splendor:skins
  if ($LASTEXITCODE) { throw "$count 人房间测试失败" }
}
```

浏览器检查会启动临时本地服务。双人局检查盲抽、预留、购买与补牌动画。
四人局检查连续的对手操作、牌堆耗尽、贵族接待以及减少动态效果设置。
