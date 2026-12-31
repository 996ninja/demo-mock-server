# numfeel-site SEO/GEO 批量注入报告（修复轮 2）

日期：2026-12-31
范围：`numfeel-site/data/demos.json` 中列出的 demo 页（清理后 245 条全部条目，245 个存在页；本副本无 remote，未 push、未部署）。

## 0. 提交关系

- 基线：上一轮报告提交 `b0920e0`（实现 `baf9b0e`）。
- 本轮实现提交：`ecf6e5346c66b506d70c3a1164d530073b217ae9`（全量：脚本 `scripts/inject_seo_geo.py` / `scripts/qa_curated.json` / `scripts/validate_seo_geo.py` 与 245 个 demo 页的注入内容）。
- 报告提交：紧随 `ecf6e5346c66b506d70c3a1164d530073b217ae9` 的 docs 提交，仅更新本 `SEO_GEO_REPORT.md`，不改动页面、数据与脚本。最终 HEAD 即该报告提交，站点页面状态等同于实现提交 `ecf6e5346c66b506d70c3a1164d530073b217ae9`。
- 约束：未改 demo 交互逻辑、样式文件、title/description/canonical/既有 OG/Twitter 元数据；注入幂等。

## 1. 本轮修复概览

1. **问答质量**：36 个改写页逐页复核改写；点名反例页（`game-currencies`、`http-binary-vs-text`、`websocket-transport`、`compound-interest-calculator`、`save-million-calculator`、`commute-cost`、`compound-power` 等）全部给出正文已有的真实结论/公式/数值，或把问句改成答案真正能回答的问题。全站 245 页答案均为完整句（最长 167 字），无问原因答功能、问计算不给公式、问时长/差距不给数值结论。
2. **截断残句**：`trim_answer()` 改为按完整句（`。！？!?`）截断，不再按逗号切句；`200w-vs-2yi`「而效用。」、`lottery-winner-bankruptcy`「月花30万。」已修复。245 页全量扫描残句 0。
3. **隐藏 UI / 占位符**：正文提取新增内联/外链 CSS 的 `display:none` / `visibility:hidden` 类与弹窗/浮层类名过滤（`modal`、`overlay`、`popup`、`dialog`、`toast`、`lightbox`、`backdrop`、`drawer`、`offcanvas` 等），`wealth-button-paradox` 不再拼入 `GAME OVER` 隐藏弹窗；`zhihu-marry-choice` 不再拼入图表/占位符；`bin-packing` 选句改为正文 NP-hard 直接答案。全量答案占位符、图表标签、按钮/操作文案残留 0。
4. **手工表依据与口径**：`qa_curated.json` 由 156 条扩充/复核为 189 条；原 156 条逐条核对（修订 43 条），新增 33 条；其余 56 页由 `build_qa()` 自动提取。按答案实际依据重新统计为 **237 页正文结论/公式/事实 + 8 页功能/流程改写**，并修正 `tech-hype-cycle` 等 source 误标。
5. **校验补强**：`validate_seo_geo.py` 新增残句/截断、隐藏 UI 文案、占位符/图表标签/按钮文案残留、非功能问句功能介绍、问句类型-答案结论匹配、FAQPage 全部 `mainEntity`（不只第一条）逐条校验等断言；已先拿本轮全部点名反例验证均报错，再修数据至通过。

## 2. 点名反例页修复后 Q/A 原文

### `game-currencies`（source: `body_conclusion`）

- 问：为什么游戏要设置多种货币？
- 答：一句话结论：多种货币本质是把「时间、金钱、行为」拆成几本互不干扰的账——一本防通胀、一本做保值、一本引导玩法；少了任何一本，经济都会失衡。具体是因为软货币（金币）靠肝可无限获得、硬货币（钻石）靠氪稀缺保值，分开后氪金玩家不能直接用海量金币买空一切，限定代币还能把玩家锁进特定玩法。

### `http-binary-vs-text`（source: `body_conclusion`）

- 问：JSON 文本和 MessagePack 二进制传输有什么区别？
- 答：JSON 是可读文本，MessagePack 是二进制编码，必须有对应解码器才能还原，两端协议不匹配数据就是废字节；同一份社交动态流数据下，原始 MessagePack 通常比 JSON 体积小，但 gzip 压缩后体积差距会缩小，关键区别在可读性、可调试性和跨平台通用性，而不是只看体积。

### `websocket-transport`（source: `body_conclusion`）

- 问：HTTP 和 WebSocket 传输同一个场景的数据时有什么区别？
- 答：HTTP 每次请求带约 900 B 头部，适合低频静态数据；WebSocket 握手约 1100 B，之后帧头仅约 8 B，靠长连接持续推送，但每条连接约占 48 KB 内核缓冲区（HTTP 短连接约 4 KB）。高频实时用 WebSocket，低频静态用 HTTP 一次拉取更高效，SSE 只支持服务端推客户端。

### `compound-interest-calculator`（source: `body_conclusion`）

- 问：定期存款的复利终值是怎么算出来的？
- 答：后付年金终值公式为 FV = PMT × [(1+r)ⁿ − 1] / r，先付年金再乘 (1+r)；其中 PMT 是每期存入金额、r 是每期利率、n 是总期数。若存款频率与复利频率不同，先把年利率换算成等效期利率，例如月存年复利时 r=(1+年利率)^(1/12)−1。

### `save-million-calculator`（source: `body_conclusion`）

- 问：月薪 5000 元的打工人，存到人生第一个 100 万要多久？
- 答：按页面默认参数（月薪 5000 元、月支出 5000 元、年终奖 5000 元、年涨薪 5%、通胀 3%、理财年化 3.5%、30 岁结婚支出 20 万），用复利公式「第 N 年财富 = 上年财富 × (1 + 收益率) + 当年结余」逐年模拟，约需 26 年，25 岁开始约 51 岁存到 100 万。

### `commute-cost`（source: `body_conclusion`）

- 问：通勤一辈子会在路上花掉多少时间？
- 答：按页面默认参数（单程 40 分钟、每周 5 天、每年 48 周、工作 35 年）计算，每天往返 80 分钟，每年 320 小时，一辈子累计 11,200 小时（约 466.7 天或 1.28 年）；这些时间约等于 5,600 部电影、1,866 本书或 2,488 次全马（按电影 2h、书 6h、全马 4.5h 换算）。

### `compound-power`（source: `body_conclusion`）

- 问：早 10 年存钱和晚 10 年存钱，最终差距有多大？
- 答：按页面默认参数（每年定投 5 万元、年化收益率 8%、早鸟 A 只投前 10 年、晚鸟 B 持续投后 30 年、总周期 40 年），复利 FV = 本金 × (1+收益率)^年数；期末早鸟 A 约 787.2 万元，晚鸟 B 约 611.7 万元，早鸟少投入 100 万元却多出约 175.4 万元。

### `200w-vs-2yi`（source: `body_conclusion`）

- 问：100% 拿 200 万 vs 99% 拿 2 亿，该怎么选？
- 答：两个选择都可以是理性的：选 A 是风险厌恶，200 万的确定性比 1.98 亿的期望值更有价值；选 B 是期望值最大化，99% 几乎等于 100%，值得一搏。经济学告诉我们，理性不是只追求期望值最大化，而是追求效用最大化，而效用因人而异。

### `lottery-winner-bankruptcy`（source: `body_conclusion`）

- 问：彩票头奖得主为什么大多破产？
- 答：彩票中奖者破产率是普通人的 2 倍，不是因为他们比普通人蠢，而是突然的巨额财富触发了一系列心理陷阱：享乐适应让人永远不满足，社交压力让人不断失血，投资幻觉让人加速亏损，锚定效应让人无法刹车。中 1000 万每月只花 3.3 万就能永远富，月花 30 万则不到 3 年就会破产。

### `wealth-button-paradox`（source: `body_conclusion`）

- 问：50% 财富按钮，按还是不按？
- 答：这是一个经典的期望值陷阱：算术期望为正，但几何期望为负。少数人连续 x9 会暴富，但绝大多数人会破产；平均值被极少数幸运儿拉高，而你大概率不是那个人。「期望值为正」不等于「应该参与」，当赌注是你的全部时，中位数比平均数重要得多。

### `zhihu-marry-choice`（source: `body_conclusion`）

- 问：如果你有钱了，你会娶景甜，还是刘亦菲？
- 答：最高票的回答没有在景甜和刘亦菲之间选边；明确二选一时，刘亦菲只多 4 条，按赞数的领先几乎全靠一条回答。

### `bin-packing`（source: `body_conclusion`）

- 问：为什么计算机也解不好装箱问题？
- 答：因为装箱问题已被证明是 NP-hard（Garey & Johnson, 1979），物品数量一多，穷举所有可能摆放方式的时间会超过宇宙年龄；在线版本还要求一个一个来、放下就不能动，俄罗斯方块就是在线版本。

### `tech-hype-cycle`（source: `body_rewrite`）

- 问：科技热词生命周期页面怎么判断一个热词是泡沫还是基础设施？
- 答：它按历史规律判断：泡沫型热词呈「快速拉升→崩塌」，基础设施型热词呈「持续增长」；评估器用峰值年份、是否有真实用户驱动、企业 PR 占比等参数对照历史案例，给出这次是不是真的判断。


## 3. 36 个改写页复核结果

36 页全部逐页复核并修改，逐页后果如下：

- **给出正文真实结论/公式/数值，来源改记为 `body_conclusion`（29 页）**：
`quantum-random-visualizer`、`ehp-affix`、`worldcup-simulator`、`subscription-ownership`、`compound-interest-calculator`、`compound-power`、`financial-risk-simulator`、`financial-freedom-calculator`、`save-million-calculator`、`mortgage-30-years`、`game-currencies`、`data-size-visualizer`、`doomsday-button`、`memory-challenge`、`devil-deal`、`time-perception`、`framing-effect`、`one-kb-letter`、`iowa-gambling-task`、`commute-cost`、`ai-tools-value`、`browser-fingerprint`、`qr-file-transfer/sender`、`password-strength`、`tracking-heatmap`、`seckill-lab`、`markdown-selfcontained`、`websocket-transport`、`http-binary-vs-text`。
  其中典型数值/公式均来自页面自身脚本与默认参数：`compound-power` 早鸟 787.2 万 vs 晚鸟 611.7 万（差 175.4 万，早鸟少投 100 万）；`save-million-calculator` 默认参数约 26 年（25 岁到 51 岁）；`commute-cost` 默认参数一生 11,200 小时（约 1.28 年、5,600 部电影）；`mortgage-30-years` 默认月供 4,490 元、总利息 61.7 万、30 年后月供购买力约 1,850 元；`data-size-visualizer` 1YB 是 1KB 的 1024^7 ≈ 1.18×10^21 倍。
- **纯工具页，问句改为答案可直接回答的功能问题，来源保留 `body_rewrite`（7 页）**：
`tombstone-generator`、`christmas-hat`、`face-score`、`word-cloud`、`zhihu-analyzer`、`mock-data`、`chinese-names`。

## 4. qa_curated.json 依据与真实统计口径

上一轮报告称「209 页正文结论 / 36 页改写」不成立：156 页手工表绕过 `build_qa()`，其中部分 source 直接沿用默认标注（如 `tech-hype-cycle` 标 `body_conclusion`，实际是工具说明）。本轮逐条核对后的真实口径如下：

| 统计维度 | 数量 |
|---|---:|
| 存在 demo 页（清理前 demos.json 另有 6 条缺页走白名单；该 6 条已于 2026-12-31 清理） | 245 |
| `qa_curated.json` 手工校订条目（原 156 条全复核：修订 43、新增 33） | 189 |
| `build_qa()` 自动提取页 | 56 |
| 答案实际来源：`body_conclusion`（正文结论/公式/数值/明确事实机制，均可在对应页面正文或页面自身脚本/默认模型找到依据） | 237 |
| 答案实际来源：`body_rewrite`（正文无静态结论，只能按页面功能/说明改写，且问句已改为功能问句） | 8 |

8 个 `body_rewrite` 页为：`tombstone-generator`、`christmas-hat`、`face-score`、`word-cloud`、`zhihu-analyzer`、`mock-data`、`chinese-names`、`tech-hype-cycle`。其中 `tech-hype-cycle` 已从 `body_conclusion` 改为 `body_rewrite`，问题改为「科技热词生命周期页面怎么判断一个热词是泡沫还是基础设施？」，答案仅依据正文历史规律与评估器参数说明。

依据核对方法：189 条手工表逐条对照对应 HTML 正文、内嵌脚本及本地外链脚本/默认参数；所有数字、英文实体与公式均能在页面内容或其默认计算模型中找到，不保留臆造内容。自动提取的 56 页逐页扫描问答质量并通过校验。

## 5. `validate_seo_geo.py` 新增断言清单

保留原有覆盖率、唯一性、OG/JSON-LD/可见摘要一致性、隐藏文本样式、缺失白名单断言（缺失白名单已于 2026-12-31 清理时移除，见第 8 节），并新增：

1. **FAQPage 全部 mainEntity**：遍历 `mainEntity` 每一项，校验 `Question`/`acceptedAnswer`（`Answer`）结构、名称/答案非空、索引逐条与页面全部可见问答对逐字一致；校验实体数量与可见问答对数量一致（不再只检查 `entities[0]`）。
2. **残句/截断断言**：答案必须以 `。！？!?`（可带收尾引号/括号）结束；结尾不得是逗号/分号/冒号/省略号/破折号/开括号；按完整句切分后尾句核心内容不得过短（拦截 `而效用。`、`月花30万。` 类残句）。
3. **隐藏 UI/弹窗文案断言**：答案不得包含 `GAME OVER`、`资产不足 1 元`、`无法继续`、`提交成绩`、`上排行榜`、`再来一局`、`看看页面`、`榜单过程`、`关闭弹窗` 等隐藏/弹窗 UI 文案。
4. **占位符/图表标签联接残留断言**：单个 `—` 占位符、`— 条`、`— —`、`不选两位 / 选别人`、`刘亦菲 : 景甜`、`条明确二选一`、`条数几乎五五开`、`加载中`、`等待数据`、`暂无数据`、`0 / 0`、`NaN`、`undefined`、`TODO/TBD`、`已复制到剪贴板` 等一律报错。
5. **按钮/操作说明文案残留断言**：`点击/拖动/拖动…上方|按钮|页面`、`上传照片/头像`、`选择文件`、`开始模拟/生成/检测`、`提交成绩`、`再来一局`、`查看详情`、`复制结果/分享结果`、`返回首页`、`下图对比/上图` 等操作引导残留一律报错。
6. **问答相关性断言**：非功能问句不得回答成「这个演示/实验/计算器/模拟器/页面/工具……」功能介绍；问「为什么/为何/原因」须含因果/机制结论；问「怎么算/如何算」须含公式或算式运算符；问「多久/多少年/多少小时/多少时间」须含带单位时长数值结论（或明确拒绝/取决于说明）；问「差距多大/差多少」须含数值结论；问「区别/差异/对比/vs」须含对比性结论。
7. **通用模板/description 重复断言保留**：`核心结论是什么` 通用模板问句 0；答案与 meta description 逐字相同 0。
8. **反例回归验证**：
   - 将修复前 13 个点名反例问答送入 `check_qa_quality()`，13/13 全部报错：`game-currencies/http-binary-vs-text/websocket-transport`（功能介绍）、`compound-interest-calculator`（无公式+工具介绍）、`save-million-calculator/commute-cost`（问时长老功能描述）、`compound-power`（问差距答功能介绍）、`200w-vs-2yi/lottery-winner-bankruptcy`（尾句残句）、`wealth-button-paradox`（隐藏弹窗 `GAME OVER`）、`zhihu-marry-choice`（`不选两位 / 选别人` 占位符拼接）、`bin-packing`（问原因缺因果）、`tech-hype-cycle`（页面工具说明）。
   - 临时在 `benfords-law` 注入第二条 FAQPage `mainEntity` 且答案为 `GAME OVER：资产不足 1 元，无法继续。`，校验对 `FAQPage.mainEntity[1]` 与 `可见问答[1]` 均报错；恢复后通过，证明全部 mainEntity 生效。

## 6. 验证结果

以下为清理 6 个无页面条目后的复验输出（清理前历史口径为 `demos.json` 总条目 251、缺失页面白名单 6 个、全部条目覆盖率 245/251 (97.6%)；该 6 条已于 2026-12-31 清理，见第 8 节）：

```
demo 页（存在）：245；demos.json 总条目：245
覆盖率（存在页）：245/245 (100.0%)；覆盖率（全部条目）：245/245 (100.0%)
  唯一 title: 245/245 (100.0%)
  唯一 description: 245/245 (100.0%)
  完整 OG 标签: 245/245 (100.0%)
  有效 JSON-LD: 245/245 (100.0%)
  可见问答摘要: 245/245 (100.0%)
  通用模板问句: 0 个（断言为 0）
  答案与 description 逐字相同: 0 个（断言为 0）
  总覆盖率（5 项同时通过）: 245/245 (100.0%)

✅ 校验通过：存在页 245/245（100%），全部条目 245/245（100.0%）；title / description / og:url / og:image 全部唯一，问答质量断言通过，问答与 FAQPage 一致。
```

- 幂等：`python3 scripts/inject_seo_geo.py --check` 待更新 0 个页面。
- JSON-LD：245/245 可解析；可见问答与 FAQPage 全部 mainEntity 逐字一致。
- 既有 head 元数据：与上一提交比对 title / meta description / canonical / 既有 OG/Twitter 0 处变化。
- 答案扫描：245 页答案均完整句，单破折号占位符 0、`GAME OVER`/隐藏弹窗残留 0、图表标签拼接 0；最长答案 167 字。
- 仅改动 `numfeel-site/scripts/inject_seo_geo.py`、`numfeel-site/scripts/qa_curated.json`、`numfeel-site/scripts/validate_seo_geo.py` 与 245 个 demo 页的注入 JSON-LD/问答摘要（105 个页面文件因问答文本更新变化），未改 CSS/JS/交互逻辑。

## 7. 复现命令

```bash
cd numfeel-site
python3 scripts/inject_seo_geo.py --check   # 0 变化表示幂等
python3 scripts/inject_seo_geo.py           # 需要重注入时执行
python3 scripts/validate_seo_geo.py         # 覆盖率/唯一性/全部 mainEntity/问答质量断言
```

## 8. 清理 6 个无页面条目后复验（2026-12-31）

- `data/demos.json` 删除 6 条缺页记录后共 245 条，全部对应实际页面；`validate_seo_geo.py` 移除缺失白名单并在缺页时直接失败。
- 复验结果：`demo 页（存在）：245；demos.json 总条目：245`，全部条目覆盖率 245/245（100.0%）。
- `validate_urls.py` 通过：sitemap 246 条，无重复、无 404、canonical 全部一致；全量 219 个 `*.test.js` 通过。
- 可选低风险改进（非阻断，本轮遵守只改文档约束未动代码）：`numfeel-site/scripts/sync.py:225` 的 `(全部 )\d+( 张)` 正则作用于整个 `index.html`（含内联 JSON），未来 demo 的 title/desc 若含「全部 N 张」可能被误改；后续可收紧到首页计数文案作用域并附输出不变自测。
