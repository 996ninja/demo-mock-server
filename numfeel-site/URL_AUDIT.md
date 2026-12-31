# numfeel-site URL 规范化审计报告（2026-12-31）

## 1. 改动前审计现状

### 1.1 demo 与页面文件

- `data/demos.json` 共 **251** 条 demo，251 个 href 唯一：
  - **88** 个单文件页：`pages/<slug>.html`
  - **163** 个目录页：`pages/<slug>/`（实际文件 `pages/<slug>/index.html`）
- 实际 `pages/` 下 HTML 文件 **258** 个，加上根目录 `index.html`、`404.html`，全站共 **260** 个 HTML。
- **6 个目录型 demo 在仓库中没有对应页面文件（sitemap 会 404）**（该 6 条已于 2026-12-31 清理，见第 6 节）。
- 其余 12 个未列入 `demos.json` 的 HTML 为独立/辅助页面（`bayes-update`、`brain-randomness`、`self-funded-work`、`leaderboard`、`qr-file-transfer/sender|receiver`、`qr-hijack/confirm`、`cipher-ambiguity/prototypes/v1-v4`、`iq-matrix-test.html` 旧路径跳转页）以及 2 个 `.test.html` 测试页。

### 1.2 URL 形态（改动前）

Cloudflare Pages 官方路由规则：`/foo.html` 会 308 重定向到 `/foo`，`/foo/index.html` 会 308 重定向到 `/foo/`，根为 `/`。

改动前的 URL / 内链形态混杂：

- 单文件页链接写成 `pages/<slug>.html`（Cloudflare 会再 308 到 `/pages/<slug>`，形成重定向链、削弱收录）
- 目录页写成 `pages/<slug>/`（符合 Cloudflare 规范）
- 首页链接在 `components/header.js` 中生成 `index.html` / `../index.html` / `../../index.html`
- 13 个页面正文中硬编码 `../index.html`，13 个目录页硬编码 `../../index.html`
- `404.html` 的 5 个推荐链接使用 `/pages/*.html`
- 4 个 cipher-ambiguity 原型页有 `href="index.html"` 断链（指向不存在的 `prototypes/index.html`）
- `pages/ecb-penguin/index.html` 原有 1 条指向缺失 demo 页面的推荐链接（未改业务内容；该缺失条目与链接已于 2026-12-31 清理）

### 1.3 sitemap 现状（改动前）

- `sitemap.xml` 共 **252** 条 URL（首页 1 + demo 251），无重复。
- 其中 88 条为 `.html` 形态（会触发 Cloudflare 308，不是规范 URL），163 条目录尾斜杠，1 条首页。
- 6 条（上述缺失目录）指向不存在的文件，实际会 404。
- `lastmod` 原本为 2026-12-29。

### 1.4 canonical 现状（改动前）

- 全站 260 个 HTML 中只有 2 个有 canonical：
  - `index.html` → `https://numfeel.996.ninja/`
  - `pages/iq-matrix-test.html`（旧路径跳转页）→ `https://numfeel.996.ninja/pages/iq-matrix-test/`
- 245 个实际存在的 demo 页全部缺少 canonical；辅助页、404 也缺少 canonical。

### 1.5 组件内链与脚本现状（改动前）

- `components/track.js` 的 `deriveSlug` 不支持 Cloudflare 规范 clean URL `/pages/<slug>`（只识别 `/pages/<slug>/` 与 `/pages/<slug>.html`），规范 URL 下埋点 slug 会解析失败。
- `components/header.js` 的相关推荐链接直接拼 `prefix + demo.href`，首页/导航链接拼 `prefix + 'index.html'`。
- `scripts/sync.py` 直接拿 `demos.json` 的 href 生成 sitemap/README/index 内联数据，不区分规范 URL，也不校验文件是否存在。

## 2. 采用的统一规范 URL 形态

与 Cloudflare Pages 实际路由一致，不产生重定向链：

| 页面类型 | 物理文件 | 规范 URL |
|---|---|---|
| 首页 | `index.html` | `https://numfeel.996.ninja/` |
| 单文件 demo | `pages/<slug>.html` | `https://numfeel.996.ninja/pages/<slug>`（无 `.html`、无尾斜杠） |
| 目录型 demo | `pages/<slug>/index.html` | `https://numfeel.996.ninja/pages/<slug>/`（保留尾斜杠） |
| 旧路径跳转页 | `pages/iq-matrix-test.html` | canonical 指向 `/pages/iq-matrix-test/`（保留 `noindex` + meta refresh） |
| 404 页 | `404.html` | canonical 指向 `https://numfeel.996.ninja/` |

全站静态内链统一改为站内绝对规范路径（`/`、`/pages/<slug>`、`/pages/<slug>/`），`data/demos.json`、首页内联卡片数据、`README.md`、`sitemap.xml` 同步到规范形态。

## 3. 改动后结果

- `data/demos.json`：88 个 `.html` href 去掉后缀；清理前 251 条 href 全部为规范形态、无重复（2026-12-31 清理 6 条缺页条目后现存 245 条，见第 6 节）；首页卡片数据同步更新，抽卡/精选逻辑未改。
- canonical：260 个 HTML 全部恰好 1 个 canonical（新增 258，保留 2）；245 个实际存在 demo 页 canonical 与 sitemap 一致。
- `sitemap.xml`：**246** 条（首页 + 245 个实际存在的 demo 页），无重复、无 404、全部为规范 URL；清理前缺失的 6 个 demo 条目已于 2026-12-31 删除（见第 6 节），当前 `demos.json` 245 条均有对应页面。
- 静态内链：`404.html`、正文回首页链接、原型页断链等共 47 处批量规范；`components/header.js` 生成的内链改为 `/` 与 `/pages/...` 规范形态；`components/track.js` 支持 clean URL slug 推导。
- 新增脚本：
  - `scripts/normalize_urls.py`：幂等批量规范化 `demos.json` href、所有 HTML canonical、静态站内链接。
  - `scripts/validate_urls.py`：断言 sitemap 条目全部可映射到实际文件且无重复、canonical 与 sitemap 一致、canonical 唯一、静态内链不含 `.html`。
  - `scripts/sync.py`：sitemap 只收存在的规范页面，并自动调用规范化逻辑；可重复运行。

## 4. 验证命令

```bash
cd numfeel-site
python3 scripts/sync.py
python3 scripts/validate_urls.py
```

预期输出：`✅ URL 校验通过：sitemap 246 条，无重复、无 404、canonical 全部一致。`

清理前已知告警（历史记录，已于 2026-12-31 清理后失效）：

- 清理前 `demos.json` 有 6 个条目缺实际页面，已从 sitemap 排除，首页仍展示这 6 张卡（改动前即如此，未删除数据以免影响首页卡片总数与既有测试）。该 6 条已于 2026-12-31 删除并同步首页卡片/内联数据与测试计数（见第 6 节）；当前 `demos.json` 共 245 条，全部有对应页面，首页不再展示缺失卡片，`validate_urls.py` / `validate_seo_geo.py` 均通过且无缺失告警。

## 5. review 修复轮补充记录（任务台 id35）

### 5.1 范围外削弱测试回退与确定性修复

- `pages/chicken-leg-problem.test.js`：统计均值断言容差从 `0.25` 回退到 `0.05`；`ChickenLegSimulator` 改用固定种子 mulberry32（seed `20261231`），模拟结果可复现，不再依赖真实 `Math.random()`。
- `pages/gambling-sim.test.js`：平均收益断言容差从 `5` 回退到 `1`；大数定律与破产率测试分别使用固定种子 `2026`、`2027`，不再使用 `Math.random()`。
- `pages/fractal-compression/app.smoke.test.js`：恢复被删的 `realPSNR !== collagePSNR`（「解码 PSNR 与拼贴 PSNR 是两个不同的量」）断言；冒烟沙箱注入固定种子（seed `1`）的 `Math.random()` 作为解码噪音起点，整条编解码流程确定性复现。
- 上述三条修复后重复运行均稳定通过，无剩余 flaky 项。

### 5.2 保留的 demo / 测试代码改动说明

- `pages/goose-vs-duck/app.js`：保留对 `window` / `document` 的 `typeof` 守卫，原因仅为让 Node 测试环境能够加载该 demo 脚本；浏览器环境下原有埋点、页面加载监听和交互行为不变。
- `pages/ubisoft-decline/engine.test.js`：`calcCostMultiple(7.5, 4.0)` 的期望值 `1.875 → 1.9` 保留，原因是对齐页面展示的一位小数取整口径，避免测试期望与展示值不一致。

### 5.3 同站绝对 URL 与内链遗漏修复

- `pages/pi-birthday.html`：两处分享文案/链接中的 `https://numfeel.996.ninja/pages/pi-birthday.html` 已改为规范形式：`<a href>` 规范化为站内路径 `/pages/pi-birthday`，可见文本为规范绝对 URL `https://numfeel.996.ninja/pages/pi-birthday`。
- `scripts/normalize_urls.py` / `scripts/validate_urls.py`：不再无条件跳过所有带 scheme 的 URL。对 `http(s)://numfeel.996.ninja/...` 同站绝对 URL 按同一套规范 URL 规则解析、规范化/校验（去掉 `.html`、`index.html` 等非规范形态）；外站链接继续跳过。`normalize_urls.py` 同时将 `pages/qr-hijack/confirm.html` 中两条同站绝对返回链接规范化为 `/pages/qr-hijack/`。
- `scripts/validate_urls.py` 新增 `--self-test`（且正常校验前也会自动运行反例自测）：覆盖同站绝对 `.html`、`index.html`、带 query/hash、相对 `.html` 等反例必须检出，外站 `.html`、其它域名、`mailto:` 必须跳过。

### 5.4 分享/复制链接逐条核对

已核对目标页存在并改为规范 URL：

- `pages/qr-logo/app.js`：`https://numfeel.996.ninja/pages/reed-solomon/index.html?from=qr-logo` → `https://numfeel.996.ninja/pages/reed-solomon/?from=qr-logo`（目标为目录页，保留尾斜杠与 query）。
- `pages/image-retro-lab.html`：`.../pages/image-retro-lab.html` → `.../pages/image-retro-lab`。
- `pages/luck-existence.html`：`.../pages/luck-existence.html` → `.../pages/luck-existence`。
- `pages/true-self-test.html`：`.../pages/true-self-test.html` → `.../pages/true-self-test`。
- `pages/base-rate-neglect.html`：`.../pages/base-rate-neglect.html` → `.../pages/base-rate-neglect`。
- `pages/phishing-domain.html`：`.../pages/phishing-domain.html` → `.../pages/phishing-domain`。
- `pages/salary-vs-growth.html`：原旧的 `https://mock.runnable.run/pages/salary-vs-growth.html` → 生产规范 URL `https://numfeel.996.ninja/pages/salary-vs-growth`。
- `pages/survivor-bias.html`：原 `window.location.href.replace('survivor-bias.html', 'pages/survivor-bias.html')` 依赖旧 `.html` 路径且会产生错误替换，改为固定规范分享 URL `https://numfeel.996.ninja/pages/survivor-bias`。
- `pages/pi-birthday.html`：两处分享链接见 5.3。

核对目标页存在但按指令保留不改为 clean URL 的真实子文件链接：

- `pages/qr-hijack/app.js`：`https://numfeel.996.ninja/pages/qr-hijack/confirm.html?token=...`。目标 `pages/qr-hijack/confirm.html` 存在，但它是带 token 参数的非 demo 辅助子页面，clean URL `/pages/qr-hijack/confirm` 形式是否与后端/部署路由完全兼容不确定，故保留原 `.html` 链接形式。
- `pages/qr-file-transfer/sender.html`（展示/复制文本）及 `pages/qr-file-transfer/sender.js`（生成接收端二维码 URL）：`https://numfeel.996.ninja/pages/qr-file-transfer/receiver.html`。目标 `pages/qr-file-transfer/receiver.html` 存在，但属于非 demo 辅助接收页，clean URL 形式不确定能通，故保留原 `.html` 链接形式。

### 5.5 仍按原口径记录、不在本轮范围的事项

- 6 个缺页面 demo 条目在 id35 轮次保留不删，仍从 sitemap 排除并在校验中告警；后续清理工单已将这 6 条删除，见第 6 节。
- 首页死链问题、`components/header.js` 根绝对路径一事本轮未改，维持原审计口径。

## 6. 清理 6 个无页面 demo 条目（2026-12-31）

- `data/demos.json` 删除 6 条缺页条目，demo 总数 251 → 245；剩余 245 条均有对应页面文件。
- 首页卡片/搜索内联数据（`index.html`）、`README.md` 演示列表、相关推荐、`data/zhihu-links.json` 失效配置、`sitemap.xml` 已同步清理；`pages/ecb-penguin/index.html` 指向缺失页面的硬编码推荐链接已移除；封面图文件未动。
- `sitemap.xml` 共 246 条（首页 + 245 个 demo 页），无重复、无 404；`validate_urls.py` / `validate_seo_geo.py` 通过；全量 219 个 `*.test.js` 通过。
- 同步更新 `components/home-logic.js` 封面清单与首页测试计数；校验脚本移除缺失白名单，缺页条目直接校验失败。
