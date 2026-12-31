# numfeel demo 落地页承接改造 — 第 1 步审计 + 3 个高流量样板报告

- 日期：2026-12-31
- 范围：`demo-mock-merge` / `numfeel-site`，基线 HEAD `3c11b7f`，实际 demo 数 **245**（工单正文的 251 为旧口径）。
- 本轮只完成巡检补充要求的第 5 条：**模板审计 + 3 个高流量样板 + 桌面 / 390px 截图 + 本地提交**。
- 实现提交：`9b19b4c`（本报告另行提交；未 push、未部署；其余 242 个 demo 未改动）。
- 状态：**待主管确认方向后再批量铺开**，本轮未批量改页。

---

## 1. 现状审计（改造前）

### 1.1 有没有“共用模板”？

没有一套统一 HTML 模板可以改一处覆盖 245 页。实际结构：

| 项目 | 数量 / 情况 |
| --- | --- |
| demo 总数（`data/demos.json`） | **245**（8 个分类：概率 44 / 赌博 14 / 理财 19 / 博弈 12 / 数学 16 / 心理 25 / 趣味 11 / 技术 104） |
| 页面形态 | **157** 个独立目录页（`pages/<slug>/index.html`）+ **88** 个单文件页（`pages/<slug>.html`） |
| 使用 `.container` | 240；5 页无 `.container`（`ten-bets`、`eim1-daughter`、`shence-96mb`、`zhihu-analyzer`、`opus5-prompt-leak`） |
| 使用 `.header` / `.hero` | 204 / 79（两套标题结构并存） |
| 引入 `components/header.js` | 244（全站运行时壳） |
| 页内静态推荐位 | **0** 页 |

245 页真正共用的是**运行时注入壳层**，不是 HTML 模板：

1. `components/header.js`：注入顶部导航（首页 / 排行榜 / 博客 / 源码 / 996 忍者 / 发给朋友），把原页面包进 `.site-stage`（正文 + 280px 右栏 `.site-rail`），并给带 `.header` 的页面追加 `.header-sidekick`（chips + 一句“态度”文案）。
2. `components/zhihu-link.js`：读取 `data/zhihu-links.json`，在 `.container` **最顶部**插入知乎配套文章卡片。配置 203 个 key，覆盖当前 demo **198/245**（47 个 demo 无配置；5 个 key 已无对应 demo）。
3. `components/promo.js`：腾讯云赞助位。桌面端右栏第三张卡 `rail`；全设备在「继续探索」之后插 `inline` 横卡；Google Ads 脚本在 `load` 后异步加载。
4. `header.js → buildRelatedFooter()`：fetch `demos.json` 后，在正文末尾随机塞「继续探索」3 张卡（同分类随机 2 + 其他分类随机 1）。**没有封面图、没有一句话钩子、没有热度，也不在结论区**。
5. 结论区：42 页有 `.conclusion` / `#conclusion` 显式 class/id；91 页文本出现“结论”；**146 页没有显式结论标记**，部分页面结论由 JS 动态生成，位置在正文中后段各不相同。

### 1.2 首屏为什么不够“可玩”

改造前用 Playwright 实测（1440×900 / 390×844，本地静态服务）：

- 顶部导航 + 知乎反链卡 + 大标题 / `.header-sidekick` 占掉大量首屏；
- 移动端 `.header` 变成单列，大字标题 + 说明 + story chips / note 叠在一起；
- 多数页面把“规则 / 说明 / 上传区”放在主交互之前。

三个样板页改造前测量：

| 样板 | 1440×900 首屏 | 390×844 首屏 |
| --- | --- | --- |
| `wealth-button-paradox` | 主按钮 `#pressBtn` top=**1434**（在首屏外）；hero 242px + 规则 234px 挡在前面 | `#pressBtn` top=**1560**（在首屏外）；hero 162px + 规则 252px + 随机源开关继续往下顶 |
| `dithering` | `.header` 高 **303px**；交互控件 `#algoOptions` top=**1517**、滑杆 top=**1559**；画布 top=646 | `.header` 高 **373px**；画布 top=768，仅露 76px；算法按钮 top=**2009**、滑杆 top=**2250** |
| `browser-fingerprint` | `#privacyModal` 是全屏 fixed 遮罩（1440×900 全覆盖），正文 `#mainContent` 隐藏；`.header` 高 331px | 遮罩 390×844 盖满全屏；`.header` 高 335px；必须先点弹窗按钮才能看到页面内容 |

### 1.3 结论区与推荐 / 广告现状

- 结论区位置：`wealth-button-paradox` 在页面最底部「结论」panel；`browser-fingerprint` 在最后一张「这意味着什么」card 的 `.insight`；`dithering` 原本没有显式“结论”块（只有解释段里的 insight，后面还有核心代码、实际应用）。
- 现有推荐：只有正文末尾随机的「继续探索」3 张纯文字卡（随机同分类 2 + 异分类 1），**无封面、无钩子、无热度**，不在结论处；右栏是玩法/分享/广告卡。
- 广告位置：桌面右栏 sticky 第三张卡；移动端在页面最底「继续探索」之后。改造前没有压住首屏，但 `browser-fingerprint` 首屏被全屏授权弹窗压住，且 `zhihu` 顶部卡 + `.header-sidekick` 把交互推得很低。

---

## 2. 为什么选这 3 个样板（数据依据）

2026-12-31 抓取线上真实接口 `GET https://numfeel-api.996.ninja/leaderboard`（`updatedAt` = 2026-12-31 10:33:42 UTC），按真实 PV 选样：

| 样板 slug | 近 24h | 近 7 天 | 近 30 天 | 历史总榜 |
| --- | --- | --- | --- | --- |
| `wealth-button-paradox` | 8（#2） | 49（#3） | **148（#1）** | **26672（#1）** |
| `dithering` | 7（#4） | **62（#1）** | **101（#2）** | 5257（#3） |
| `browser-fingerprint` | 7（#3） | **55（#2）** | **93（#3）** | 3005（#6） |

- 这 3 个正好是**近 7 天与近 30 天的共同 Top 3**，同时都在历史总榜前 6，兼顾近期流量与长期常青。
- `invisible-watermark` 历史总榜第 2（13017），但近 7 天 / 近 30 天均为第 4，因此本轮取近期 Top 3；它仍会作为 `browser-fingerprint` 的首位推荐出现。
- 热度数据仅用于推荐排序；推荐卡片**不展示任何已玩人数 / 播放量**，页面文案只出现主题分类与人工钩子（真实快照保存在 `numfeel-site/data/leaderboard-snapshot.json`，前端优先请求线上 `/leaderboard`，失败时回落该快照）。

---

## 3. 本轮实现（只作用于 3 个样板页）

### 3.1 新增共享文件（后续批量铺开可复用，但目前仅 3 页引入）

- `numfeel-site/components/demo-landing.css`
  - 由 `body.numfeel-shell.detail-page.nf-landing` 作用域控制，未加 class 的页面完全不受影响。
  - 统一首页抽卡版视觉：深墨紫黑渐变底、金箔描边、衬线标题、圆角卡片；压缩标题 / 说明，隐藏 `.header-sidekick`，把知乎反链卡压成一行；移动端头部改为与首页一致的两行布局；各页只保留 1 句标题 + 1 句说明。
- `numfeel-site/components/next-demo-logic.js`（纯逻辑，浏览器 + Node 通用）
  - 主题相关度（人工维护的同主题近邻顺序） × 真实排行榜热度（allTime ×4 / 30d ×3 / 7d ×2 / 24h ×1 的排名积分，归一化后 `0.68 × 相关度 + 0.32 × 热度`）。
  - 未配置近邻的页面自动回落到“同分类优先 + 热度”；输出 2-3 个，带 `https://img.996.ninja/numfeel-covers/<slug>.webp` 封面与一句话钩子；结果对象不包含任何 views/plays 字段。
- `numfeel-site/components/next-demo.js` + `next-demo.css`
  - 读取 `data/demos.json` + 线上 `/leaderboard`（超时 1.8s 回落 `data/leaderboard-snapshot.json`），挂在页面显式 `[data-nf-next-demo]` 结论锚点；无锚点时兜底到 `.conclusion` 之后 / `.geo-qa` 之前 / 容器末尾。
  - 渲染与首页抽卡一致的封面推荐卡：3 列桌面（窄屏单列）、分类标签、衬线标题、一句话钩子、`去玩这个 →`；封面加载失败有图标兜底；上报 `next_demo_view` / `next_demo_click`（复用 `NFTrack`，失败静默）。
- `numfeel-site/components/next-demo-logic.test.js`：60 条断言。
- `numfeel-site/data/leaderboard-snapshot.json`：上述真实 `/leaderboard` 响应快照（3.6KB）。

### 3.2 逐页改动

**`pages/wealth-button-paradox/index.html`**
- 首屏只留标题 hero（桌面 112px / 移动 92px 高）+ 主游戏面板。
- 把「规则」panel 与「随机数来源」条移到游戏面板之后；游戏面板内按钮移动到 HUD/初始资金之后、倍率模式与皮肤之前；按钮尺寸收至 144px（移动 124px），ring 改金色系。
- 结论 panel 之后加 `<div data-nf-next-demo></div>`。

**`pages/dithering/index.html`**
- 标题区压缩（`.header` 从 303/373px 压到 89/96px），隐藏 chips/note。
- 把算法选择 + 阈值滑杆 + 换图/下载/动画按钮从 `#canvasArea` 内移到 `h2` 下方，首屏直接可点；`canvasArea` 仍由原 JS 控制显示。
- 原页面没有显式结论：在末尾新增「一句话结论」section（`data-conclusion`），其后放 `<div data-nf-next-demo></div>`。

**`pages/browser-fingerprint.html`**
- 去掉 `position: fixed` 全屏弹窗 `.modal-overlay`，改为 `.container` 内首屏**内联授权卡**（保留同一 `#privacyModal` / `#btnConsent` / `#btnDecline` ID 与采集前授权逻辑）；标题 + 一句说明压缩到 67/85px。
- 结论（「这意味着什么」card 的 `.insight`）之后、`#mainContent` 内放 `<div data-nf-next-demo></div>`，未授权 / 未看到结论前不展示推荐。
- 未授权前给 `body` 加 `nf-consent-pending`，CSS 暂时隐藏「继续探索」与页底 inline 广告，避免首屏先露出页尾导流；同意 / 拒绝 / 本地已授权后移除 class。
- 原 JS 的 `collectAndDisplay()`、`loadStats()` 与埋点不变；交互验证：点按钮后首屏内出现指纹 hash 与结论，推荐位正常渲染。

### 3.3 推荐结果（真实数据驱动，不展示人数）

| 当前样板 | 推荐 3 个（按顺序） | 封面 |
| --- | --- | --- |
| `wealth-button-paradox` | `kelly-criterion` / `doubling-box` / `gamblers-fallacy` | 均为 `https://img.996.ninja/numfeel-covers/<slug>.webp` |
| `dithering` | `seam-carving` / `fractal-compression` / `image-retro-lab` | 同上 |
| `browser-fingerprint` | `invisible-watermark` / `phishing-domain` / `clipboard-spy` | 同上 |

### 3.4 广告不挡首屏与结论区

- 现有 `rail` 仍在桌面右栏，不覆盖正文；390px 下隐藏。
- `inline` 广告仍由 `promo.js` 挂在「继续探索」之后；DOM 顺序为 **结论 → 下一步推荐 → 继续探索 → inline 广告**，不会插进结论卡或推荐卡之间。
- 三个样板 × 两个视口的自动化检查中，`#nf-next-demo` 与 `.site-rail` / `.nf-promo*` / `iframe` 的矩形交集均为空；`browser-fingerprint` 未授权前隐藏页尾 inline 广告。
- Google Ads 脚本保持 `load` 后才加载，未改投放参数。

---

## 4. 验证结果

### 4.1 单元测试 / 回归

| 测试 | 结果 |
| --- | --- |
| `node components/next-demo-logic.test.js`（新增） | **60 passed, 0 failed** |
| `node components/home-logic.test.js` | 466 通过，0 失败 |
| `node components/promo.test.js` | 122 passed, 0 failed |
| `node components/header.test.js` | 15 passed, 0 failed |
| `node components/zhihu-link.test.js` | 28 passed, 0 failed |
| `node components/track.test.js` | 79 通过，0 失败 |
| `node pages/dithering/dither.test.js` | 17 通过，0 失败 |
| `node pages/browser-fingerprint.test.js` | 23 通过，0 失败 |
| `node pages/wealth-button-paradox/game.test.js` | 61 通过，0 失败 |

交互冒烟：`wealth` 点 `#pressBtn` 后按下次数 0→1；`dithering` 点 Atkinson 后结果标签变“Atkinson 抖动”且 `canvasArea` 可见；`browser-fingerprint` 点授权后 1.5s 内渲染 hash，公开结论后推荐位出现。三页均无 pageerror / console error。

### 4.2 首屏实测（改造后）

| 样板 | 1440×900 首屏可玩目标 | 390×844 首屏可玩目标 | 横向溢出（390） |
| --- | --- | --- | --- |
| `wealth-button-paradox` | `#pressBtn` 483–627px（完整在首屏） | `#pressBtn` 569–693px（完整在首屏） | 无（scrollWidth=390） |
| `dithering` | `#algoOptions` 345–411px；滑杆 387–392px；画布 top=471 | `#algoOptions` 378–469px；滑杆 565–570px；画布 top=645 | 无（scrollWidth=390） |
| `browser-fingerprint` | `#btnConsent` 330–371px 完整可见 | `#btnConsent` 420–461px 完整可见 | 无（scrollWidth=390） |

补充：`browser-fingerprint` 授权后 `#hashDisplay` top=331（桌面）/ 394（移动），仍在首屏；`next-demo` 在未授权时不可见、授权后位于结论之后。所有 9 张推荐封面在截图中均成功加载（`naturalWidth=720`）。

### 4.3 截图路径（已提交，项目根目录相对路径）

每个样板 4 张：桌面首屏 / 桌面结论推荐 / 390px 首屏 / 390px 结论推荐（移动端结论截图视口高 1040，以完整展示 3 张推荐卡；宽度均为 390px）。

- `reports/landing-v1/screenshots/wealth-button-paradox/desktop-first-screen.png`
- `reports/landing-v1/screenshots/wealth-button-paradox/desktop-next-demo.png`
- `reports/landing-v1/screenshots/wealth-button-paradox/mobile-390-first-screen.png`
- `reports/landing-v1/screenshots/wealth-button-paradox/mobile-390-next-demo.png`
- `reports/landing-v1/screenshots/dithering/desktop-first-screen.png`
- `reports/landing-v1/screenshots/dithering/desktop-next-demo.png`
- `reports/landing-v1/screenshots/dithering/mobile-390-first-screen.png`
- `reports/landing-v1/screenshots/dithering/mobile-390-next-demo.png`
- `reports/landing-v1/screenshots/browser-fingerprint/desktop-first-screen.png`
- `reports/landing-v1/screenshots/browser-fingerprint/desktop-next-demo.png`
- `reports/landing-v1/screenshots/browser-fingerprint/mobile-390-first-screen.png`
- `reports/landing-v1/screenshots/browser-fingerprint/mobile-390-next-demo.png`

---

## 5. 待主管确认后的批量铺开说明（本轮未执行）

因为 245 页不是共用 HTML 模板，**不建议批量重写 245 个 HTML**；建议沿用本轮 opt-in 方式，按类型分批处理：

1. **壳层引入（可脚本化）**：给页面 `body` 加 `nf-landing`，引入 `demo-landing.css` / `next-demo.css` 与 `next-demo-logic.js` / `next-demo.js`；或在 `header.js` 里加白名单配置后统一注入（需确认是否接受全站壳层改动）。
2. **首屏结构分型处理**：
   - A 类：首屏已有可交互控件，只需紧凑 CSS + 锚点（预计占多数）；
   - B 类：`.header` 后先出现规则/说明/介绍卡 → 像 `wealth-button-paradox` 一样把主交互前移或折叠说明；
   - C 类：控件在画布/上传区之后 → 像 `dithering` 一样把控件提前；
   - D 类：有全屏弹窗/授权/开始遮罩 → 像 `browser-fingerprint` 一样改成首屏内联卡，保留原有同意逻辑；
   - 5 个无 `.container` 页面（`ten-bets`、`eim1-daughter`、`shence-96mb`、`zhihu-analyzer`、`opus5-prompt-leak`）需要单独看结构，不能直接套容器选择器。
3. **结论锚点**：优先给页面加显式 `<div data-nf-next-demo></div>`；`next-demo.js` 已有 `.conclusion` / `.geo-qa` / 容器末尾兜底，但 146 页没有显式结论标记，批量时仍建议逐页确认推荐不会插到半截说明中。
4. **热点词表扩展**：`TOPIC_RELATED` / `HOOKS` 目前覆盖 3 个样板及部分近邻；铺开前可按分类补全或接受通用同分类 + 热度兜底（钩子自动回落到 desc 首句）。
5. **分批验收**：先做近 30 天 Top 20（扣除已完成的 3 个），再做剩余 222 个；每批跑 Playwright 检查（首屏主交互可见、390 无横向滚动、3 张封面加载、广告与推荐区无交集）并抽截图。保留 `nf-landing` opt-in 开关可随时回滚单页。

---

## 6. 提交信息

- 实现 + 截图提交：`9b19b4c feat: 详情页首屏可玩与结论区推荐样板（3 页）`
- 报告提交：见本地 `git log -1 --oneline`（本轮未 push、未部署；部署由主管执行）。
- 截图目录：`reports/landing-v1/screenshots/`
