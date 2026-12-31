# numfeel-site URL 规范化审计报告（2026-12-31）

## 1. 改动前审计现状

### 1.1 demo 与页面文件

- `data/demos.json` 共 **251** 条 demo，251 个 href 唯一：
  - **88** 个单文件页：`pages/<slug>.html`
  - **163** 个目录页：`pages/<slug>/`（实际文件 `pages/<slug>/index.html`）
- 实际 `pages/` 下 HTML 文件 **258** 个，加上根目录 `index.html`、`404.html`，全站共 **260** 个 HTML。
- **6 个目录型 demo 在仓库中没有对应页面文件（sitemap 会 404）**：
  - `pages/game-size-analysis/`
  - `pages/gomoku-fog/`
  - `pages/html-in-canvas/`
  - `pages/jbig2-swap-lab/`
  - `pages/k8s-controllers/`
  - `pages/offline-storage-lab/`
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
- `pages/ecb-penguin/index.html` 有 1 条指向缺失页面 `../jbig2-swap-lab/` 的推荐链接（原有断链，未改业务内容）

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

- `data/demos.json`：88 个 `.html` href 去掉后缀；251 条 href 全部为规范形态、无重复；首页卡片数据同步更新，抽卡/精选逻辑未改。
- canonical：260 个 HTML 全部恰好 1 个 canonical（新增 258，保留 2）；245 个实际存在 demo 页 canonical 与 sitemap 一致。
- `sitemap.xml`：**246** 条（首页 + 245 个实际存在的 demo 页），无重复、无 404、全部为规范 URL；缺失的 6 个 demo 页面明确跳过（待补页面后再收录）。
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

同时已知告警（不是本次改动新增，来自仓库缺失的 6 个 demo 页面）：

- `demos.json` 仍有 6 个条目缺实际页面，已从 sitemap 排除，首页仍展示这 6 张卡（改动前即如此，未删除数据以免影响首页卡片总数与既有测试；建议后续补页面或由主管决定清理）。
