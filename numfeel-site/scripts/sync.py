#!/usr/bin/env python3
"""
sync.py — 从 data/demos.json 同步生成：
  1. sitemap.xml
  2. README.md 演示列表
  3. index.html 首页内联卡片数据（#demos-data）与数量相关标题/meta
  4. 为 pages/ 下的 HTML（含子目录 index.html）注入 meta description（如果还没有）

用法：python3 scripts/sync.py
"""

import json, re, os
from datetime import date

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEMOS_JSON  = os.path.join(ROOT, 'data', 'demos.json')
SITEMAP     = os.path.join(ROOT, 'sitemap.xml')
README      = os.path.join(ROOT, 'README.md')
INDEX       = os.path.join(ROOT, 'index.html')
PAGES_DIR   = os.path.join(ROOT, 'pages')
BASE_URL    = 'https://numfeel.996.ninja'
TODAY       = date.today().isoformat()

CATEGORY_EMOJI = {
    'probability':  '🎲',
    'gambling':     '🃏',
    'finance':      '💰',
    'game-theory':  '♟️',
    'math':         '📐',
    'psychology':   '🧠',
    'fun':          '✨',
    'tech':         '💻',
}

def canonical_href(href):
    """站内 href 规范形态：去掉 .html，目录页保留尾斜杠。"""
    value = href.strip()
    if value.endswith('/index.html'):
        return value[:-len('index.html')]
    if value.endswith('.html'):
        return value[:-5]
    return value


def href_to_file(href):
    """规范 href -> 相对站点根的实际 HTML 文件路径。"""
    value = canonical_href(href).strip('/')
    if not value:
        return 'index.html'
    if canonical_href(href).endswith('/'):
        return value + '/index.html'
    return value + '.html'


# 读取数据前先把 data/demos.json 里的 href 规范化（可重复运行）
with open(DEMOS_JSON, 'r', encoding='utf-8') as f:
    _raw = f.read()
_demo_re = re.compile(r'("href"\s*:\s*")([^"]+)(")')
_new_raw = _demo_re.sub(lambda m: m.group(1) + canonical_href(m.group(2)) + m.group(3), _raw)
if _new_raw != _raw:
    with open(DEMOS_JSON, 'w', encoding='utf-8') as f:
        f.write(_new_raw)
    print('✓ data/demos.json：href 已规范化为无 .html 形态')

with open(DEMOS_JSON, 'r', encoding='utf-8') as f:
    data = json.load(f)

categories = data['categories']

# 收集所有 demo 条目（href → desc）
all_demos = []
for cat in categories:
    for demo in cat.get('demos', []):
        all_demos.append({
            'href':  demo['href'],          # e.g. pages/xxx.html
            'title': demo['title'],
            'desc':  demo['desc'],
            'cat':   cat['id'],
            'cat_name': cat['name'],
        })

# ── 1. 生成 sitemap.xml ───────────────────────────────────
urls = [f"""  <url>
    <loc>{BASE_URL}/</loc>
    <lastmod>{TODAY}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>1.0</priority>
  </url>"""]

missing_files = []
sitemap_demos = 0
seen_hrefs = set()
for demo in sorted(all_demos, key=lambda d: d['href']):
    file_rel = href_to_file(demo['href'])
    if not os.path.isfile(os.path.join(ROOT, file_rel)):
        missing_files.append((demo['href'], file_rel))
        continue  # sitemap 只收实际存在的页面，避免 404
    if demo['href'] in seen_hrefs:
        continue
    seen_hrefs.add(demo['href'])
    loc = f"{BASE_URL}/{demo['href']}"
    urls.append(f"""  <url>
    <loc>{loc}</loc>
    <lastmod>{TODAY}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.8</priority>
  </url>""")
    sitemap_demos += 1

sitemap_content = '<?xml version="1.0" encoding="UTF-8"?>\n'
sitemap_content += '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
sitemap_content += '\n'.join(urls) + '\n'
sitemap_content += '</urlset>\n'

with open(SITEMAP, 'w', encoding='utf-8') as f:
    f.write(sitemap_content)

print(f'✓ sitemap.xml 已更新，共 {sitemap_demos+1} 条 URL')
if missing_files:
    print(f'⚠ 跳过 {len(missing_files)} 个实际页面不存在的 demo（不写入 sitemap）：')
    for href, file_rel in missing_files:
        print(f'  - {href} (缺 {file_rel})')

# ── 2. 更新 README.md 演示列表 ────────────────────────────
readme_section = '## 📋 演示列表\n\n'
for cat in categories:
    emoji = CATEGORY_EMOJI.get(cat['id'], '📌')
    readme_section += f"### {emoji} {cat['name']}\n"
    for demo in cat.get('demos', []):
        url = f"{BASE_URL}/{demo['href']}"
        # 去掉 desc 里的中文引号，截断到 40 字
        short_desc = demo['desc'].replace('「', '').replace('」', '')
        if len(short_desc) > 40:
            short_desc = short_desc[:40] + '...'
        readme_section += f"- [{demo['title']}]({url}) - {short_desc}\n"
    readme_section += '\n'

with open(README, 'r', encoding='utf-8') as f:
    readme = f.read()

# 替换 ## 📋 演示列表 到下一个 ## 之间的内容
new_readme = re.sub(
    r'## 📋 演示列表\n.*?(?=\n## )',
    readme_section.rstrip(),
    readme,
    flags=re.DOTALL
)

with open(README, 'w', encoding='utf-8') as f:
    f.write(new_readme)

print(f'✓ README.md 演示列表已更新，共 {len(all_demos)} 个 demo')

# ── 3. 同步 index.html 首页内联数据与数量相关 SEO 标签 ────
# 首页改版后只保留 #demos-data 这一块由 sync.py 维护：新增 demo 跑一次脚本，
# 首页抽卡/目录/计数自动读到最新数据，不会冲掉首页结构。
index_total = len(all_demos)
index_cat_count = len(categories)
index_title = f"数字直觉 · {index_total} 个能亲手玩的概率与直觉实验"
index_desc = (
    f"数字直觉收录 {index_total} 个能亲手玩的交互实验，覆盖"
    + "、".join(cat['name'] for cat in categories)
    + "。抽一张卡，5 秒上手验证反直觉。"
)

def sync_index_html():
    if not os.path.exists(INDEX):
        return
    with open(INDEX, 'r', encoding='utf-8') as f:
        html = f.read()
    original = html

    inline_json = json.dumps(data, ensure_ascii=False, separators=(',', ':'))
    # JSON 放在 <script type="application/json"> 中，转义 </ 防止提前闭合标签
    inline_json = inline_json.replace('</', '<\\/')
    new_block = (
        '<!-- DEMOS_DATA_START -->\n'
        '  <script id="demos-data" type="application/json">\n'
        + inline_json + '\n'
        '  </script>\n'
        '  <!-- DEMOS_DATA_END -->'
    )
    html, replaced = re.subn(
        r'<!-- DEMOS_DATA_START -->.*?<!-- DEMOS_DATA_END -->',
        lambda _m: new_block,
        html,
        count=1,
        flags=re.DOTALL,
    )
    if replaced != 1:
        print('⚠ index.html 未找到 DEMOS_DATA 标记，跳过内联数据更新')

    def esc_attr(text):
        return text.replace('&', '&amp;').replace('"', '&quot;')

    title_attr = esc_attr(index_title)
    desc_attr = esc_attr(index_desc)
    html = re.sub(r'<title>[^<]*</title>', f'<title>{title_attr}</title>', html, count=1)
    html = re.sub(
        r'(<meta name="description" content=")[^"]*(">)',
        lambda m: m.group(1) + desc_attr + m.group(2),
        html,
        count=1,
    )
    html = re.sub(
        r'(<meta property="og:title" content=")[^"]*(">)',
        lambda m: m.group(1) + title_attr + m.group(2),
        html,
        count=1,
    )
    html = re.sub(
        r'(<meta property="og:description" content=")[^"]*(">)',
        lambda m: m.group(1) + desc_attr + m.group(2),
        html,
        count=1,
    )
    html = re.sub(
        r'(<meta property="og:url" content=")[^"]*(">)',
        lambda m: m.group(1) + BASE_URL + '/' + m.group(2),
        html,
        count=1,
    )
    html = re.sub(r'(data-demo-total>)\d+(<)', rf'\g<1>{index_total}\g<2>', html)
    html = re.sub(r'(data-category-total>)\d+(<)', rf'\g<1>{index_cat_count}\g<2>', html)
    html = re.sub(r'(全部 )\d+( 张)', rf'\g<1>{index_total}\g<2>', html)

    if html != original:
        with open(INDEX, 'w', encoding='utf-8') as f:
            f.write(html)
        print(f'✓ index.html 已同步：内联 {index_total} 张卡 · {index_cat_count} 个主题')
    else:
        print(f'✓ index.html 已是最新：{index_total} 张卡 · {index_cat_count} 个主题')

sync_index_html()

# ── 4. 为 pages/ 下的 HTML 注入 meta description ──────────
# href 使用相对于站点根目录的 POSIX 路径，目录型页面映射到 index.html。
desc_map = {}
for demo in all_demos:
    html_href = href_to_file(demo['href'])
    desc = demo['desc'].replace('「', '').replace('」', '')
    if len(desc) > 120:
        desc = desc[:120] + '...'
    desc_map[html_href] = desc

injected = 0
skipped = 0

for current_dir, _, filenames in os.walk(PAGES_DIR):
    for filename in filenames:
        if not filename.endswith('.html'):
            continue
        filepath = os.path.join(current_dir, filename)
        relative_href = os.path.relpath(filepath, ROOT).replace(os.sep, '/')
        if relative_href not in desc_map:
            continue

        with open(filepath, 'r', encoding='utf-8') as f:
            html = f.read()

        if 'name="description"' in html or "name='description'" in html:
            skipped += 1
            continue

        desc = desc_map[relative_href].replace('"', '&quot;')
        meta_tag = f'  <meta name="description" content="{desc}">\n'
        new_html = re.sub(r'(\s*<title>)', f'\n{meta_tag}\\1', html, count=1)
        if new_html != html:
            with open(filepath, 'w', encoding='utf-8') as f:
                f.write(new_html)
            injected += 1

print(f'✓ meta description：注入 {injected} 个页面，跳过 {skipped} 个（已有）')

# ── 5. 统一 canonical 与站内链接形态（幂等） ───────────────
import normalize_urls
normalize_urls.main()
print('\n全部完成。')
