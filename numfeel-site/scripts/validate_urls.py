#!/usr/bin/env python3
"""
validate_urls.py — numfeel-site URL / canonical / sitemap 校验脚本（无第三方依赖）。

断言：
  1. sitemap 每条 URL 都是 Cloudflare Pages 规范形态（无 .html / index.html、无 query/hash），
     能映射到实际存在的 HTML 文件，且没有重复 URL。
  2. sitemap 中每个页面恰好有一个 canonical，且 canonical 与该条 sitemap URL 完全一致。
  3. data/demos.json 的 href 均为规范形态、不重复且都能映射到实际页面文件；
     所有实际存在的 demo 页都在 sitemap 中。
  4. 全站 HTML 页面都有 canonical；除 404 与旧路径重定向页外，canonical 指向自身规范 URL。
  5. 静态 HTML 内没有指向 .html / index.html 的非规范站内链接。

用法：python3 scripts/validate_urls.py [--self-test]
"""

import json
import os
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent.parent
BASE_URL = 'https://numfeel.996.ninja'
BASE_HOST = 'numfeel.996.ninja'
SITEMAP = ROOT / 'sitemap.xml'
DEMOS_JSON = ROOT / 'data' / 'demos.json'

CANONICAL_RE = re.compile(
    r'<link\b(?=[^>]*\brel=["\']canonical["\'])[^>]*\bhref=["\']([^"\']+)["\'][^>]*>',
    re.I,
)
A_HREF_RE = re.compile(r'<a\b[^>]*\bhref=["\']([^"\']+)["\']', re.I)

errors = []
warnings = []


def fail(message):
    errors.append(message)


def warn(message):
    warnings.append(message)


def canonical_href(href):
    value = href.strip()
    if value.endswith('/index.html'):
        return value[:-len('index.html')]
    if value.endswith('.html'):
        return value[:-5]
    return value


def canonical_path_for_file(rel_posix):
    if rel_posix in ('index.html', '404.html'):
        return '/'
    if rel_posix.endswith('/index.html'):
        return '/' + rel_posix[:-len('index.html')]
    if rel_posix.endswith('.html'):
        return '/' + rel_posix[:-5]
    raise ValueError('not an html path: ' + rel_posix)


def path_to_file(path):
    """规范站内路径 -> 相对站点根的实际 HTML 文件；不符合规范返回 None。"""
    if path == '/':
        return 'index.html'
    if not path.startswith('/pages/'):
        return None
    if '.html' in path or path.endswith('/index.html') or '//' in path:
        return None
    rel = path.lstrip('/')
    if rel.endswith('/'):
        return rel + 'index.html'
    return rel + '.html'


def extract_canonicals(html):
    return CANONICAL_RE.findall(html)


def is_canonical_href_path(path):
    if path == '/':
        return True
    if not path.startswith('/pages/'):
        return False
    if '.html' in path or '//' in path:
        return False
    if path.endswith('/'):
        return True
    return True


def validate_sitemap():
    tree = ET.parse(SITEMAP)
    root = tree.getroot()
    ns = {'sm': 'http://www.sitemaps.org/schemas/sitemap/0.9'}
    locs = [el.text.strip() for el in root.findall('sm:url/sm:loc', ns) if el.text]
    if not locs:
        fail('sitemap.xml 为空')
        return [], {}

    seen = set()
    mapping = {}
    for loc in locs:
        if loc in seen:
            fail(f'sitemap 重复 URL：{loc}')
            continue
        seen.add(loc)
        parts = urlsplit(loc)
        if parts.scheme != 'https' or parts.netloc != BASE_HOST:
            fail(f'sitemap URL 域名非规范：{loc}')
            continue
        if parts.query or parts.fragment:
            fail(f'sitemap URL 不应带 query/fragment：{loc}')
        path = parts.path
        if not is_canonical_href_path(path):
            fail(f'sitemap URL 不是规范形态：{loc}')
            continue
        file_rel = path_to_file(path)
        if not file_rel:
            fail(f'sitemap URL 无法映射到站内页面：{loc}')
            continue
        file_path = ROOT / file_rel
        if not file_path.is_file():
            fail(f'sitemap 条目 404（缺文件）：{loc} -> {file_rel}')
            continue
        mapping[loc] = file_rel

        html = file_path.read_text(encoding='utf-8')
        canonicals = extract_canonicals(html)
        if len(canonicals) != 1:
            fail(f'页面 canonical 数量不为 1：{file_rel}（{len(canonicals)} 个）')
        elif canonicals[0] != loc:
            fail(f'canonical 与 sitemap 不一致：{file_rel} canonical={canonicals[0]} sitemap={loc}')

    if f'{BASE_URL}/' not in seen:
        fail('sitemap 缺少首页 https://numfeel.996.ninja/')
    return locs, mapping


def validate_demos(sitemap_locs):
    sitemap_set = set(sitemap_locs)
    data = json.loads(DEMOS_JSON.read_text(encoding='utf-8'))
    hrefs = []
    for cat in data['categories']:
        for demo in cat.get('demos', []):
            hrefs.append(demo['href'])

    if len(hrefs) != len(set(hrefs)):
        fail('data/demos.json 存在重复 href')

    missing = []
    existing_urls = set()
    for href in hrefs:
        if href.startswith('/'):
            fail(f'demos.json href 不应以 / 开头：{href}')
        if href.endswith('.html') or href.endswith('/index.html'):
            fail(f'demos.json href 非规范（含 .html）：{href}')
        norm = canonical_href(href)
        if norm != href:
            fail(f'demos.json href 非规范：{href} -> 应为 {norm}')
        file_rel = href + 'index.html' if href.endswith('/') else href + '.html'
        if not (ROOT / file_rel).is_file():
            missing.append(href)
            continue
        url = BASE_URL + '/' + href
        existing_urls.add(url)
        if url not in sitemap_set:
            fail(f'实际存在的 demo 页未收录 sitemap：{url}')
        html = (ROOT / file_rel).read_text(encoding='utf-8')
        canonicals = extract_canonicals(html)
        if len(canonicals) != 1 or canonicals[0] != url:
            fail(f'demo 页 canonical 错误：{file_rel} -> {canonicals}')

    if missing:
        fail(f'demos.json 有 {len(missing)} 个条目缺实际页面：' + ', '.join(sorted(missing)))

    expected = existing_urls | {f'{BASE_URL}/'}
    extra = sitemap_set - expected
    if extra:
        fail(f'sitemap 含非 demo 页面条目：{sorted(extra)}')
    absent = expected - sitemap_set
    if absent:
        fail(f'sitemap 缺少实际 demo 页面：{sorted(absent)}')


def validate_all_html_canonicals():
    canonical_owner = {}
    for path in sorted(ROOT.rglob('*.html')):
        rel = path.relative_to(ROOT).as_posix()
        if rel.startswith('.git/'):
            continue
        html = path.read_text(encoding='utf-8')
        canonicals = extract_canonicals(html)
        if len(canonicals) != 1:
            fail(f'HTML 页面 canonical 数量不为 1：{rel}（{len(canonicals)} 个）')
            continue
        canonical = canonicals[0]
        expected = BASE_URL + canonical_path_for_file(rel)
        if rel == '404.html':
            if canonical != f'{BASE_URL}/':
                fail(f'404.html canonical 应指向首页：{canonical}')
            continue
        if rel == 'pages/iq-matrix-test.html':
            if canonical != f'{BASE_URL}/pages/iq-matrix-test/':
                fail(f'iq-matrix-test.html canonical 应指向目录页：{canonical}')
            continue
        if canonical != expected:
            fail(f'页面 canonical 不是自身规范 URL：{rel} -> {canonical}（应为 {expected}）')
        if canonical in canonical_owner:
            fail(f'canonical 重复：{canonical}（{canonical_owner[canonical]} 与 {rel}）')
        canonical_owner[canonical] = rel


def link_path_for_canonical_check(href):
    """取链接的路径部分；外站/非 http(s) scheme 返回 None（跳过），同站绝对 URL 取 path。"""
    value = href.strip()
    if not value or value.startswith(('#', '//', 'mailto:', 'javascript:', 'data:')):
        return None
    if re.match(r'^[a-zA-Z][a-zA-Z0-9+.-]*:', value):
        parts = urlsplit(value)
        if parts.scheme.lower() not in ('http', 'https'):
            return None
        if parts.netloc.lower() != BASE_HOST:
            return None
        return parts.path or '/'
    return re.match(r'^([^?#]*)', value).group(1)


def is_noncanonical_internal_href(href):
    path = link_path_for_canonical_check(href)
    if path is None:
        return False
    lowered = path.lower()
    return '.html' in lowered or lowered.endswith('/index.html')


def find_noncanonical_links(html):
    bad = []
    for m in A_HREF_RE.finditer(html):
        href = m.group(1).strip()
        if is_noncanonical_internal_href(href):
            bad.append(href)
    return bad


def validate_static_links():
    bad = []
    for path in sorted(ROOT.rglob('*.html')):
        rel = path.relative_to(ROOT).as_posix()
        if rel.startswith('.git/'):
            continue
        html = path.read_text(encoding='utf-8')
        for href in find_noncanonical_links(html):
            bad.append((rel, href))
    for rel, href in bad:
        fail(f'HTML 静态内链非规范（仍含 .html）：{rel} -> {href}')


def run_self_test():
    """反例自测：确保同站绝对 .html 链接会被检出，外站链接仍被跳过。"""
    cases = [
        ('<a href="https://numfeel.996.ninja/pages/pi-birthday.html">x</a>', True, '同站绝对 .html 链接'),
        ('<a href="https://numfeel.996.ninja/pages/pi-birthday.html?x=1#y">x</a>', True, '同站绝对 .html 带 query/hash'),
        ('<a href="https://numfeel.996.ninja/pages/reed-solomon/index.html">x</a>', True, '同站绝对 index.html 链接'),
        ('<a href="https://numfeel.996.ninja/pages/pi-birthday">x</a>', False, '同站绝对规范链接'),
        ('<a href="/pages/pi-birthday.html">x</a>', True, '站内相对 .html 链接'),
        ('<a href="pages/pi-birthday.html">x</a>', True, '站内相对 .html 链接（无前导斜杠）'),
        ('<a href="https://example.com/pages/foo.html">x</a>', False, '外站 .html 链接应跳过'),
        ('<a href="https://another.ninja/pages/foo.html">x</a>', False, '其它域名 .html 链接应跳过'),
        ('<a href="mailto:test@example.com">x</a>', False, 'mailto 链接应跳过'),
    ]
    problems = []
    for html, should_find, label in cases:
        found = bool(find_noncanonical_links(html))
        if found != should_find:
            problems.append(f'{label}：期望检出={should_find}，实际={found}')
    return problems


def validate_runtime_helpers():
    header = (ROOT / 'components' / 'header.js').read_text(encoding='utf-8')
    if re.search(r"prefix\s*\+\s*['\"]index\.html['\"]", header):
        fail("components/header.js 仍拼接 prefix + 'index.html'")
    if re.search(r"prefix\s*\+\s*['\"]pages/leaderboard/['\"]", header):
        # 保留原有相对前缀写法也可以，只要指向规范目录路径
        pass


def main():
    self_test_problems = run_self_test()
    if self_test_problems:
        print('校验器自测失败：')
        for msg in self_test_problems:
            print('  ❌ ' + msg)
        sys.exit(1)
    if '--self-test' in sys.argv[1:]:
        print('✅ validate_urls.py 自测通过：同站绝对 .html 链接可被检出，外站链接仍跳过。')
        return

    locs, _ = validate_sitemap()
    validate_demos(locs)
    validate_all_html_canonicals()
    validate_static_links()
    validate_runtime_helpers()

    if warnings:
        print('警告：')
        for msg in warnings:
            print('  ⚠ ' + msg)
    if errors:
        print(f'\n校验失败：{len(errors)} 个问题')
        for msg in errors[:80]:
            print('  ❌ ' + msg)
        if len(errors) > 80:
            print(f'  ... 其余 {len(errors) - 80} 条省略')
        sys.exit(1)

    print(f'✅ URL 校验通过：sitemap {len(locs)} 条，无重复、无 404、canonical 全部一致。')


if __name__ == '__main__':
    main()
