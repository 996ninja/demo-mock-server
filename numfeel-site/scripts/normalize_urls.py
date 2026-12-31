#!/usr/bin/env python3
"""
normalize_urls.py — 批量统一 numfeel-site 的 canonical / 内链 URL（幂等，可重复运行）。

Cloudflare Pages 的静态路由规则（官方 Serving Pages 文档）：
  - /foo.html       会被 308 重定向到 /foo（无扩展名、无尾斜杠）
  - /foo/index.html 会被 308 重定向到 /foo/（目录页面保留尾斜杠）
  - /               对应 index.html

因此站点统一规范 URL 形态为：
  - 首页：            https://numfeel.996.ninja/
  - 单文件 demo 页：  https://numfeel.996.ninja/pages/<slug>
  - 目录型 demo 页：  https://numfeel.996.ninja/pages/<slug>/

脚本做三件事：
  1. 将 data/demos.json 中的 href 规范化为站内路径（去掉 .html）
  2. 为所有 HTML 页面写入/修正 <link rel="canonical">
  3. 将 HTML 里的站内静态链接（<a href>）统一到规范 URL（去掉 index.html / .html）

用法：python3 scripts/normalize_urls.py
"""

import json
import os
import posixpath
import re
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent.parent
BASE_URL = 'https://numfeel.996.ninja'
BASE_HOST = 'numfeel.996.ninja'
DEMOS_JSON = ROOT / 'data' / 'demos.json'
PAGES_DIR = ROOT / 'pages'

CANONICAL_RE = re.compile(r'<link\b[^>]*\brel=["\']canonical["\'][^>]*>', re.I)
A_TAG_RE = re.compile(r'<a\b[^>]*>', re.I)
HREF_RE = re.compile(r'(\bhref\s*=\s*)(["\'])(.*?)\2', re.I)


def canonical_href(href):
    """把 demos.json 里的站内 href 规范成无 .html 的写法。"""
    value = href.strip()
    if value.endswith('/index.html'):
        return value[:-len('index.html')]
    if value.endswith('.html'):
        return value[:-5]
    return value


def canonical_path_for_file(rel_posix):
    """文件相对仓库根的 POSIX 路径 -> 规范站内路径（以 / 开头）。"""
    if rel_posix == '404.html':
        return '/'
    if rel_posix == 'index.html':
        return '/'
    if rel_posix.endswith('/index.html'):
        return '/' + rel_posix[:-len('index.html')]
    if rel_posix.endswith('.html'):
        return '/' + rel_posix[:-5]
    raise ValueError('not an html path: ' + rel_posix)


def canonical_url_for_file(rel_posix):
    return BASE_URL + canonical_path_for_file(rel_posix)


def normalize_demos_json():
    raw = DEMOS_JSON.read_text(encoding='utf-8')
    changed = 0

    def repl(match):
        nonlocal changed
        old = match.group(2)
        new = canonical_href(old)
        if new != old:
            changed += 1
        return match.group(1) + new + match.group(3)

    updated = re.sub(r'("href"\s*:\s*")([^"]+)(")', repl, raw)
    # 保持合法 JSON，防止正则误伤
    json.loads(updated)
    if updated != raw:
        DEMOS_JSON.write_text(updated, encoding='utf-8')
    print(f'✓ demos.json：{changed} 个 href 规范化为无 .html 形态')


def inject_canonical(rel_posix, html):
    """写入或修正页面 canonical；返回 (新 HTML, 状态)。"""
    # iq-matrix-test.html 是旧路径重定向页，canonical 指向目录页，保留现状
    if rel_posix == 'pages/iq-matrix-test.html':
        existing = CANONICAL_RE.findall(html)
        if existing:
            return html, 'kept'

    url = canonical_url_for_file(rel_posix)
    matches = CANONICAL_RE.findall(html)

    if matches:
        first = matches[0]
        if re.search(r'\bhref\s*=\s*(["\']).*?\1', first, re.I):
            new_first = re.sub(
                r'(\bhref\s*=\s*)(["\']).*?\2',
                lambda m: m.group(1) + '"' + url + '"',
                first,
                count=1,
                flags=re.I,
            )
        else:
            new_first = first[:-1] + f' href="{url}">'
        updated = html.replace(first, new_first, 1)
        for extra in matches[1:]:
            updated = updated.replace(extra, '', 1)
        if updated != html:
            return updated, 'updated'
        return html, 'kept'

    tag = f'  <link rel="canonical" href="{url}">\n'
    m = re.search(r'(?m)^([ \t]*)<title\b', html)
    if m:
        indent = m.group(1)
        insert_at = m.start()
        return html[:insert_at] + f'{indent}<link rel="canonical" href="{url}">\n' + html[insert_at:], 'added'
    if '</head>' in html:
        return html.replace('</head>', tag + '</head>', 1), 'added'
    return html, 'skipped'


def parse_same_site_absolute(value):
    """同站 http(s) 绝对 URL -> (path, suffix)；外站或其它 scheme 返回 None。"""
    if not re.match(r'^[a-zA-Z][a-zA-Z0-9+.-]*:', value):
        return None
    parts = urlsplit(value)
    if parts.scheme.lower() not in ('http', 'https'):
        return None
    if parts.netloc.lower() != BASE_HOST:
        return None
    path_part = parts.path or '/'
    suffix = ''
    if parts.query:
        suffix += '?' + parts.query
    if parts.fragment:
        suffix += '#' + parts.fragment
    return path_part, suffix


def resolve_internal_target(rel_posix, href):
    """把 HTML 里的站内链接解析到实际文件与规范路径；解析不了/不存在返回 None。"""
    value = href.strip()
    if not value or value.startswith(('#', '//', 'mailto:', 'javascript:', 'data:')):
        return None
    if re.match(r'^[a-zA-Z][a-zA-Z0-9+.-]*:', value):
        same_site = parse_same_site_absolute(value)
        if same_site is None:
            return None
        path_part, suffix = same_site
    else:
        m = re.match(r'^([^?#]*)(.*)$', value)
        path_part, suffix = m.group(1), m.group(2)
    if not path_part:
        return None
    if path_part.startswith('/'):
        target = posixpath.normpath(path_part)
        if target == '.':
            target = ''
        target = target.lstrip('/')
        if path_part.endswith('/') and target:
            target += '/'
    else:
        base_dir = posixpath.dirname(rel_posix)
        joined = posixpath.normpath(posixpath.join(base_dir, path_part))
        if joined.startswith('..'):
            return None
        target = joined
        if target == '.':
            target = ''
        if path_part.endswith('/') and target:
            target += '/'

    # 只处理页面链接；静态资源（css/js/图片等）保持不动
    candidates = []
    if target == '':
        file_path = 'index.html'
    elif target.endswith('/'):
        file_path = target + 'index.html'
    elif target.endswith('.html'):
        file_path = target
    else:
        # 无扩展名的 clean URL 或目录
        if (ROOT / (target + '.html')).is_file():
            file_path = target + '.html'
        elif (ROOT / target / 'index.html').is_file():
            file_path = target + '/index.html'
        elif (ROOT / target).is_file():
            return None
        else:
            return None
    full = ROOT / file_path
    if not full.is_file() or not file_path.endswith('.html'):
        return None
    return canonical_path_for_file(file_path) + suffix


def normalize_anchor_links(rel_posix, html):
    changed = 0

    def repl_tag(match):
        nonlocal changed
        tag = match.group(0)

        def repl_href(hm):
            nonlocal changed
            original = hm.group(3)
            new = resolve_internal_target(rel_posix, original)
            if new is None or new == original:
                return hm.group(0)
            changed += 1
            return hm.group(1) + hm.group(2) + new + hm.group(2)

        return HREF_RE.sub(repl_href, tag, count=1)

    updated = A_TAG_RE.sub(repl_tag, html)
    return updated, changed


def main():
    normalize_demos_json()

    html_files = []
    for path in sorted(ROOT.rglob('*.html')):
        rel = path.relative_to(ROOT).as_posix()
        if rel.startswith('.git/') or '/node_modules/' in rel:
            continue
        html_files.append((path, rel))

    added = updated = kept = 0
    links_changed = 0
    for path, rel in html_files:
        html = path.read_text(encoding='utf-8')
        original = html
        html, status = inject_canonical(rel, html)
        html, changed = normalize_anchor_links(rel, html)
        links_changed += changed
        if status == 'added':
            added += 1
        elif status == 'updated':
            updated += 1
        else:
            kept += 1
        if html != original:
            path.write_text(html, encoding='utf-8')

    print(f'✓ canonical：新增 {added} 页，修正 {updated} 页，保持 {kept} 页')
    print(f'✓ 站内 <a href> 规范化：{links_changed} 处')
    print('完成。')


if __name__ == '__main__':
    main()
