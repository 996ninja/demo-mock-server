#!/usr/bin/env python3
"""
apply_landing_template.py — 把详情页「首屏可玩 + 结论区推荐」样板批量应用到
data/demos.json 中的全部 demo 页（幂等，可重复运行）。

做的事情：
  1. 给每个 demo 页 <body> 补上 nf-landing class（保留原有 class）；
  2. 在 <head> 注入统一的 demo-landing.css / next-demo.css / next-demo-logic.js /
     next-demo.js（已存在则归一化到同一个标记块，避免重复）；
  3. 给缺失 header.js 的 demo 页补上站内壳层脚本；
  4. 在正文容器末尾补上结论区推荐挂载点 <div data-nf-next-demo></div>
     （已有挂载点则不动）；
  5. 对首屏主交互被前置说明挡住的页面，按规则把主交互块前移到标题之后
     （由 PAGE_RULES / 自动启发式决定，保持幂等）。

只改 HTML 的壳层与承载顺序，不改 title / meta description / canonical /
OG / JSON-LD / 问答摘要，也不改各 demo 的业务脚本与样式文件。

用法：
  python3 scripts/apply_landing_template.py
  python3 scripts/apply_landing_template.py --check   # 只检查是否会产生改动
"""

from __future__ import annotations

import argparse
import html as html_lib
import json
import os
import re
import sys
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEMOS_JSON = ROOT / 'data' / 'demos.json'

ASSET_START = '<!-- NF_LANDING_ASSETS_START -->'
ASSET_END = '<!-- NF_LANDING_ASSETS_END -->'
ASSET_BLOCK_RE = re.compile(
    r'[ \t]*<!-- NF_LANDING_ASSETS_START -->.*?<!-- NF_LANDING_ASSETS_END -->[ \t]*\n?',
    re.S,
)
ANY_ASSET_RE = re.compile(
    r'[ \t]*(?:<link\b[^>]*\bhref=["\'][^"\']*components/(?:demo-landing|next-demo)\.css["\'][^>]*>|'
    r'<script\b[^>]*\bsrc=["\'][^"\']*components/demo-landing\.js["\'][^>]*>\s*</script>|'
    r'<script\b[^>]*\bsrc=["\'][^"\']*components/next-demo(?:-logic)?\.js["\'][^>]*>\s*</script>)[ \t]*\n?',
    re.I,
)
MARKER_RE = re.compile(r'<div\b[^>]*\bdata-nf-next-demo\b[^>]*>\s*</div>', re.I)
BODY_RE = re.compile(r'<body\b([^>]*)>', re.I)
HEADER_JS_RE = re.compile(r'<script\b[^>]*\bsrc=["\'][^"\']*components/header\.js["\']', re.I)
SEO_META_START = '<!-- SEO_GEO_META_START -->'

VOID_TAGS = {
    'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link',
    'meta', 'param', 'source', 'track', 'wbr',
}


def load_demo_files():
    data = json.loads(DEMOS_JSON.read_text(encoding='utf-8'))
    out = []
    for cat in data.get('categories', []):
        for demo in cat.get('demos', []):
            href = demo['href'].strip()
            if href.endswith('/'):
                rel = href + 'index.html'
            elif href.endswith('.html'):
                rel = href
            else:
                rel = href + '.html'
            out.append(rel)
    return out


def prefix_for_rel(rel_posix):
    """站点根相对前缀：pages/foo.html -> ../；pages/foo/index.html -> ../../"""
    depth = len(rel_posix.split('/')) - 1
    return '../' * depth


def ensure_body_landing(html_text):
    m = BODY_RE.search(html_text)
    if not m:
        return html_text, False
    attrs = m.group(1)
    cm = re.search(r'(\bclass\s*=\s*)(["\'])(.*?)\2', attrs, re.I)
    if cm:
        classes = cm.group(3).split()
        if 'nf-landing' in classes:
            return html_text, False
        new_classes = classes + ['nf-landing']
        new_attrs = attrs[:cm.start()] + cm.group(1) + cm.group(2) + ' '.join(new_classes) + cm.group(2) + attrs[cm.end():]
    else:
        new_attrs = attrs + ' class="nf-landing"'
    new_tag = '<body' + new_attrs + '>'
    return html_text[:m.start()] + new_tag + html_text[m.end():], True


def build_asset_block(prefix):
    serve_prefix = '' if prefix else './'
    css_base = prefix if prefix else ''
    return (
        f'  {ASSET_START}\n'
        f'  <link rel="stylesheet" href="{css_base}components/demo-landing.css">\n'
        f'  <link rel="stylesheet" href="{css_base}components/next-demo.css">\n'
        f'  <script src="{css_base}components/next-demo-logic.js" defer></script>\n'
        f'  <script src="{css_base}components/next-demo.js" defer></script>\n'
        f'  <script src="{css_base}components/demo-landing.js" defer></script>\n'
        f'  {ASSET_END}\n'
    )


def ensure_assets(html_text, prefix):
    block = build_asset_block(prefix)
    m = ASSET_BLOCK_RE.search(html_text)
    if m and m.group(0).strip() == block.strip():
        changed = False
    else:
        # 删除旧的分散资源标签 / 旧标记块，再插到统一位置
        cleaned = ASSET_BLOCK_RE.sub('', html_text)
        cleaned = ANY_ASSET_RE.sub('', cleaned)
        insert_at = cleaned.find(SEO_META_START)
        if insert_at == -1:
            insert_at = cleaned.lower().find('</head>')
        if insert_at == -1:
            return html_text, False
        # 处理插入点前的缩进：插在行首
        line_start = cleaned.rfind('\n', 0, insert_at) + 1
        before = cleaned[:line_start]
        if before and not before.endswith('\n'):
            before += '\n'
        html_new = before + block + cleaned[insert_at:]
        changed = html_new != html_text
        html_text = html_new

    if not HEADER_JS_RE.search(html_text):
        header_tag = f'  <script src="{prefix}components/header.js" defer></script>\n'
        pos = html_text.find(ASSET_START)
        if pos != -1:
            line_start = html_text.rfind('\n', 0, pos) + 1
            html_text = html_text[:line_start] + header_tag + html_text[line_start:]
            changed = True
    return html_text, changed


class _Node:
    __slots__ = ('tag', 'attrs', 'start', 'end', 'children', 'parent')

    def __init__(self, tag, attrs, start, parent):
        self.tag = tag
        self.attrs = attrs
        self.start = start
        self.end = None
        self.children = []
        self.parent = parent


class _TreeParser(HTMLParser):
    """记录元素在原始字符串中的起止偏移（只用于定位容器闭合标签）。"""

    def __init__(self, text):
        super().__init__(convert_charrefs=False)
        self.text = text
        self.line_starts = [0]
        for i, ch in enumerate(text):
            if ch == '\n':
                self.line_starts.append(i + 1)
        self.root = _Node('root', {}, 0, None)
        self.stack = [self.root]

    def _offset(self):
        line, col = self.getpos()
        return self.line_starts[line - 1] + col

    def handle_starttag(self, tag, attrs):
        start = self._offset()
        node = _Node(tag, dict(attrs), start, self.stack[-1])
        self.stack[-1].children.append(node)
        if tag not in VOID_TAGS:
            self.stack.append(node)

    def handle_startendtag(self, tag, attrs):
        start = self._offset()
        node = _Node(tag, dict(attrs), start, self.stack[-1])
        self.stack[-1].children.append(node)
        # 找到结束偏移
        end = self.text.find('>', start)
        node.end = end + 1 if end != -1 else start

    def handle_endtag(self, tag):
        pos = self._offset()
        end = self.text.find('>', pos)
        end = end + 1 if end != -1 else pos
        for i in range(len(self.stack) - 1, 0, -1):
            if self.stack[i].tag == tag:
                node = self.stack[i]
                if node.end is None:
                    node.end = end
                del self.stack[i:]
                break


def _top_level_content_root(html_text):
    parser = _TreeParser(html_text)
    parser.feed(html_text)
    parser.close()
    for n in parser.stack[1:]:
        if n.end is None:
            n.end = len(html_text)

    def walk(node):
        for child in node.children:
            yield child
            yield from walk(child)

    def is_inside_body(node):
        p = node.parent
        while p:
            if p.tag == 'body':
                return True
            p = p.parent
        return False

    candidates = [n for n in walk(parser.root) if n.tag in ('div', 'main', 'section', 'article')
                  and is_inside_body(n) and n.end]

    def content_size(n):
        return max(0, (n.end or 0) - n.start)

    # 优先真正的正文容器；同一页面若存在多个并列 container（如页头一个、正文一个），
    # 选内容最多的那个，避免推荐位插到页头后面挡住主交互。
    for pred in (
        lambda n: 'container' in (n.attrs.get('class') or '').split(),
        lambda n: n.tag == 'main',
        lambda n: any(c in (n.attrs.get('class') or '').split() for c in ('wrap', 'sheet')),
    ):
        found = [n for n in candidates if pred(n)]
        if found:
            return max(found, key=content_size)
    return None


def merge_top_level_containers(html_text):
    """把 body 下并列的多个 .container 合并成一个，避免运行时壳层只包住第一个容器
    导致页头/广告与正文分离（如 retirement-gap / sync-async-demo）。幂等。"""
    while True:
        parser = _TreeParser(html_text)
        parser.feed(html_text)
        parser.close()
        containers = []
        body_node = None
        stack = [parser.root]
        while stack and body_node is None:
            node = stack.pop()
            for child in node.children:
                if child.tag == 'body':
                    body_node = child
                    break
                stack.append(child)
        if body_node is not None:
            for child in body_node.children:
                if child.tag == 'div' and 'container' in (child.attrs.get('class') or '').split():
                    containers.append(child)
        if len(containers) < 2:
            return html_text, False
        first, second = containers[0], containers[1]
        first_close = html_text.rfind('<', first.start, first.end)
        second_open_end = html_text.find('>', second.start)
        if first_close == -1 or second_open_end == -1:
            return html_text, False
        second_open_end += 1
        updated = html_text[:first_close] + html_text[first.end:second.start] + html_text[second_open_end:]
        if updated == html_text:
            return html_text, False
        return updated, True


def _find_body(parser):
    stack = [parser.root]
    while stack:
        node = stack.pop()
        for child in node.children:
            if child.tag == 'body':
                return child
            stack.append(child)
    return None


def consolidate_container_content(html_text):
    """把误落在 body 顶层（.container 之外）的正文卡片/区块收进容器内。
    例如 lottery-winner-bankruptcy / braess-paradox 原先只有页头在 .container 里，
    卡片散落在 body 顶层，运行时壳层只包住页头，推荐位和广告会插在正文之前。"""
    while True:
        parser = _TreeParser(html_text)
        parser.feed(html_text)
        parser.close()
        body = _find_body(parser)
        if body is None:
            return html_text, False
        containers = [c for c in body.children
                      if c.tag == 'div' and 'container' in (c.attrs.get('class') or '').split()]
        if not containers:
            return html_text, False
        container = max(containers, key=lambda n: (n.end or 0) - n.start)
        movable = None
        for child in body.children:
            if child is container or child.tag in ('script', 'style', 'link', 'meta', 'noscript'):
                continue
            cls = child.attrs.get('class') or ''
            if not re.search(r'\b(card|section|panel)\b', cls):
                continue
            if re.search(r'(modal|overlay|toast|backdrop|flash|countdown|screen-flash|bg-gradient|stars|meteor)', cls):
                continue
            raw = html_text[child.start:child.end or len(html_text)]
            if 'SEO_GEO_SUMMARY' in raw[:200] or 'class="geo-qa"' in raw[:200]:
                continue
            movable = child
            break
        if movable is None:
            return html_text, False
        # 插到容器内最后一个直接子元素（推荐挂载点）之前；否则插到容器闭合标签前
        insert_orig = container.end
        marker = None
        for child in container.children:
            if 'data-nf-next-demo' in (child.attrs or {}):
                marker = child
                break
        if marker is not None:
            insert_orig = marker.start
        else:
            insert_orig = html_text.rfind('<', container.start, container.end)
        remove_start = movable.start
        remove_end = movable.end or len(html_text)
        moved_raw = html_text[remove_start:remove_end]
        # 先删除，再按偏移修正插入
        new_html = html_text[:remove_start] + html_text[remove_end:]
        if insert_orig > remove_end:
            insert_at = insert_orig - (remove_end - remove_start)
        elif insert_orig >= remove_start:
            insert_at = remove_start
        else:
            insert_at = insert_orig
        new_html = new_html[:insert_at] + moved_raw + new_html[insert_at:]
        if new_html == html_text:
            return html_text, False
        return new_html, True


def ensure_marker(html_text):
    if MARKER_RE.search(html_text) or 'data-nf-next-demo' in html_text:
        return html_text, False
    root = _top_level_content_root(html_text)
    marker = '\n  <!-- 结论区「下一步」推荐 -->\n  <div data-nf-next-demo></div>\n'
    if root is not None and root.end is not None:
        close_start = html_text.rfind('<', 0, root.end)
        # 若闭合标签前已有内容，保留缩进并插入
        return html_text[:close_start] + marker + html_text[close_start:], True
    # 兜底：插在 SEO 问答摘要之前 / </body> 之前
    pos = html_text.find('<!-- SEO_GEO_SUMMARY_START -->')
    if pos != -1:
        line_start = html_text.rfind('\n', 0, pos) + 1
        return html_text[:line_start] + marker + html_text[line_start:], True
    pos = html_text.lower().find('</body>')
    if pos != -1:
        return html_text[:pos] + marker + html_text[pos:], True
    return html_text, False


PAGE_RULES = {}


def transform_file(path, rel_posix):
    html_text = path.read_text(encoding='utf-8')
    original = html_text
    prefix = prefix_for_rel(rel_posix)

    html_text, _ = ensure_body_landing(html_text)
    html_text, _ = ensure_assets(html_text, prefix)
    while True:
        html_text, merged = merge_top_level_containers(html_text)
        if not merged:
            break
        while True:
            html_text, moved = consolidate_container_content(html_text)
            if not moved:
                break
    while True:
        html_text, moved = consolidate_container_content(html_text)
        if not moved:
            break
    # 先归并容器 / 收拢正文，再插推荐挂载点：避免挂载点留在页头容器内，
    # 或移动卡片时把「下一步」注释挤到第一张卡片前。
    html_text, _ = ensure_marker(html_text)

    if html_text != original:
        path.write_text(html_text, encoding='utf-8')
        return True
    return False


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--check', action='store_true', help='只检查会产生多少改动，不写文件')
    args = ap.parse_args()

    files = load_demo_files()
    changed = []
    for rel in files:
        path = ROOT / rel
        if not path.is_file():
            print(f'⚠ 缺少 demo 页面：{rel}', file=sys.stderr)
            continue
        if args.check:
            html_text = path.read_text(encoding='utf-8')
            prefix = prefix_for_rel(rel)
            new = html_text
            new, _ = ensure_body_landing(new)
            new, _ = ensure_assets(new, prefix)
            while True:
                new, merged = merge_top_level_containers(new)
                if not merged:
                    break
                while True:
                    new, moved = consolidate_container_content(new)
                    if not moved:
                        break
            while True:
                new, moved = consolidate_container_content(new)
                if not moved:
                    break
            new, _ = ensure_marker(new)
            if new != html_text:
                changed.append(rel)
        else:
            if transform_file(path, rel):
                changed.append(rel)

    if args.check:
        print(f'将改动 {len(changed)} 个页面')
    else:
        print(f'✓ 落地页模板批量应用完成：改动 {len(changed)}/{len(files)} 页')
    if changed and args.check:
        for rel in changed[:20]:
            print('  - ' + rel)
        if len(changed) > 20:
            print(f'  ... 其余 {len(changed) - 20} 页省略')
    return 0


if __name__ == '__main__':
    sys.exit(main())
