#!/usr/bin/env python3
"""
validate_seo_geo.py — 校验 demo 页 SEO/GEO 注入覆盖率、唯一性与一致性。

断言：
  1. 所有存在的 demo 页（data/demos.json 映射）100% 具备：
     title、meta description、完整 OG 标签、JSON-LD（WebApplication + FAQPage）、
     可见问答摘要区块；且每项只注入一次（幂等）。
  2. 全站 title、description 唯一；og:url / og:image 与页面 slug 一一对应。
  3. og:image 严格为 https://img.996.ninja/numfeel-covers/<slug>.webp。
  4. JSON-LD 可解析，WebApplication 的 name/description/url/image 与页面一致；
     FAQPage 的全部 mainEntity（不只第一条）逐条与页面可见问答摘要逐字一致。
  5. 问答区块没有隐藏文本样式 / 属性。
  6. 问答质量断言：
     - 无「核心结论是什么」通用模板问句，答案不与 description 逐字相同；
     - 答案必须按完整句收尾（拦截逗号断句/尾句残句/悬空标点）；
     - 答案不得含隐藏 UI / 弹窗文案（如 GAME OVER、资产不足 1 元）；
     - 答案不得含占位符/图表标签拼接（如 不选两位 / 选别人 — —）、
       加载中/暂无/undefined/NaN、按钮与操作说明残留；
     - 非功能问句不得答成「这个演示/计算器/模拟器……」功能介绍；
     - 问原因须有因果/机制结论，问计算须给公式，问时长/差距须给数值结论，
       问区别须有对比性结论。
  7. 6 个预存缺失页面走显式白名单；其余缺失页面必须报错退出非 0。

用法：python3 scripts/validate_seo_geo.py
"""

import html
import json
import os
import re
import sys

SITE_NAME = '数字直觉'
BASE_URL = 'https://numfeel.996.ninja'
COVER_BASE = 'https://img.996.ninja/numfeel-covers/'
LOCALE = 'zh_CN'
LANG = 'zh-CN'

META_START = 'SEO_GEO_META_START'
META_END = 'SEO_GEO_META_END'
SUMMARY_START = 'SEO_GEO_SUMMARY_START'
SUMMARY_END = 'SEO_GEO_SUMMARY_END'

# demos.json 中原本就不存在页面的 6 条记录（显式白名单，不纳入覆盖）
MISSING_WHITELIST = {
    'pages/gomoku-fog/',
    'pages/k8s-controllers/',
    'pages/html-in-canvas/',
    'pages/offline-storage-lab/',
    'pages/game-size-analysis/',
    'pages/jbig2-swap-lab/',
}

REQUIRED_OG = [
    'og:title',
    'og:description',
    'og:type',
    'og:url',
    'og:image',
    'og:site_name',
    'og:locale',
]

# ---- 问答质量断言规则（本轮新增） ----
TERMINAL_PUNCT_RE = re.compile(r'[。！？!?][」』”’）)]*$')
TRUNC_END_RE = re.compile(r'[，,、；;：:…—\-（(\[]$')

HIDDEN_UI_RE = re.compile(
    r'(GAME OVER|资产不足\s*1\s*元|无法继续|提交成绩|上排行榜|再来一局|看看页面|榜单过程|关闭弹窗|关闭弹框)',
    re.IGNORECASE,
)

PLACEHOLDER_RESIDUE_RE = re.compile(
    r'((?<!—)—(?!—)|—\s*条|—\s+—|不选两位\s*/\s*选别人|刘亦菲\s*[:：]\s*景甜|'
    r'条明确二选一|条数几乎五五开|加载中|等待数据|等待生成|等待模拟|暂无数据|准备就绪|'
    r'正在分析|请稍候|0\s*/\s*0|\bNaN\b|\bundefined\b|\bTODO\b|\bTBD\b|已复制到剪贴板)'
)

UI_INSTRUCTION_RE = re.compile(
    r'((?:点击|拖动|拖拽|滑动)(?:上方|下方|按钮|这里|此处|页面|滑块|滑杆)|点击[「“]|输入你的|选择文件|'
    r'上传照片|上传头像|拖到此处|开始模拟|开始生成|开始检测|运行\s*\d*\s*次?模拟|'
    r'提交成绩|再来一局|查看详情|复制结果|分享结果|返回首页|按下获得|看看页面|'
    r'这张图|下图对比|上图|下方图表|建议先在上方)'
)

FUNCTION_Q_RE = re.compile(
    r'(能做什么|是做什么|用来做什么|有什么作用|演示了什么|展示的是什么|能做出什么|可以写什么|'
    r'有哪些[^？?]{0,8}方式|解决的是什么问题|整理成哪些内容|测试的是什么能力|适合用来做什么|需要哪些参数)'
)

META_ANSWER_RE = re.compile(
    r'(这个(?:演示|实验|计算器|模拟器|页面|工具)|该(?:演示|实验|计算器|模拟器|页面|工具)|'
    r'本(?:页面|演示|实验|工具)|页面(?:用|把|会)|(?:计算器|模拟器)会|结果会拆分展示|'
    r'并给出计算公式与步骤|用来展示|用于展示|可以对比|直观展示|直观看到|展示如何|'
    r'并对比|同一场景.*分别|用同一份.*分别|对比它们|结果会拆分展示)'
)

WHY_CUE_RE = re.compile(
    r'(因为|由于|原因|导致|取决于|源于|来自|机制|原理|是为了|才能|使得|所以|因此|'
    r'当.{0,20}时|穷举|复杂度|NP-hard|关键|本质在于|本质是|等价于|即|如果|那么|为了|'
    r'需要|却|但|而|定律|实验|研究|相当于|证明|就能|只需|而不是|基于|不能代表|无法|'
    r'加上|构成|达到|据此|反推|只记录|前提|影响|连接|贯通|得到|才|让)'
)
FORMULA_RE = re.compile(r'(=|×|÷|\^|ⁿ|\[|\]|/|\blog2|log₂|%|％|权重|占比)')
TIME_NUM_RE = re.compile(r'\d[\d,]*(?:\.\d+)?\s*(?:年|个月|月|天|小时|分钟|秒|周)')
TIME_REFUSAL_RE = re.compile(r'(无法|不一定|取决于|没有固定|不存在)')
GAP_NUM_RE = re.compile(r'\d[\d,.]*\s*(?:倍|万|亿|元|%|％|小时|年|个)')
COMPARE_CUE_RE = re.compile(
    r'(区别|不同|差异|而|但|却|相比|分别|前者|后者|适合|取决于|更|相反|'
    r'可读|二进制|文本|帧头|开销|推送|轮询|则|优先|小于|大于|[<>]|条件|两种|另一)'
)


def extract_visible_pairs(html_text):
    """提取页面全部可见问答对（不只第一对）。"""
    qs = [html.unescape(x).strip() for x in re.findall(
        r'<span class="geo-qa-q">(.*?)</span>', html_text, re.DOTALL)]
    ans = [html.unescape(x).strip() for x in re.findall(
        r'<span class="geo-qa-a">(.*?)</span>', html_text, re.DOTALL)]
    return qs, ans


def check_qa_quality(q, a, description):
    """对单条问答做质量断言，返回问题描述列表。"""
    msgs = []
    if not isinstance(q, str) or not q.strip():
        msgs.append('问题为空')
        return msgs
    if not isinstance(a, str) or not a.strip():
        msgs.append('答案为空')
        return msgs
    q = q.strip()
    a = a.strip()
    if not q.endswith(('？', '?')):
        msgs.append(f'问题未以问号结尾：{q}')
    if len(q) < 5 or len(q) > 78:
        msgs.append(f'问题长度异常（{len(q)}）：{q}')
    if '核心结论是什么' in q:
        msgs.append(f'问答使用了通用模板问句：{q}')
    if description and a == description.strip():
        msgs.append('问答答案与 meta description 逐字相同')
    if HIDDEN_UI_RE.search(a):
        msgs.append(f'答案含隐藏 UI / 弹窗文案：{HIDDEN_UI_RE.search(a).group(0)!r}')
    if PLACEHOLDER_RESIDUE_RE.search(a):
        msgs.append(f'答案含占位符/图表标签残留：{PLACEHOLDER_RESIDUE_RE.search(a).group(0)!r}')
    if UI_INSTRUCTION_RE.search(a):
        msgs.append(f'答案含按钮/操作说明文案残留：{UI_INSTRUCTION_RE.search(a).group(0)!r}')

    # 截断 / 残句断言：必须按完整句收尾
    if not TERMINAL_PUNCT_RE.search(a):
        msgs.append(f'答案未以完整句末标点收尾：{a[-16:]!r}')
    if TRUNC_END_RE.search(a):
        msgs.append(f'答案结尾为截断标点：{a[-16:]!r}')
    sents = [m.group(0).strip() for m in re.finditer(r'.+?(?:[。！？!?]+[」』”’）)]*|$)', a) if m.group(0).strip()]
    if sents:
        last = sents[-1]
        core = re.sub(r'[^\u4e00-\u9fffA-Za-z0-9]', '', last)
        if len(core) < 6:
            msgs.append(f'答案结尾疑似残句（尾句过短：{last!r}）')

    # 问答相关性 / 反「问原因答功能介绍」断言
    if not FUNCTION_Q_RE.search(q):
        if META_ANSWER_RE.search(a):
            msgs.append(f'非功能问句的答案仍是演示/工具介绍：{META_ANSWER_RE.search(a).group(0)!r}')
    if re.search(r'(为什么|为何|原因)', q):
        if not WHY_CUE_RE.search(a):
            msgs.append('问原因但答案缺少因果/机制结论')
    if re.search(r'(怎么算|如何算|怎么计算|如何计算|算出来的)', q):
        if not FORMULA_RE.search(a):
            msgs.append('问计算但答案未给出公式/算式')
    if re.search(r'(多久|多长时间|几年|多少年|多少小时|多少时间)', q):
        if not (TIME_NUM_RE.search(a) or TIME_REFUSAL_RE.search(a)):
            msgs.append('问时长但答案未给出数值结论')
    if re.search(r'(差距.{0,3}多大|差多少|相差|差几倍)', q) and not re.search(r'(为什么|为何|原因)', q):
        if not GAP_NUM_RE.search(a):
            msgs.append('问差距但答案未给出数值结论')
    if re.search(r'(区别|差别|差异|对比|vs\.?|VS\.?)', q, re.IGNORECASE):
        if not COMPARE_CUE_RE.search(a):
            msgs.append('问区别但答案未给出对比性结论')
    return msgs


def derive_slug(href):
    path = href.strip('/')
    if path.startswith('pages/'):
        path = path[len('pages/'):]
    if path.endswith('/index.html'):
        path = path[:-len('/index.html')]
    if path.endswith('.html'):
        path = path[:-len('.html')]
    return path.strip('/')


def cover_url_for(slug):
    return COVER_BASE + slug.replace('/', '-') + '.webp'


def display_title(title):
    return re.sub(r'\s*\|\s*' + re.escape(SITE_NAME) + r'\s*$', '', title).strip() or title


def parse_attr(tag, attr):
    m = re.search(
        r'\b' + re.escape(attr) + r'\s*=\s*(?:"([^"]*)"|\'([^\']*)\'|([^\s>]+))',
        tag,
        re.IGNORECASE,
    )
    if not m:
        return None
    value = m.group(1)
    if value is None:
        value = m.group(2)
    if value is None:
        value = m.group(3)
    return html.unescape(value)


def head_slice(html_text):
    m = re.search(r'<head\b[^>]*>.*?</head\s*>', html_text, re.IGNORECASE | re.DOTALL)
    return m.group(0) if m else ''


def load_records(site_root):
    with open(os.path.join(site_root, 'data', 'demos.json'), 'r', encoding='utf-8') as f:
        data = json.load(f)
    records = []
    missing = []
    for cat in data.get('categories', []):
        for demo in cat.get('demos', []):
            href = demo['href'].strip().lstrip('/')
            if href.endswith('.html'):
                rel = href
            elif href.endswith('/'):
                rel = href + 'index.html'
            else:
                rel = href + '.html'
            file_path = os.path.join(site_root, rel)
            if not os.path.isfile(file_path):
                missing.append(demo['href'].strip().lstrip('/'))
                continue
            with open(file_path, 'r', encoding='utf-8') as f:
                html_text = f.read()
            records.append({
                'href': href,
                'rel': rel,
                'slug': derive_slug(demo['href']),
                'file_path': file_path,
                'html': html_text,
            })
    return records, missing


def extract_visible_span(html_text, cls):
    m = re.search(
        r'<span class="' + re.escape(cls) + r'">(.*?)</span>',
        html_text,
        re.DOTALL,
    )
    if not m:
        return None
    return html.unescape(m.group(1)).strip()


def main():
    site_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    records, missing = load_records(site_root)

    whitelisted_missing = sorted(h for h in missing if h in MISSING_WHITELIST)
    unexpected_missing = sorted(h for h in missing if h not in MISSING_WHITELIST)

    errors = []
    if unexpected_missing:
        print('❌ 以下 demos.json 条目的页面不存在，且不在缺失白名单中：')
        for href in unexpected_missing:
            print(f'  - {href}')
        print(f'白名单缺失条目：{", ".join(whitelisted_missing) if whitelisted_missing else "无"}')
        return 1

    passed_pages = 0
    title_map = {}
    desc_map = {}
    url_map = {}
    image_map = {}

    stats = {
        'title': 0,
        'description': 0,
        'og': 0,
        'ld_json': 0,
        'summary': 0,
    }
    qa_generic_q = 0
    qa_desc_equal = 0

    def err(rel, message):
        errors.append(f'{rel}: {message}')

    for rec in records:
        rel = rec['rel']
        html_text = rec['html']
        head = head_slice(html_text)
        page_error_start = len(errors)

        # title
        m_title = re.search(r'<title\b[^>]*>(.*?)</title\s*>', head, re.IGNORECASE | re.DOTALL)
        title = html.unescape(re.sub(r'<[^>]+>', '', m_title.group(1))).strip() if m_title else ''
        if not title:
            err(rel, '缺少非空 <title>')
        else:
            stats['title'] += 1
            title_map.setdefault(title, []).append(rel)

        # meta description
        descs = []
        for tag in re.findall(r'<meta\b[^>]*>', head, re.IGNORECASE):
            if (parse_attr(tag, 'name') or '').lower() == 'description':
                descs.append((parse_attr(tag, 'content') or '').strip())
        if len(descs) != 1 or not descs[0]:
            err(rel, f'meta description 应恰好 1 个且非空，实际 {len(descs)} 个')
            description = descs[0] if descs else ''
        else:
            description = descs[0]
            stats['description'] += 1
            desc_map.setdefault(description, []).append(rel)

        # OG / Twitter meta
        og = {}
        og_counts = {}
        for tag in re.findall(r'<meta\b[^>]*>', head, re.IGNORECASE):
            prop = (parse_attr(tag, 'property') or '').lower()
            name = (parse_attr(tag, 'name') or '').lower()
            if prop.startswith('og:'):
                val = (parse_attr(tag, 'content') or '').strip()
                og.setdefault(prop, val)
                og_counts[prop] = og_counts.get(prop, 0) + 1
            elif name.startswith('twitter:'):
                og_counts[name] = og_counts.get(name, 0) + 1
        missing_og = [key for key in REQUIRED_OG if key not in og]
        if missing_og:
            err(rel, f'缺少 OG 标签：{", ".join(missing_og)}')
        if any(count != 1 for count in og_counts.values()):
            dup = [k for k, c in og_counts.items() if c != 1]
            err(rel, f'OG/Twitter 标签重复：{", ".join(dup)}')
        expected_url = BASE_URL + '/' + rec['href']
        expected_cover = cover_url_for(rec['slug'])
        if og:
            if og.get('og:url') != expected_url:
                err(rel, f'og:url 应为 {expected_url}，实际 {og.get("og:url")}')
            if og.get('og:image') != expected_cover:
                err(rel, f'og:image 应为 {expected_cover}，实际 {og.get("og:image")}')
            if og.get('og:title') != display_title(title):
                err(rel, 'og:title 与 <title>（去站点后缀）不一致')
            if og.get('og:description') != description:
                err(rel, 'og:description 与 meta description 不一致')
            if og.get('og:site_name') != SITE_NAME:
                err(rel, f'og:site_name 应为 {SITE_NAME}')
            if og.get('og:locale') != LOCALE:
                err(rel, f'og:locale 应为 {LOCALE}')
            if not og.get('og:type'):
                err(rel, 'og:type 为空')
        if not missing_og and not any(count != 1 for count in og_counts.values()):
            stats['og'] += 1
        if expected_url:
            url_map.setdefault(expected_url, []).append(rel)
        if expected_cover:
            image_map.setdefault(expected_cover, []).append(rel)

        # 标记次数（幂等）
        if head.count(f'<!-- {META_START} -->') != 1 or head.count(f'<!-- {META_END} -->') != 1:
            err(rel, 'head 注入标记应恰好 1 组')
        if html_text.count(f'<!-- {SUMMARY_START} -->') != 1 or html_text.count(f'<!-- {SUMMARY_END} -->') != 1:
            err(rel, '问答摘要注入标记应恰好 1 组')

        # JSON-LD
        ld_blocks = re.findall(
            r'<script\b[^>]*type=["\']application/ld\+json["\'][^>]*>(.*?)</script\s*>',
            head,
            re.IGNORECASE | re.DOTALL,
        )
        if len(ld_blocks) != 1:
            err(rel, f'JSON-LD 应恰好 1 个，实际 {len(ld_blocks)} 个')
        else:
            try:
                ld = json.loads(ld_blocks[0])
            except Exception as exc:
                err(rel, f'JSON-LD 解析失败：{exc}')
                ld = None
            if isinstance(ld, dict):
                graph = ld.get('@graph') if isinstance(ld.get('@graph'), list) else [ld]
                by_type = {}
                for node in graph:
                    if isinstance(node, dict) and isinstance(node.get('@type'), str):
                        by_type[node['@type']] = node
                app = by_type.get('WebApplication')
                faq = by_type.get('FAQPage')
                if not app:
                    err(rel, 'JSON-LD 缺少 WebApplication')
                else:
                    if app.get('name') != display_title(title):
                        err(rel, 'JSON-LD WebApplication.name 与标题不一致')
                    if app.get('description') != description:
                        err(rel, 'JSON-LD WebApplication.description 与 meta description 不一致')
                    if app.get('url') != expected_url:
                        err(rel, 'JSON-LD WebApplication.url 不一致')
                    if app.get('image') != expected_cover:
                        err(rel, 'JSON-LD WebApplication.image 与封面不一致')
                    if app.get('inLanguage') != LANG:
                        err(rel, f'JSON-LD inLanguage 应为 {LANG}')
                    if app.get('applicationCategory') != 'EducationalApplication':
                        err(rel, 'JSON-LD applicationCategory 异常')
                    if not isinstance(app.get('isPartOf'), dict) or app['isPartOf'].get('name') != SITE_NAME:
                        err(rel, 'JSON-LD isPartOf 异常')
                if not faq:
                    err(rel, 'JSON-LD 缺少 FAQPage')
                else:
                    entities = faq.get('mainEntity')
                    if not isinstance(entities, list) or not entities:
                        err(rel, 'JSON-LD FAQPage.mainEntity 为空')
                    else:
                        visible_qs, visible_as = extract_visible_pairs(html_text)
                        if not visible_qs or not visible_as or len(visible_qs) != len(visible_as):
                            err(rel, '可见问答摘要缺少成对的问/答文本')
                        elif len(visible_qs) != len(entities):
                            err(rel, f'FAQPage.mainEntity 数量({len(entities)})与可见问答对({len(visible_qs)})不一致')
                        for idx, q_node in enumerate(entities):
                            q_name = q_node.get('name') if isinstance(q_node, dict) else None
                            q_type = q_node.get('@type') if isinstance(q_node, dict) else None
                            ans = q_node.get('acceptedAnswer') if isinstance(q_node, dict) else None
                            a_text = ans.get('text') if isinstance(ans, dict) else None
                            a_type = ans.get('@type') if isinstance(ans, dict) else None
                            if q_type != 'Question':
                                err(rel, f'FAQPage.mainEntity[{idx}] @type 应为 Question')
                            if not isinstance(ans, dict) or a_type != 'Answer':
                                err(rel, f'FAQPage.mainEntity[{idx}] acceptedAnswer 应为 Answer')
                            if idx < len(visible_qs):
                                if q_name != visible_qs[idx]:
                                    err(rel, f'FAQPage.mainEntity[{idx}] 问题与可见问答不一致')
                                if a_text != visible_as[idx]:
                                    err(rel, f'FAQPage.mainEntity[{idx}] 答案与可见问答不一致')
                            if not q_name or not a_text:
                                err(rel, f'FAQPage.mainEntity[{idx}] 问题或答案为空')
                            if isinstance(q_name, str) and '核心结论是什么' in q_name:
                                qa_generic_q += 1
                            if isinstance(a_text, str) and description and a_text.strip() == description.strip():
                                qa_desc_equal += 1
                            for quality_msg in check_qa_quality(q_name or '', a_text or '', description):
                                err(rel, f'FAQPage.mainEntity[{idx}] {quality_msg}')
                if not any(e.startswith(rel + ': JSON-LD') for e in errors):
                    stats['ld_json'] += 1
            elif ld is not None:
                err(rel, 'JSON-LD 顶层不是对象')

        # 可见摘要区块与隐藏检查
        summary_m = re.search(
            r'<!--\s*' + re.escape(SUMMARY_START) + r'\s*-->(.*?)<!--\s*' + re.escape(SUMMARY_END) + r'\s*-->',
            html_text,
            re.DOTALL,
        )
        if not summary_m:
            err(rel, '缺少可见问答摘要区块')
        else:
            block = summary_m.group(1)
            if not re.search(r'<section\b', block, re.IGNORECASE):
                err(rel, '问答摘要不是可见 <section>')
            if not re.search(r'aria-label="问答摘要"', block):
                err(rel, '问答摘要缺少 aria-label')
            hidden_patterns = [
                r'display\s*:\s*none',
                r'visibility\s*:\s*hidden',
                r'aria-hidden\s*=\s*["\']true["\']',
                r'\bhidden\b',
                r'opacity\s*:\s*0(?:\D|$)',
                r'font-size\s*:\s*0',
                r'text-indent\s*:\s*-\d{3,}',
                r'clip\s*:',
                r'position\s*:\s*absolute[^;]*left\s*:\s*-\d{3,}',
            ]
            if any(re.search(pat, block, re.IGNORECASE) for pat in hidden_patterns):
                err(rel, '问答摘要疑似包含隐藏文本样式')
            block_qs, block_as = extract_visible_pairs(block)
            if not block_qs or not block_as or len(block_qs) != len(block_as):
                err(rel, '问答摘要问/答为空或不成对')
            else:
                for idx, (vq, va) in enumerate(zip(block_qs, block_as)):
                    for quality_msg in check_qa_quality(vq, va, description):
                        msg = f'可见问答[{idx}] {quality_msg}'
                        if msg not in errors:
                            err(rel, msg)
                stats['summary'] += 1

        if len(errors) == page_error_start:
            passed_pages += 1

    # 唯一性
    for label, mapping in [
        ('title', title_map),
        ('description', desc_map),
        ('og:url', url_map),
        ('og:image', image_map),
    ]:
        dupes = {k: v for k, v in mapping.items() if len(v) > 1}
        if dupes:
            for key, files in dupes.items():
                errors.append(f'重复 {label}: {key!r} -> {", ".join(files)}')

    total = len(records)
    total_entries = total + len(missing)
    print(f'demo 页（存在）：{total}；demos.json 总条目：{total_entries}')
    print(f'ℹ 缺失页面白名单 {len(whitelisted_missing)} 个（demos.json 有记录但文件不存在，未纳入覆盖）：{", ".join(whitelisted_missing) if whitelisted_missing else "无"}')
    if missing and len(whitelisted_missing) < len(missing):
        print(f'ℹ 其他缺失：{", ".join(sorted(set(missing) - set(whitelisted_missing)))}')
    pct_present = (passed_pages / total * 100) if total else 0
    pct_all = (passed_pages / total_entries * 100) if total_entries else 0
    print(f'覆盖率（存在页）：{passed_pages}/{total} ({pct_present:.1f}%)；覆盖率（全部条目）：{passed_pages}/{total_entries} ({pct_all:.1f}%)')
    for key, label in [
        ('title', '唯一 title'),
        ('description', '唯一 description'),
        ('og', '完整 OG 标签'),
        ('ld_json', '有效 JSON-LD'),
        ('summary', '可见问答摘要'),
    ]:
        count = stats[key]
        pct = (count / total * 100) if total else 0
        print(f'  {label}: {count}/{total} ({pct:.1f}%)')
    print(f'  通用模板问句: {qa_generic_q} 个（断言为 0）')
    print(f'  答案与 description 逐字相同: {qa_desc_equal} 个（断言为 0）')
    if total:
        pct = passed_pages / total * 100
        print(f'  总覆盖率（5 项同时通过）: {passed_pages}/{total} ({pct:.1f}%)')
    if errors:
        print(f'\n❌ 校验失败，共 {len(errors)} 项：')
        for e in errors[:80]:
            print('  - ' + e)
        if len(errors) > 80:
            print(f'  ... 其余 {len(errors) - 80} 项省略')
        return 1

    # 逐页覆盖率断言（所有存在页面必须同时通过 5 项，错误列表为空即代表全部通过）
    for key, count in stats.items():
        if count != total:
            print(f'\n❌ 覆盖率不足：{key} = {count}/{total}')
            return 2
    print(f'\n✅ 校验通过：存在页 {total}/{total}（100%），全部条目 {total}/{total_entries}'
          f'（{pct_all:.1f}%）；title / description / og:url / og:image 全部唯一，'
          f'问答质量断言通过，问答与 FAQPage 一致。')
    return 0


if __name__ == '__main__':
    sys.exit(main())
