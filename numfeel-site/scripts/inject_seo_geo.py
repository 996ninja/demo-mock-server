#!/usr/bin/env python3
"""
inject_seo_geo.py — 为 data/demos.json 中列出的 demo 页批量注入 SEO/GEO 元数据。

只修改两处，不触碰 demo 交互逻辑：
  1. <head>：补齐 OG / Twitter 卡片标签 + JSON-LD（WebApplication + FAQPage）。
  2. </body> 前：插入可见的「问答摘要」区块（问 / 答，文本与 FAQPage 完全一致）。

已存在的 <title> / meta description 若唯一且非空则保留；缺失或重复时从
data/demos.json 的现有 title / desc 生成。所有注入块带标记，脚本可重复运行，
不会重复注入，也不会改动交互脚本、样式文件或页面其它部分。

用法：
  python3 scripts/inject_seo_geo.py
  python3 scripts/inject_seo_geo.py --check   # 只检查是否会变化，不写文件
"""

import argparse
import difflib
import html
import json
import os
import re
import sys
from html.parser import HTMLParser

SITE_NAME = '数字直觉'
BASE_URL = 'https://numfeel.996.ninja'
COVER_BASE = 'https://img.996.ninja/numfeel-covers/'
LOCALE = 'zh_CN'
LANG = 'zh-CN'

META_START = 'SEO_GEO_META_START'
META_END = 'SEO_GEO_META_END'
SUMMARY_START = 'SEO_GEO_SUMMARY_START'
SUMMARY_END = 'SEO_GEO_SUMMARY_END'

EMOJI_RE = re.compile('[\U0001F000-\U0001FAFF\u2600-\u27BF\uFE0F\u200d]+')


def esc_attr(text):
    return html.escape(text, quote=True)


def esc_text(text):
    return html.escape(text, quote=False)


def strip_tags(text):
    return re.sub(r'<[^>]+>', '', text)


def derive_slug(href):
    """从 demos.json 的 href 推导 demo slug（与 components/home-logic.js 一致）。"""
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


def load_existing_demos(site_root):
    demos_path = os.path.join(site_root, 'data', 'demos.json')
    with open(demos_path, 'r', encoding='utf-8') as f:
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
                missing.append({
                    'href': demo['href'],
                    'title': demo['title'],
                    'category': cat.get('name', ''),
                })
                continue
            slug = derive_slug(demo['href'])
            records.append({
                'href': href,
                'rel_file': rel,
                'file_path': file_path,
                'slug': slug,
                'cover_url': cover_url_for(slug),
                'url': BASE_URL + '/' + href,
                'demo_title': demo['title'],
                'demo_desc': demo['desc'],
                'category': cat.get('name', ''),
            })
    return records, missing


def parse_attr_value(tag, attr):
    m = re.search(
        r'\b' + re.escape(attr) + r'\s*=\s*(?:"([^"]*)"|\'([^\']*)\'|([^\s>]+))',
        tag,
        re.IGNORECASE,
    )
    if not m:
        return None
    val = m.group(1)
    if val is None:
        val = m.group(2)
    if val is None:
        val = m.group(3)
    return html.unescape(val)


def head_slice(html_text):
    m = re.search(r'<head\b[^>]*>.*?</head\s*>', html_text, re.IGNORECASE | re.DOTALL)
    return m.group(0) if m else ''


def read_title(html_text):
    m = re.search(r'<title\b[^>]*>(.*?)</title\s*>', html_text, re.IGNORECASE | re.DOTALL)
    if not m:
        return ''
    return html.unescape(strip_tags(m.group(1))).strip()


def read_description(html_text):
    head = head_slice(html_text)
    for tag in re.findall(r'<meta\b[^>]*>', head, re.IGNORECASE):
        if (parse_attr_value(tag, 'name') or '').lower() == 'description':
            return (parse_attr_value(tag, 'content') or '').strip()
    return ''


def clip_description(text, limit=155):
    text = re.sub(r'\s+', ' ', text).strip()
    if len(text) <= limit:
        return text
    return text[:limit - 1].rstrip() + '…'


VOID={'area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr'}
IGNORE={'script','style','noscript','svg','canvas','template','iframe','button','select','option','textarea','input','nav'}
BLOCK={'html','body','div','section','article','header','footer','main','aside','h1','h2','h3','h4','h5','h6','p','ul','ol','li','dl','dt','dd','blockquote','figure','figcaption','table','thead','tbody','tr','td','th','pre','form','fieldset'}

class Node:
    def __init__(self, tag, attrs=None):
        self.tag=tag; self.attrs=attrs or {}; self.children=[]

class Parser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.root=Node('root'); self.stack=[self.root]
    def handle_starttag(self,tag,attrs):
        n=Node(tag,dict(attrs)); self.stack[-1].children.append(n)
        if tag not in VOID: self.stack.append(n)
    def handle_startendtag(self,tag,attrs):
        self.stack[-1].children.append(Node(tag,dict(attrs)))
    def handle_endtag(self,tag):
        for i in range(len(self.stack)-1,0,-1):
            if self.stack[i].tag==tag:
                del self.stack[i:]; break
    def handle_data(self,data):
        self.stack[-1].children.append(data)

HIDDEN_DECL_RE=re.compile(r'(display\s*:\s*none|visibility\s*:\s*hidden|content-visibility\s*:\s*hidden)',re.I)
HIDDEN_TOKEN_RE=re.compile(r'(^|[-_])(modal|overlay|popup|dialog|toast|lightbox|backdrop|drawer|offcanvas)([-_]|$)',re.I)

def _collect_css_text(html_text,file_path=None):
    texts=[]
    for m in re.finditer(r'<style\b[^>]*>(.*?)</style\s*>',html_text,re.I|re.S):
        texts.append(m.group(1))
    if file_path:
        base=os.path.dirname(os.path.abspath(file_path))
        seen=set()
        for tag in re.findall(r'<link\b[^>]*>',html_text,re.I):
            if not re.search(r'\brel\s*=\s*["\']?stylesheet',tag,re.I): continue
            m=re.search(r'\bhref\s*=\s*["\']([^"\']+)["\']',tag,re.I)
            if not m: continue
            href=html.unescape(m.group(1)).split('?')[0].split('#')[0]
            if re.match(r'^(?:https?:)?//|^data:',href,re.I): continue
            path=os.path.normpath(os.path.join(base,href))
            if path in seen or not os.path.isfile(path): continue
            seen.add(path)
            try:
                with open(path,'r',encoding='utf-8',errors='ignore') as f:
                    texts.append(f.read())
            except OSError:
                pass
    return '\n'.join(texts)

def collect_hidden_selectors(html_text,file_path=None):
    """解析页面内联/外链 CSS，收集被 display:none / visibility:hidden 隐藏的 class/id。"""
    css=_collect_css_text(html_text,file_path)
    css=re.sub(r'/\*.*?\*/','',css,flags=re.S)
    classes=set(); ids=set()
    for m in re.finditer(r'([^{}]+)\{([^{}]*)\}',css):
        sel,decl=m.group(1),m.group(2)
        if not HIDDEN_DECL_RE.search(decl): continue
        if re.search(r':(?:hover|focus|active|visited)\b',sel): continue
        for token in re.findall(r'\.([A-Za-z_][\w-]*)',sel):
            classes.add(token)
        for token in re.findall(r'#([A-Za-z_][\w-]*)',sel):
            ids.add(token)
    return classes,ids

def hidden(n,hidden_classes=None,hidden_ids=None):
    a=n.attrs
    if 'hidden' in a: return True
    if (a.get('aria-hidden') or '').lower()=='true': return True
    st=(a.get('style') or '').replace(' ','').lower()
    if 'display:none' in st or 'visibility:hidden' in st: return True
    cls=(a.get('class') or '').split()
    idv=a.get('id') or ''
    if hidden_classes and any(c in hidden_classes for c in cls): return True
    if hidden_ids and idv in hidden_ids: return True
    for tok in cls+([idv] if idv else []):
        if HIDDEN_TOKEN_RE.search(tok): return True
    return False

def has_block(n):
    return any(isinstance(c,Node) and c.tag in BLOCK for c in n.children)

def get_text(n,hidden_classes=None,hidden_ids=None):
    out=[]
    def rec(x):
        if isinstance(x,str): out.append(x)
        elif x.tag=='br': out.append(' ')
        elif x.tag in IGNORE or hidden(x,hidden_classes,hidden_ids): return
        else:
            for c in x.children: rec(c)
    for c in n.children: rec(c)
    return re.sub(r'\s+',' ',''.join(out)).strip()

def parse_body_blocks(html_text,file_path=None):
    m=re.search(r'<body[^>]*>(.*)</body>',html_text,re.S|re.I)
    body=m.group(1) if m else html_text
    body=re.sub(r'<!--\s*SEO_GEO_SUMMARY_START\s*-->.*?<!--\s*SEO_GEO_SUMMARY_END\s*-->','',body,flags=re.S)
    hidden_classes,hidden_ids=collect_hidden_selectors(html_text,file_path)
    p=Parser(); p.feed(body)
    res=[]
    def walk(n):
        if isinstance(n,str): return
        if n.tag in IGNORE or hidden(n,hidden_classes,hidden_ids): return
        if n.tag=='root':
            for c in n.children: walk(c)
            return
        if not has_block(n):
            t=get_text(n,hidden_classes,hidden_ids)
            if t and len(t)>=2:
                res.append({'tag':n.tag,'cls':n.attrs.get('class',''),'text':t})
            return
        buf=[]
        for c in n.children:
            if isinstance(c,str): buf.append(c)
            else:
                if buf and ''.join(buf).strip():
                    t=re.sub(r'\s+',' ',''.join(buf)).strip()
                    if len(t)>=2: res.append({'tag':n.tag,'cls':n.attrs.get('class',''),'text':t})
                buf=[]; walk(c)
        if buf and ''.join(buf).strip():
            t=re.sub(r'\s+',' ',''.join(buf)).strip()
            if len(t)>=2: res.append({'tag':n.tag,'cls':n.attrs.get('class',''),'text':t})
    walk(p.root)
    return res


UI_CLASSES=('label','btn','button','slider','control','input','select','option','tab','nav','progress','replay','gauge','hint','config','num','icon','chip','badge','toolbar','footer','header-link','step','step-nav','status','hud','counter','score','metric','toggle','switch','tooltip','stat','stats','stat-label','stat-detail','stat-value','result-item','result-label','console','log','toast','kpi','legend','axis','tick','chart','placeholder','loading')
UI_TEXT_RE=re.compile(r'(点击|拖动|拖拽|选择|输入|粘贴|上传|拖入|试试|清空|重置|切换|设置|下面|下方|本页|这个页面|返回首页|复制到剪贴板|分享|加载中|等待模拟|就绪|暂无|调试|请先|你可以|可以点|按钮|滑块|开关|请输入|请选择|开始模拟|运行对比|运行批量|提交|下载|调整|屏幕|开始挑战|再测|立即|随便|点一下|勾选|填入|滑杆|先别|先做|先看|接着|参数|本演示)')
PLACEHOLDER_RE=re.compile(r'((?<!—)—(?!—)|—\s+—|—\s*条|等待数据|等待生成|等待模拟|加载中|加载失败|暂无数据|暂无内容|^暂无$|请稍候|准备就绪|正在分析|^[\s\-—–./0]+$|0\s*/\s*0|\bNaN\b|\bundefined\b|已复制到剪贴板)')
UI_LABEL_RE=re.compile(r'(不选两位\s*/\s*选别人|刘亦菲\s*[:：]\s*景甜|条明确二选一|条数几乎五五开|点击或拖拽|拖拽移动|点击添加)')
STOP_CHARS=set('的了吗呢吧啊是什么为什么怎么如何多少哪个这那和与在就都也还很有会能要可以及或被把让对从到为以于中上下来去说你我他她它们个种次一点点儿呀嘛么')
NUM_RE=re.compile(r'\d+(?:[.,]\d+)?\s*(?:%|％|倍|只|人|次|抽|元|年|天|秒|分钟|小时|MB|GB|KB|字节|个|条|步|分|万|亿|位|颗|张|米|千米|公里|度|核)')
STRONG_CUE=re.compile(r'(先说结论|核心结论|结论(?:是|为|[:：])|答案是|答案(?:是|为|[:：])|核心(?:原因|是|在于|逻辑|思路)|关键(?:是|在于|洞察|认知)|本质(?:是|上)|真相(?:是|[:：])|归根结底|一句话|总之|记住)')
MED_CUE=re.compile(r'(所以|因此|这意味着|说明|取决于|实际上|其实|并不是|而是|证明|意味着|原因)')

def clean_text(t):
    t=re.sub(r'\s+',' ',t).strip()
    t=EMOJI_RE.sub('',t)
    t=re.sub(r'\s+',' ',t).strip()
    return t

def norm_key(s):
    return re.sub(r'[^\u4e00-\u9fffA-Za-z0-9]','',clean_text(s).lower())

def similar(a,b):
    na,nb=norm_key(a),norm_key(b)
    if not na or not nb: return 0.0
    if na==nb: return 1.0
    return difflib.SequenceMatcher(None,na,nb).ratio()

def is_ui_block(b):
    cls=b['cls'].lower()
    if any(k in cls for k in UI_CLASSES):
        t=b['text']
        if not (('%' in t or '≈' in t or '=' in t or NUM_RE.search(t)) and len(t)>=6):
            return True
    return False

def valid_text_block(b):
    t=clean_text(b['text'])
    if len(t)<6: return False
    if t.startswith('← 返回首页') or t.startswith('返回首页'): return False
    if PLACEHOLDER_RE.search(t): return False
    if UI_LABEL_RE.search(t): return False
    if b['tag'] in ('pre','code'): return False
    if '已复制到剪贴板' in t: return False
    return True

def strip_q_prefix(s):
    s=re.sub(r'^(?:问|问题|Q|思考题?|先问)\s*[:：]\s*','',s,flags=re.I)
    s=re.sub(r'^←\s*返回首页\s*','',s)
    s=EMOJI_RE.sub('',s).strip()
    s=re.sub(r'^[\s\-—–•·*→←▲►]+','',s).strip()
    if s[:1] in '「『"“' and s[-1:] not in '」』"”？?':
        s=s[1:].strip()
    if s.endswith('?'): s=s[:-1]+'？'
    s=re.sub(r'\s+',' ',s).strip()
    s=re.sub(r'^(?:所以|那么|但|而)[，,\s]+','',s)
    m=re.search(r'(为什么|为何|怎么|如何|多少|哪个|哪种|哪些|哪里|哪儿|什么|是否|能否|能不能|要不要|该不该|有没有|是不是|会不会|真的|到底|谁|几)', s)
    if m and 0<m.start()<28:
        pre=s[:m.start()]
        if re.search(r'[—\-]\s*$', pre) and re.search(r'[A-Za-z]', pre):
            s=s[m.start():].strip()
    return s

def question_valid(q, block=None):
    if not q or '？' not in q: return False
    if len(q)<5 or len(q)>78: return False
    if not re.search(r'[\u4e00-\u9fff]', q): return False
    if '问答摘要' in q or '核心结论是什么' in q: return False
    if re.search(r'https?://|\.js\b|\.html\b|<script|Invalid|undefined|报错|error', q, re.I): return False
    if q.count('？')>1: return False
    if re.search(r'第\s*\d+\s*题\s*/|总分|问卷|加载中|失败', q): return False
    if re.search(r'^(规则|模块|第\s*\d+\s*[步模块]|问题\s*\d+|实验[一二三四五六]|场景\s*\d+|方法[一二三四]|写法[一二]|步骤\s*\d+)', q): return False
    if re.search(r'第\s*\d+\s*步|模块\s*\d|第一段|第二段|关卡|得分|not correctly encoded|Invalid|undefined|country:|^报\s', q, re.I): return False
    if re.search(r'[a-z_]{3,}\s*[:=]', q): return False
    if block and is_ui_block(block): return False
    return True

def split_clauses(text):
    out=[]; buf=''
    for ch in text:
        buf+=ch
        if ch in '。！？!?':
            s=buf.strip()
            if s: out.append(s)
            buf=''
    if buf.strip(): out.append(buf.strip())
    return out

def is_interrogative(s):
    s=s.rstrip('。！!，,；; ').strip()
    if s.endswith('吗') or s.endswith('呢'): return True
    if re.search(r'([\u4e00-\u9fff])不\1|([\u4e00-\u9fff])没\2', s): return True
    if re.search(r'(为什么|为何|怎么|如何|什么是|多少|多久|多大|多快|多难|多高|多低|哪个|哪种|哪些|哪里|哪儿|去哪|什么|是否|能否|能不能|要不要|该不该|有没有|是不是|会不会)', s) and len(s)<=48:
        return True
    return False

def is_question_like(s):
    s=s.strip()
    if '？' in s or '?' in s: return True
    if s.endswith(('吗','呢')): return True
    if re.search(r'([\u4e00-\u9fff])不\1|([\u4e00-\u9fff])没\2', s): return True
    if re.match(r'^(为什么|为何|怎么|如何|什么是|多少|哪个|哪种|哪些|哪里|哪儿|谁)', s) and len(s)<=50: return True
    return False

def content_chars(s):
    s=re.sub(r'[^\u4e00-\u9fffA-Za-z0-9]','',s.lower())
    return [c for c in s if c not in STOP_CHARS]

def overlap(q,a):
    qc=set(content_chars(q)); ac=set(content_chars(a))
    if not qc: return 0.0
    return len(qc & ac)/len(qc)

def q_score(q,i,b,title):
    tag=b['tag']; cls=b['cls'].lower()
    sc=0.0
    if tag=='h1': sc+=80
    if i<=3: sc+=60-i*4
    elif i<=6: sc+=35-i*2
    elif i<=10: sc+=15
    if tag in ('h2','h3','h4'): sc+=26
    elif tag=='p': sc+=8
    elif tag=='div':
        if any(k in cls for k in ('title','head','desc','lead','sub','intro')): sc+=16
        else: sc+=3
    if any(k in cls for k in ('header','lead','sub','desc','intro','question','faq','problem','ask')): sc+=8
    if any(k in cls for k in UI_CLASSES + ('step-title','step-desc','step-label','section-tag','eyebrow','kicker')): sc-=45
    if i>10: sc-=min(45,(i-10)*1.2)
    if re.search(r'(实验[一二三四五六]|第\s*\d+\s*步|模块\s*\d|问题\s*\d+)', q): sc-=25
    if UI_TEXT_RE.search(q): sc-=35
    if any(q.startswith(w) for w in ('为什么','为何','怎么','如何','多少','哪个','哪种','什么','是否','能否','要不要','该不该','真的','到底','有没有','是不是','会不会')): sc+=6
    ov=overlap(title,q)
    sc+=ov*25
    if any(w in q for w in ('多少颗糖','猜猜','哪边','哪把','你选','你会','你想','准备好了吗','你能')): sc-=6
    if re.search(r'(实验[一二三四]|第\s*\d+\s*步|模块|关卡|场景模拟|第一段|第二段)',q): sc-=8
    if len(q)<=40: sc+=4
    elif len(q)>55: sc-=4
    if re.search(r'[\\/]{1}[A-Za-z0-9]|[_=<>{}`|]', q): sc-=10
    return sc

def extract_question_v3(blocks, title, demo_title):
    title_ref=title+' '+demo_title
    cands=[]
    # include title / demo title as early candidate source
    for ti,txt in enumerate((title, demo_title)):
        t=re.sub(r'\s*\|\s*'+re.escape(SITE_NAME)+r'\s*$','',clean_text(txt)).strip()
        if not t: continue
        for si,sent in enumerate(split_clauses(t)):
            has_q=('？' in sent or '?' in sent)
            if not has_q and not is_interrogative(sent): continue
            q=strip_q_prefix(sent)
            if '？' not in q: q=q.rstrip('。！!，,；; ')+'？'
            if not question_valid(q):
                continue
            sc=55-si*2 - ti*2
            if ti==0: sc+=5
            cands.append((sc,-1,si,q,{'tag':'title','cls':'','text':t}))
    for i,b in enumerate(blocks):
        if len(b['text'])>500: continue
        for si,sent in enumerate(split_clauses(b['text'])):
            has_q = ('？' in sent or '?' in sent)
            if not has_q:
                # allow interrogative headings only (or short card-title)
                if b['tag'] in ('h1','h2','h3','h4') or any(k in b['cls'].lower() for k in ('card-title','section-title')):
                    if not is_interrogative(sent): continue
                else:
                    continue
            q=strip_q_prefix(sent)
            if not has_q:
                if '？' not in q: q=q.rstrip('。！!，,；; ')+'？'
            if not question_valid(q,b): continue
            sc=q_score(q,i,b,title_ref)
            sc-=si*0.5
            cands.append((sc,i,si,q,b))
    if cands:
        cands.sort(key=lambda x:(-x[0], x[1], x[2]))
        return cands[0][3], cands[0][1], 'body_question'
    return None,None,None

def extract_question_v3_derive(blocks, title, demo_title, description):
    texts=[clean_text(title), clean_text(demo_title)]
    if blocks:
        for b in blocks[:3]:
            if b['tag'] in ('h1','h2','p'):
                texts.append(clean_text(b['text']))
    for t in texts:
        m=re.match(r'^(.{2,30}?)\s*(?:vs\.?|VS\.?|对比)\s*(.{2,30})$', t, re.I)
        if m and '？' not in t:
            a=m.group(1).strip(' ：:—-'); b=m.group(2).strip(' ：:—-')
            return f'{a}和{b}有什么区别？'
    # interrogative phrase already in h1/title
    for t in texts[:2]:
        if t.endswith('？') and question_valid(t): return t
        if is_interrogative(t) and len(t)<=50:
            q=t.rstrip('。！!，,；; ')+'？'
            if question_valid(q): return q
    return None

def q_type(q):
    if re.search(r'(为什么|为何|原因)', q): return 'why'
    if re.search(r'(多少|几|多大|多高|多久|多快|多难|多长|多低|百分之|概率)', q): return 'num'
    if re.search(r'(怎么|如何|怎样|做法|方法)', q): return 'how'
    if re.search(r'(哪个|哪种|谁|还是|吗？|是否|能不能|该不该|要不要|不.*[？?]|有没有)', q): return 'yesno'
    return 'general'

def answer_type_bonus(q,a):
    b=0.0
    qt=q_type(q)
    if qt=='why':
        if re.search(r'(因为|由于|所以|原因|导致|取决于|机制|原理|本质|在于|当.{0,20}时|使得|才能|源于|来自)', a): b+=18
        else: b-=8
    if qt=='num':
        if NUM_RE.search(a) or '%' in a or '≈' in a or '=' in a: b+=18
        else: b-=10
    if qt=='how':
        if re.search(r'(先|再|然后|通过|方法|步骤|策略|机制|需要|只要|分|按|用|把|从|到)', a): b+=10
    if qt=='yesno':
        if re.search(r'(不是|不会|会|能|不能|应该|取决于|要看|并非|而是|更|胜|输|对|错|可以|需要)', a): b+=12
        else: b-=6
    return b

def trim_answer(text, limit=170):
    """按完整句截断：只保留完整句子，宁可短一截也不切断句子。"""
    t=re.sub(r'\s+',' ',text).strip()
    t=t.replace('。 。','。')
    t=re.sub(r'[：:]\s*。', '。', t)
    t=re.sub(r'。+', '。', t)
    if not t: return ''
    if len(t)<=limit:
        return t if t.endswith(('。','！','!','？')) else t+'。'
    sents=[]
    for m in re.finditer(r'.+?(?:[。！？!?]+[」』”’）)]*|$)', t):
        sent=m.group(0).strip()
        if not sent: continue
        if not sent.endswith(('。','！','!','？','?')):
            sent=sent.rstrip('，,；;：: ')+'。'
        sents.append(sent)
    out=''
    for sent in sents:
        if len(out)+len(sent)<=limit:
            out+=sent
        else:
            break
    if out:
        return out
    # 没有完整句能塞进上限：宁可返回第一句完整句，也不产出半句
    if sents and len(sents[0])<=limit+60:
        return sents[0]
    return ''

NOISE_SENT_RE=re.compile(r'(已复制到剪贴板|点击|拖动|拖拽|请选择|请输入|请输入|上传|下载|返回首页|加载中|等待模拟|重置|清空|试试|按钮|滑块|开关|跳到|前往|打开|关闭|复制|分享)')

def is_good_sentence(s, qnorm):
    s=s.strip()
    if len(s)<6: return False
    if '？' in s or '?' in s: return False
    if PLACEHOLDER_RE.search(s): return False
    if NOISE_SENT_RE.search(s): return False
    if re.search(r'^[\d\s.,%()（）/:：~≈=+\-×*^—–]+$',s): return False
    if re.search(r'^[①②③④⑤⑥⑦⑧⑨⑩]',s) and len(s)<8: return False
    if '核心结论是什么' in s: return False
    if norm_key(s) and norm_key(s)==qnorm: return False
    if similar(s,qnorm)>0.78: return False
    # question-like heading with no answer
    if is_question_like(s) and not re.search(r'(因为|所以|取决于|是|为)',s): return False
    if similar(s, qnorm)>0.72: return False
    return True

def collect_explicit_sections(blocks, q):
    """Return list of (score, answer_text) from explicit conclusion-like sections."""
    results=[]
    heading_re=re.compile(r'^(?:先说结论|核心结论|结论先行|结论|最终答案|答案揭晓|答案|关键认知|核心洞察|关键洞察|一句话结论|一句话|总结|复盘)[:：]?\s*(.*)$')
    for i,b in enumerate(blocks):
        t=clean_text(b['text'])
        t2=re.sub(r'^[\d\.、\s·•\-—]+','',t)
        m=heading_re.match(t2)
        if not m: continue
        # heading-like: heading tag / title class, or a standalone short label
        is_heading = b['tag'] in ('h1','h2','h3','h4') or any(k in b['cls'].lower() for k in ('card-title','section-title','insight-title'))
        inline=m.group(1).strip()
        if not is_heading:
            if inline and len(inline)>=8:
                continue
            if len(t)>18:
                continue
        if not is_heading and inline and len(inline)>=8:
            continue
        if is_heading and inline and len(inline)<=6 and not inline.endswith(('。','！','？')):
            # label like "先说结论" consumed; no inline
            inline=''
        parts=[]
        if inline and len(inline)>=8:
            parts.append(inline)
        # collect following blocks
        for j in range(i+1, min(len(blocks), i+8)):
            nb=blocks[j]
            nt=clean_text(nb['text'])
            if nb['tag'] in ('h1','h2','h3') or any(k in nb['cls'].lower() for k in ('card-title','section-title')):
                break
            if any(k in nb['cls'].lower() for k in ('kpi','metric','stat','hero-card-row','hero-card-mini','chart','legend','axis','row')):
                break
            if not valid_text_block(nb) or is_ui_block(nb): continue
            if nt.startswith('问答摘要'): continue
            if len(nt)>220: continue
            if NOISE_SENT_RE.search(nt): continue
            if is_question_like(nt) and not re.search(r'(因为|所以|取决于|是|为)', nt): continue
            parts.append(nt)
            if sum(len(p) for p in parts)>240: break
        if not parts: continue
        # merge k/v pairs
        merged=[]; k=0
        while k < len(parts):
            if k+1 < len(parts) and len(parts[k])<=16 and len(parts[k+1])>10 and not parts[k].endswith(('。','！','？')):
                merged.append(parts[k].strip('：:')+'：'+parts[k+1].rstrip('。！')+'。')
                k+=2
            else:
                merged.append(parts[k]); k+=1
        ans=trim_answer(' '.join(merged), 175)
        if not ans or similar(ans,q)>0.78: continue
        sc=50+overlap(q,ans)*40+answer_type_bonus(q,ans)
        if STRONG_CUE.search(ans): sc+=10
        # if section content is only a single short label, lower
        if len(ans)<14: sc-=20
        results.append((sc,ans))
    return results

def build_answer_v3(blocks, q, title, demo_title, description):
    qn=norm_key(q)
    title_norms={norm_key(title),norm_key(demo_title)}
    qt=q_type(q)
    exp=collect_explicit_sections(blocks,q)
    candidates=[]

    def score_text(s, b, is_insight=False, extra_strong=False):
        strong=bool(STRONG_CUE.search(s))
        med=bool(MED_CUE.search(s))
        hasnum=bool(NUM_RE.search(s) or '%' in s or '≈' in s or '=' in s)
        sc=overlap(q,s)*50
        if strong or extra_strong: sc+=22
        elif med: sc+=9
        if hasnum: sc+=9
        if is_insight: sc+=10
        if b['tag'] in ('p','blockquote','li'): sc+=4
        if b['tag'] in ('h2','h3','h4'): sc-=2
        if len(s)<12: sc-=8
        elif len(s)>170: sc-=8
        if s.endswith(('：',':')): sc-=5
        if NOISE_SENT_RE.search(s): sc-=25
        # background/setup penalty
        if re.search(r'(19\d{2}|20\d{2})\s*年|假设|比如|例如|举个例子|故事|有一次|某年|某天', s) and not strong:
            sc-=8
        if re.search(r'(数据来源|本模拟|本页|该页面|本演示|指标说明|来源[:：])', s) and not strong and not hasnum:
            sc-=10
        if qt=='num' and not hasnum: sc-=25
        if qt=='num' and hasnum and ('≈' in s or '%' in s or '=' in s): sc+=10
        if qt=='num' and ('≈' in s or '=' in s) and re.search(r'\d', s): sc+=12
        if qt=='num' and ('%' in s or '％' in s) and ('≈' in s or '=' in s): sc+=20
        elif qt=='num' and '≈' in s and re.search(r'\d', s): sc+=14
        elif qt=='num' and re.search(r'=\s*[\d-]', s): sc+=10
        if re.search(r'(答案|期望|比例|结果)', s) and qt=='num': sc+=5
        if qt=='why':
            if re.search(r'(因为|由于|所以|原因|导致|取决于|机制|原理|本质|在于|当.{0,20}时|使得|才能|源于|来自)', s): sc+=14
            else: sc-=18
        if qt=='yesno':
            if re.search(r'(不是|不会|会|能|不能|应该|取决于|要看|并非|而是|更|胜|输|对|错|可以|需要|是|不)', s): sc+=8
            else: sc-=14
        sc+=answer_type_bonus(q,s)
        return sc

    def accept_candidate(s, strong, med, hasnum, is_insight, ov):
        if qt=='why' and not (strong or re.search(r'(因为|由于|所以|原因|导致|取决于|机制|原理|本质|在于|当.{0,20}时|使得|才能|源于|来自)', s)):
            return False
        if qt=='num' and not hasnum:
            return False
        if strong and ov>=0.14:
            return True
        if hasnum and qt=='num' and ov>=0.12 and re.search(r'[%％≈=→]', s):
            return True
        if is_insight and (strong or ov>=0.28):
            return True
        if med and ov>=0.28:
            return True
        return False

    # explicit sections
    for sc,ans in exp:
        candidates.append((sc+35, ans, 'body_conclusion'))

    # heading + following paragraph(s) sections
    for i,b in enumerate(blocks):
        if b['tag'] not in ('h2','h3','h4') and not any(k in b['cls'].lower() for k in ('card-title','section-title')):
            continue
        ht=clean_text(b['text'])
        if not (2<=len(ht)<=50): continue
        if is_ui_block(b): continue
        if is_question_like(ht): continue
        # skip section labels that are just UI chrome
        if re.match(r'^(第\s*\d+|模块|步骤|[0-9]{1,2}[\.、])',ht): continue
        if NOISE_SENT_RE.search(ht): continue
        parts=[]
        for j in range(i+1, min(len(blocks), i+5)):
            nb=blocks[j]
            if nb['tag'] in ('h1','h2','h3','h4') or any(k in nb['cls'].lower() for k in ('card-title','section-title')):
                if parts: break
                else: continue
            if not valid_text_block(nb) or is_ui_block(nb): continue
            nt=clean_text(nb['text'])
            if len(nt)>170: continue
            if '？' in nt or '?' in nt: continue
            if NOISE_SENT_RE.search(nt) or UI_TEXT_RE.search(nt): continue
            if is_question_like(nt) and not re.search(r'(因为|所以|取决于|是|为)',nt): continue
            parts.append(nt)
            if sum(len(p) for p in parts)>150: break
        if not parts: continue
        body=' '.join(parts).strip()
        if not (14<=len(body)<=160): continue
        if similar(body,q)>0.75: continue
        hasnum=bool(NUM_RE.search(body) or '%' in body or '≈' in body or '=' in body)
        strong=bool(STRONG_CUE.search(body))
        med=bool(MED_CUE.search(body))
        if not (strong or med or hasnum or overlap(q,ht+body)>=0.3): continue
        # score using heading+body relevance
        sc=overlap(q, ht+' '+body)*48
        if strong: sc+=16
        elif med: sc+=6
        if hasnum: sc+=8
        if qt=='num' and hasnum: sc+=15
        if qt=='why' and re.search(r'(因为|由于|所以|原因|导致|取决于|机制|原理|本质|在于|当.{0,20}时|使得|才能|源于|来自)', body): sc+=16
        if qt=='yesno' and re.search(r'(不是|不会|会|能|不能|应该|取决于|要看|并非|而是|更|胜|输|对|错|可以|需要)', body): sc+=12
        if UI_TEXT_RE.search(body): sc-=20
        if len(ht+body)>160: sc-=5
        candidates.append((sc+12, body, 'body_conclusion'))

    # sentence and same-block groups
    for i,b in enumerate(blocks):
        if not valid_text_block(b): continue
        t=clean_text(b['text'])
        cls=b['cls'].lower()
        if is_ui_block(b) and not (('%' in t or '≈' in t or '=' in t) and len(t)>5):
            continue
        if norm_key(t) in title_norms: continue
        if similar(t,q)>0.75: continue
        if b['tag']=='h1': continue
        if b['tag'] in ('td','th') and not (STRONG_CUE.search(t) or '%' in t or '≈' in t): continue
        if t.startswith(('数字直觉','NUMFEEL')): continue
        is_insight = any(k in cls for k in ('insight','key-point','keypoint','takeaway','conclusion','verdict','answer','summary','callout','tip','finding','note','explain','formula','fact','final'))
        sents=split_clauses(t)
        for si,s in enumerate(sents):
            if b['tag'] in ('h2','h3','h4') and not (STRONG_CUE.search(s) or NUM_RE.search(s) or '%' in s): continue
            if not is_good_sentence(s,qn): continue
            if len(s)>180: continue
            if norm_key(s) in title_norms: continue
            if re.match(r'^(第\s*\d+|模块|步骤|实验[一二三四]|[0-9]{1,2}[\.、])',s): continue
            if UI_TEXT_RE.search(s) and not (STRONG_CUE.search(s) or '%' in s or '≈' in s): continue
            strong=bool(STRONG_CUE.search(s))
            med=bool(MED_CUE.search(s))
            hasnum=bool(NUM_RE.search(s) or '%' in s or '≈' in s or '=' in s)
            if not (strong or hasnum or is_insight or (med and overlap(q,s)>=0.25)):
                continue
            if not accept_candidate(s,strong,med,hasnum,is_insight,overlap(q,s)): continue
            sc=score_text(s,b,is_insight)
            if len(s)<14 and not hasnum: sc-=8
            if sc>=10:
                candidates.append((sc, s, 'body_conclusion'))
        if len(sents)>=2:
            for si in range(len(sents)-1):
                for span in (2,3):
                    if si+span>len(sents): continue
                    rawgrp=sents[si:si+span]
                    if any('？' in x or '?' in x for x in rawgrp): continue
                    grp=' '.join(x.strip() for x in rawgrp).strip()
                    if not (16<=len(grp)<=158): continue
                    if norm_key(grp) in title_norms or similar(grp,q)>0.75: continue
                    if NOISE_SENT_RE.search(grp): continue
                    if UI_TEXT_RE.search(grp) and not STRONG_CUE.search(grp): continue
                    strong=bool(STRONG_CUE.search(grp))
                    med=bool(MED_CUE.search(grp))
                    hasnum=bool(NUM_RE.search(grp) or '%' in grp or '≈' in grp)
                    if not (strong or hasnum or is_insight or (med and overlap(q,grp)>=0.2)):
                        continue
                    if not accept_candidate(grp,strong,med,hasnum,is_insight,overlap(q,grp)): continue
                    sc=score_text(grp,b,is_insight)
                    
                    if sc>=10:
                        candidates.append((sc, grp, 'body_conclusion'))

    # cross-block groups (captures formula / multi-paragraph conclusions)
    useful=[]
    for i,b in enumerate(blocks):
        if not valid_text_block(b): continue
        t=clean_text(b['text'])
        cls=b['cls'].lower()
        if is_ui_block(b) and not (('%' in t or '≈' in t or '=' in t or '→' in t) and len(t)>5):
            continue
        if b['tag'] in ('h1','h2','h3','h4') or norm_key(t) in title_norms or similar(t,q)>0.75: continue
        if NOISE_SENT_RE.search(t) or PLACEHOLDER_RE.search(t): continue
        if t.startswith(('数字直觉','NUMFEEL')) or t.startswith('← 返回首页'): continue
        if len(t)>160: continue
        useful.append((i,b,t))
    for idx in range(len(useful)-1):
        i0,b0,t0=useful[idx]
        for span in (2,3):
            if idx+span>len(useful): break
            group=[]
            ok=True
            for j in range(idx,idx+span):
                ij,bj,tj=useful[j]
                if j>idx and ij!=useful[j-1][0]+1:
                    ok=False; break
                group.append(tj)
            if not ok: continue
            grp=' '.join(group).strip()
            if not (16<=len(grp)<=160): continue
            if '？' in grp or '?' in grp: continue
            if is_question_like(grp) and not re.search(r'(因为|所以|取决于|是|为)',grp): continue
            if similar(grp,q)>0.75 or similar(grp,description)>0.92: continue
            hasnum=bool(NUM_RE.search(grp) or '%' in grp or '≈' in grp or '=' in grp)
            strong=bool(STRONG_CUE.search(grp))
            med=bool(MED_CUE.search(grp))
            cls_any=b0['cls'].lower()
            is_insight=any(k in cls_any for k in ('insight','key-point','keypoint','takeaway','conclusion','verdict','answer','summary','callout','tip','finding','formula','fact','final'))
            if not (strong or hasnum or (med and overlap(q,grp)>=0.2) or is_insight):
                continue
            if not accept_candidate(grp,strong,med,hasnum,is_insight,overlap(q,grp)): continue
            if UI_TEXT_RE.search(grp) and not strong: continue
            sc=score_text(grp,b0,is_insight,extra_strong=strong)
            # reward formula/result combination for numeric questions
            if qt=='num' and hasnum: sc+=6
            if span>=2 and hasnum and (STRONG_CUE.search(grp) or '→' in grp or '=' in grp): sc+=6
            if sc>=10:
                candidates.append((sc, grp, 'body_conclusion'))

    if candidates:
        best={}
        for sc,txt,src in candidates:
            k=norm_key(txt)
            if k not in best or sc>best[k][0]:
                best[k]=(sc,txt,src)
        ranked=sorted(best.values(), key=lambda x:(-x[0], len(x[1])))
        for sc,txt,src in ranked:
            if sc<16: continue
            ans=trim_answer(txt,170)
            if not ans: continue
            if ans==description or similar(ans,description)>0.93: continue
            if similar(ans,q)>0.78: continue
            if NOISE_SENT_RE.search(ans) and not STRONG_CUE.search(ans): continue
            return ans, src

    # fallback rewrite from first body paragraph / functional description
    lead_cands=[]
    for i,b in enumerate(blocks[:12]):
        if not valid_text_block(b): continue
        t=clean_text(b['text'])
        if norm_key(t) in title_norms: continue
        if b['tag'] in ('h1','h2','h3','h4') or any(k in b['cls'].lower() for k in ('card-title','section-title')): continue
        if is_ui_block(b): continue
        if '？' in t or '?' in t:
            parts=[x for x in split_clauses(t) if '？' not in x and '?' not in x]
            t=' '.join(parts).strip()
        if len(t)<14: continue
        if UI_TEXT_RE.search(t): continue
        if PLACEHOLDER_RE.search(t): continue
        if is_question_like(t): continue
        if similar(t,q)>0.55: continue
        if similar(t,description)>0.93: continue
        sc=(20 if i<4 else 8) - i*0.6
        if any(k in b['cls'].lower() for k in ('desc','lead','intro','sub','note','summary','explain')): sc+=8
        if b['tag']=='p': sc+=4
        if len(t)>150: sc-=5
        lead_cands.append((sc,t,i))
    if lead_cands:
        lead_cands.sort(key=lambda x:(-x[0], x[2]))
        t=lead_cands[0][1].strip()
        if not t.endswith(('。','！','!')): t=t.rstrip('；;，, ')+'。'
        ans=trim_answer(t,145)
        if ans==description or similar(ans,description)>0.93:
            ans=trim_answer('页面通过交互演示说明：'+t,150)
        return ans, 'body_rewrite'
    desc=re.sub(r'\s+',' ',description).strip()
    if desc:
        ans='页面围绕「'+display_title(title)+'」展开互动演示：'+desc
        return trim_answer(ans,150), 'body_rewrite'
    return '该页面提供一个可交互的数字直觉演示。','body_rewrite'



def split_sentences(text):
    return split_clauses(text)


def answer_eq_description(answer, description):
    return re.sub(r'\s+', ' ', answer).strip() == re.sub(r'\s+', ' ', description).strip()


def build_qa(html_text, title, description, slug='', curated=None, file_path=None):
    """从页面正文提炼问答：优先结论句/数字结论，实在没有时改写正文首段功能说明。"""
    blocks = parse_body_blocks(html_text, file_path)
    dtitle = display_title(title)
    question = extract_question_v3(blocks, title, dtitle)[0]
    if not question:
        question = extract_question_v3_derive(blocks, title, dtitle, description)
    if not question:
        base = clean_text(dtitle).strip(' 「」') or '这个演示'
        question = f'「{base}」演示了什么？'
    answer, source = build_answer_v3(blocks, question, title, dtitle, description)
    entry = (curated or {}).get(slug)
    if entry:
        if entry.get('q'):
            question = entry['q']
        if entry.get('a'):
            answer = entry['a']
            source = entry.get('source', source)
        elif entry.get('source'):
            source = entry['source']
    question = re.sub(r'\s+', ' ', question).strip()
    if not question.endswith(('？', '?')):
        question = question.rstrip('。！!，,；; ')+'？'
    if question.endswith('?'):
        question = question[:-1]+'？'
    answer = re.sub(r'\s+', ' ', answer).strip()
    if not answer:
        answer = '该页面提供一个可交互的数字直觉演示。'
        source = 'body_rewrite'
    if answer_eq_description(answer, description):
        answer = '这个交互演示展示：' + answer
        source = 'body_rewrite'
    return question, answer, source


def remove_marker_block(html_text, start, end):
    pattern = re.compile(
        r'[ \t]*<!--\s*' + re.escape(start) + r'\s*-->.*?<!--\s*' + re.escape(end) + r'\s*-->[ \t]*\r?\n?',
        re.DOTALL,
    )
    return pattern.sub('', html_text)


def remove_unmanaged_head_social_meta(html_text):
    """移除旧的 og:* / twitter:* meta（仅限 head），避免与注入块重复。"""
    head = head_slice(html_text)
    if not head:
        return html_text
    out_lines = []
    for line in head.splitlines(keepends=True):
        if re.match(r'^\s*<meta\b', line, re.IGNORECASE):
            if re.search(
                r'\b(?:property|name)\s*=\s*["\'](?:og:|twitter:)',
                line,
                re.IGNORECASE,
            ):
                continue
        out_lines.append(line)
    new_head = ''.join(out_lines)
    return html_text.replace(head, new_head, 1)


def build_ld_json(record, dtitle, description, question, answer):
    url = record['url']
    ld = {
        '@context': 'https://schema.org',
        '@graph': [
            {
                '@type': 'WebApplication',
                '@id': url + '#webapp',
                'name': dtitle,
                'description': description,
                'url': url,
                'image': record['cover_url'],
                'inLanguage': LANG,
                'applicationCategory': 'EducationalApplication',
                'operatingSystem': 'Web Browser',
                'isAccessibleForFree': True,
                'isPartOf': {
                    '@type': 'WebSite',
                    'name': SITE_NAME,
                    'url': BASE_URL + '/',
                },
            },
            {
                '@type': 'FAQPage',
                '@id': url + '#faq',
                'inLanguage': LANG,
                'mainEntity': [
                    {
                        '@type': 'Question',
                        'name': question,
                        'acceptedAnswer': {
                            '@type': 'Answer',
                            'text': answer,
                        },
                    }
                ],
            },
        ],
    }
    raw = json.dumps(ld, ensure_ascii=False, separators=(',', ':'))
    # 防止 JSON-LD 文本里出现 </script> 提前闭合
    return raw.replace('</', '<\\/')


def build_head_block(record, title, description, question, answer):
    dtitle = display_title(title)
    lines = [
        f'  <!-- {META_START} -->',
        f'  <meta property="og:type" content="website">',
        f'  <meta property="og:site_name" content="{esc_attr(SITE_NAME)}">',
        f'  <meta property="og:locale" content="{esc_attr(LOCALE)}">',
        f'  <meta property="og:title" content="{esc_attr(dtitle)}">',
        f'  <meta property="og:description" content="{esc_attr(description)}">',
        f'  <meta property="og:url" content="{esc_attr(record["url"])}">',
        f'  <meta property="og:image" content="{esc_attr(record["cover_url"])}">',
        f'  <meta property="og:image:alt" content="{esc_attr(dtitle + " 封面图")}">',
        f'  <meta name="twitter:card" content="summary_large_image">',
        f'  <meta name="twitter:title" content="{esc_attr(dtitle)}">',
        f'  <meta name="twitter:description" content="{esc_attr(description)}">',
        f'  <meta name="twitter:image" content="{esc_attr(record["cover_url"])}">',
        f'  <script type="application/ld+json">{build_ld_json(record, dtitle, description, question, answer)}</script>',
        f'  <!-- {META_END} -->',
    ]
    return '\n'.join(lines) + '\n'


def build_summary_block(question, answer):
    section_style = (
        'max-width:960px;margin:24px auto 40px;padding:20px 24px;'
        'border-radius:16px;background:#16213e;border:1px solid rgba(255,255,255,0.12);'
        'color:#e4e4e4;font-family:inherit;line-height:1.8;box-sizing:border-box;'
        'text-align:left;position:relative;z-index:1'
    )
    heading_style = (
        'margin:0 0 12px;padding:0;border:0;background:none;font-size:18px;'
        'font-weight:700;color:#fbbf24;line-height:1.5'
    )
    p_style = 'margin:0 0 8px;font-size:15px;color:rgba(255,255,255,0.85)'
    label_style = 'color:#90caf9'
    lines = [
        f'  <!-- {SUMMARY_START} -->',
        f'  <section class="geo-qa" aria-label="问答摘要" style="{section_style}">',
        f'    <h2 style="{heading_style}">问答摘要</h2>',
        f'    <p style="{p_style}"><strong style="{label_style}">问：</strong><span class="geo-qa-q">{esc_text(question)}</span></p>',
        f'    <p style="margin:0;font-size:15px;color:rgba(255,255,255,0.85)"><strong style="{label_style}">答：</strong><span class="geo-qa-a">{esc_text(answer)}</span></p>',
        '  </section>',
        f'  <!-- {SUMMARY_END} -->',
    ]
    return '\n'.join(lines) + '\n'



def load_curated_qa(script_dir):
    """少数正文抽取有歧义的页面使用人工从正文校订的问答条目。"""
    path = os.path.join(script_dir, 'qa_curated.json')
    if not os.path.isfile(path):
        return {}
    with open(path, 'r', encoding='utf-8') as f:
        return json.load(f)


def plan_metadata(records, curated_qa=None):
    """读取现有 title/description，缺失或重复时用 demos.json 数据修复，保证唯一。"""
    curated_qa = curated_qa or {}
    for rec in records:
        with open(rec['file_path'], 'r', encoding='utf-8') as f:
            raw = f.read()
        rec['html'] = raw
        rec['current_title'] = read_title(raw)
        rec['current_description'] = read_description(raw)

    def counts(values):
        c = {}
        for v in values:
            c[v] = c.get(v, 0) + 1
        return c

    raw_titles = [rec['current_title'] for rec in records]
    raw_descs = [rec['current_description'] for rec in records]
    title_counts = counts(raw_titles)
    desc_counts = counts(raw_descs)

    seen_titles = {}
    seen_descs = {}
    for rec in records:
        title = rec['current_title']
        if not title or title_counts.get(title, 0) > 1:
            title = f"{rec['demo_title']} | {SITE_NAME}"
        candidate = title
        suffix = 2
        while candidate in seen_titles:
            candidate = f"{rec['demo_title']}（{rec['slug']}） | {SITE_NAME}"
            if candidate in seen_titles:
                candidate = f"{rec['demo_title']}（{rec['slug']}-{suffix}） | {SITE_NAME}"
                suffix += 1
        seen_titles[candidate] = rec['slug']
        rec['title'] = candidate

        description = rec['current_description']
        if not description or desc_counts.get(description, 0) > 1:
            description = clip_description(rec['demo_desc'])
        d_candidate = description
        d_suffix = 2
        while d_candidate in seen_descs:
            # 先截断正文留出后缀空间，再加后缀，避免后缀被 155 字符上限吃掉
            suffix = f"（{rec['slug']}-{d_suffix}）"
            base_limit = max(20, 155 - len(suffix))
            d_candidate = clip_description(description, base_limit) + suffix
            d_suffix += 1
        seen_descs[d_candidate] = rec['slug']
        rec['description'] = d_candidate

        rec['dtitle'] = display_title(rec['title'])
        rec['question'], rec['answer'], rec['qa_source'] = build_qa(
            rec['html'], rec['title'], rec['description'], rec['slug'], curated_qa, rec['file_path']
        )
    return records


def update_page(rec):
    html_text = rec['html']
    original = html_text

    # 1) title / description（仅在缺失或重复修复时改写；正常情况下保持原样）
    if rec['current_title'] != rec['title']:
        new_title_tag = f'<title>{esc_text(rec["title"])}</title>'
        if re.search(r'<title\b[^>]*>.*?</title\s*>', html_text, re.IGNORECASE | re.DOTALL):
            html_text = re.sub(
                r'<title\b[^>]*>.*?</title\s*>',
                lambda _m: new_title_tag,
                html_text,
                count=1,
                flags=re.IGNORECASE | re.DOTALL,
            )
        else:
            html_text = re.sub(
                r'</head\s*>',
                lambda m: f'  {new_title_tag}\n' + m.group(0),
                html_text,
                count=1,
                flags=re.IGNORECASE,
            )

    if rec['current_description'] != rec['description']:
        new_meta = f'<meta name="description" content="{esc_attr(rec["description"])}">'
        desc_re = re.compile(
            r'<meta\b(?=[^>]*\bname\s*=\s*["\']description["\'])[^>]*>',
            re.IGNORECASE,
        )
        if desc_re.search(head_slice(html_text)):
            html_text = desc_re.sub(lambda _m: new_meta, html_text, count=1)
        else:
            html_text = re.sub(
                r'</head\s*>',
                lambda m: f'  {new_meta}\n' + m.group(0),
                html_text,
                count=1,
                flags=re.IGNORECASE,
            )

    # 2) head 元数据块（先移除旧块 + 旧的 og/twitter meta，再插入新块）
    html_text = remove_marker_block(html_text, META_START, META_END)
    html_text = remove_unmanaged_head_social_meta(html_text)
    head_block = build_head_block(
        rec, rec['title'], rec['description'], rec['question'], rec['answer']
    )
    html_text = re.sub(
        r'</head\s*>',
        lambda m: head_block + m.group(0),
        html_text,
        count=1,
        flags=re.IGNORECASE,
    )

    # 3) 可见问答摘要（先移除旧块，再插到 </body> 前）
    html_text = remove_marker_block(html_text, SUMMARY_START, SUMMARY_END)
    summary_block = build_summary_block(rec['question'], rec['answer'])
    body_match = re.search(r'</body\s*>', html_text, re.IGNORECASE)
    if body_match:
        pos = body_match.start()
        prefix = html_text[:pos]
        if prefix and not prefix.endswith('\n'):
            summary_block = '\n' + summary_block
        html_text = prefix + summary_block + html_text[pos:]
    else:
        html_text = html_text + ('\n' if not html_text.endswith('\n') else '') + summary_block

    changed = html_text != original
    rec['html_new'] = html_text
    return changed


def main():
    parser = argparse.ArgumentParser(description='批量注入 demo 页 SEO/GEO 元数据')
    parser.add_argument(
        '--check',
        action='store_true',
        help='只检查是否需要更新，不写入文件',
    )
    args = parser.parse_args()

    site_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    script_dir = os.path.dirname(os.path.abspath(__file__))
    curated_qa = load_curated_qa(script_dir)
    records, missing = load_existing_demos(site_root)
    plan_metadata(records, curated_qa)

    changed = 0
    for rec in records:
        if update_page(rec):
            changed += 1
            if not args.check:
                with open(rec['file_path'], 'w', encoding='utf-8', newline='') as f:
                    f.write(rec['html_new'])

    action = '待更新' if args.check else '已更新'
    print(f'✓ 扫描 demo 页：{len(records)} 个（demos.json 中 {len(records) + len(missing)} 条）')
    if missing:
        print(f'⚠ demos.json 中 {len(missing)} 条对应页面不存在，已跳过：')
        for item in missing:
            print(f'  - {item["href"]} （{item["title"]}）')
    concl = sum(1 for r in records if r.get('qa_source') == 'body_conclusion')
    rewrite = sum(1 for r in records if r.get('qa_source') == 'body_rewrite')
    print(f'✓ 问答来源：正文结论/公式/事实 {concl} 页，功能/流程改写 {rewrite} 页')
    print(f'✓ {action}：{changed} 个页面，未变化：{len(records) - changed} 个')
    if args.check:
        return 1 if changed else 0
    return 0


if __name__ == '__main__':
    sys.exit(main())
