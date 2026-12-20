"""Stance classifier for the Zhihu question 1949074584109299266 report.

The classifier only reads plain text. It returns a primary stance among
景甜 / 刘亦菲 / 全都要 / 不选这两位 / 未明确 and keeps the matched cues so the
report pipeline can be audited. It is intentionally conservative: unclear,
joke-only and off-topic answers stay in 未明确 instead of being forced to a side.
"""

import html
import re


def clean_html(h):
    """Convert an answer's HTML body into plain text.

    Args:
        h: Raw HTML content from the answer API, or an empty value.

    Returns:
        Plain text with paragraphs preserved as line breaks.
    """
    if not h:
        return ''
    h = re.sub(r'<br\s*/?>', '\n', h)
    h = re.sub(r'</(?:p|div|li|blockquote|h\d)>', '\n', h)
    h = re.sub(r'<[^>]+>', '', h)
    h = html.unescape(h)
    h = h.replace('\u200b','').replace('\xa0',' ')
    h = re.sub(r'[ \t]+', ' ', h)
    h = re.sub(r'\n\s*\n+', '\n', h)
    return h.strip()

JT = r'(?:景甜|景田|大甜甜|景甜姐姐)'
LYF = r'(?:刘亦菲|刘天仙|神仙姐姐|刘老师)'
# 单字“刘”只在后面不是汉字/字母时才算“刘亦菲”的简称，避免把“刘晓莉”“刘涛”算进来。
SHORT_LIU = r'刘(?![一-龥A-Za-z])'
PROVERB_RE = re.compile(r'有菲选菲|有菲娶菲|无菲选圆|无菲无圆|无菲圆圆|没菲选圆|有菲.*无菲|选菲.*无菲|无菲.*选圆')
CANDIDATE_CONTEXT_RE = re.compile(r'景甜|景田|大甜甜|刘亦菲|刘天仙|神仙姐姐|她俩|她们俩|这两位|这俩|这两个|两个女明星|两位女明星|二人')
OTHER_ROSTER_RE = re.compile(
    r'长泽雅美|新垣结衣|桥本环奈|有村架纯|前田敦子|石原里美|高圆圆|刘涛|刘诗诗|刘浩存|肖战|张凌赫|王一博|龚俊|杨洋|'
    r'郭美美|翟欣欣|兽兽|苏菲玛索|莫妮卡|安妮海瑟薇|张敏|李嘉欣|关之琳|郝蕾|万茜|柳岩|杨思敏|焦恩俊|刘德凯|'
    r'朱镇模|李濬荣|丁泽栋|孙锡久|妻夫木聪|朴宝剑|宋仲基|孔刘|李栋旭'
)
MORE_THAN_TWO_RE = re.compile(r'(?:四个|四名|四位|三个|三名|三位|五个|五名|五位|多个|多位|一批|一群|好多|若干).{0,8}(?:一起|都|全)?(?:娶|要|收|嫁)')

BOTH_RE = [
    r'全都要', r'全要(?:了|呗|啊|吧)?', r'两个都要', r'俩都要', r'两个都娶', r'俩都娶', r'都娶了', r'都娶回家', r'一起娶', r'两个一起', r'俩人一起', r'两人一起',
    r'通吃', r'两姐妹都', r'两位都(?:要|娶|选)', r'成年人.{0,8}都要',
    r'(?:全|全都|通通|统统|两个|俩|两位|她们|这些|两个我|我两个|二者|两个都)\s*都要(?:了|啊|吧|嘛)?(?=$|[。！!，,\n])',
    r'我都要(?:了|啊|吧|嘛)?(?=$|[。！!，,\n])', r'两个全(?:要|娶|选)',
    r'(?:肯定|当然|必须|反正|总之)(?:是|会)?\s*都要(?:啊|了|吧|嘛)?(?=$|[。！!，,\n])',
    r'^(?:都行|都可以|都挺好|都OK|都ok)[。！!~～\s]*$', r'一起收了', r'两个一起收', r'都收了', r'一并娶了?', r'都要不行吗', r'不能一起吗',
    r'俩人都娶', r'两个都娶吗', r'都娶吗', r'一起娶吗', r'一块娶了?', r'全收(?!集)(?:了|啦)?', r'一并收了', r'通通都要', r'统统都要',
]
INHERENT_TWO_RE = re.compile(r'^(?:两个|俩|两个我|我两个|(?:肯定|当然|必须|反正|总之)(?:是|会)?\s*都要)')

STRONG_BOTH_REJECT_RE = [
    r'(?:既)?(?:不会|不|不可能|不想|不能|不要|别)(?:娶|选)(?:景甜|景田|大甜甜|刘亦菲|刘天仙|神仙姐姐|她们|这俩|这两个|两位)[^。！？!?\n]{0,28}(?:也|同样|更|并)?(?:不会|不|不可能|不想|不能|不要|别)(?:娶|选)',
    r'不娶景甜[^。！？!?\n]{0,18}(?:也)?不娶刘亦菲', r'不娶刘亦菲[^。！？!?\n]{0,18}(?:也)?不娶景甜',
    r'(?:景甜|景田|大甜甜|刘亦菲|刘天仙|神仙姐姐|她们|这俩|这两个|两位)[^。！？!?\n]{0,24}(?:和|与|跟|、|或|或者)[^。！？!?\n]{0,24}(?:景甜|刘亦菲|刘天仙|神仙姐姐|她们|这俩|这两个|两位)[^。！？!?\n]{0,16}(?:都|全|谁|哪个|一个|两位)(?:不|没|看不上|不要|无感|不娶|不选|不合适|不喜欢)',
    r'(?:两个|俩|两位|两人|二者|她们|全都|统统|一律|一个都|哪个都|谁)(?:都)?(?:不娶|不选|不要|看不上|不感兴趣|无感|不合适|不喜欢|不考虑|不会娶|不会选)',
    r'都不(?:娶|选|要|考虑|喜欢|会|可能|需要|值得|是|想|打算|行|合适|适合)',
    r'两个都(?:太老|老了|老|看不上|无感|没兴趣|不合适|不行|是马蜂窝)', r'俩都(?:太老|老了|老|看不上|无感|没兴趣|不合适|不行)',
    r'两位都(?:太老|老了|老|看不上|无感|没兴趣|不合适|不行)', r'两位都(?:老|不行|不合适|看不上)',
    r'都(?:太老|老了|看不上|无感|不行|不合适|不要)', r'^(?:不会|不娶|不选|不要|不必|不用)[。！!，,\s]',
    r'(?:都|全|统统|一律)不要', r'一个也?不要', r'哪个都不', r'谁都不', r'谁也不(?:娶|选)|谁都不想(?:娶|选)|谁也不想(?:娶|选)|哪个都不(?:娶|选)|一个都不(?:娶|选)', r'谁也不会', r'谁都不会', r'谁要(?:娶|选)',
    r'两个都(?:不|没|看不上|无感|没兴趣|不合适|太老|老)', r'俩都(?:不|没|看不上|无感|没兴趣|不合适|太老|老)',
]
REJECT_RE = [
    r'都不(?:娶|选|要|考虑|喜欢|会|可能|需要|值得|是|想|打算|行|合适|适合)?', r'都别(?:选|娶)', r'不要', r'不考虑',
    r'^(?:不会|不娶|不选|不要|不必|不用|不感兴趣|没兴趣|无感)[。！!，,\s]', r'^(?:不会|不娶|不选)[。！!，,\s]*$',
    r'看不上', r'不会看上', r'看不上这俩', r'不会喜欢', r'不喜欢', r'无感', r'不感兴趣', r'没兴趣', r'不合适', r'不适合', r'不配', r'不娶', r'不选', r'不会娶', r'不会选',
    r'老阿姨', r'太老了?', r'都太老', r'两个都老', r'都老了', r'老女人', r'老姐姐', r'老鸨', r'大妈', r'中年妇女', r'半老', r'人老珠黄', r'年老色衰', r'半老徐娘',
    r'年纪太?大', r'年龄太?大', r'快40', r'都快40', r'四十岁', r'40岁', r'快四十', r'奔四', r'都40', r'两个40', r'都四十', r'老法拉利', r'二手车', r'过期', r'大龄', r'那么大年纪', r'这么大年纪',
    r'18岁', r'十八岁', r'刚满18', r'刚成年', r'二十岁', r'20岁', r'二十来岁', r'二十多', r'05后', r'10后', r'00后', r'大学生', r'女大', r'小姑娘', r'小女生',
    r'年轻姑娘', r'年轻女孩', r'年轻妹子', r'胶原蛋白', r'更年轻的', r'找个?更?年轻的', r'娶个?更?年轻的', r'找年轻的', r'娶年轻的', r'喜欢年轻的', r'年轻漂亮', r'年轻点',
    r'换一批年轻的', r'娱乐圈小花', r'小花旦?', r'找(?:个|一个)?(?:普通|正常|清白|干净|身家清白)', r'娶(?:个|一个)?(?:普通|正常|清白|干净|身家清白|年轻|更年轻|十八|18)',
    r'普通女孩', r'普通女人', r'普通人适合我', r'清白(?:的)?(?:女孩|姑娘|女生)', r'干净的(?:女孩|姑娘|女生)', r'高校.{0,6}(?:找|女孩|女生|大学生)',
    r'想娶.{0,6}年轻', r'为什么.{0,8}(?:不|还要)找(?:年轻|小姑娘|大学生)', r'为啥.{0,8}找(?:年轻|小姑娘|大学生)',
    r'为什么不(?:试试|换|考虑|找)|为啥不(?:试试|换|考虑|找)',
    r'我老婆', r'我媳妇', r'我妻子', r'我太太', r'自己老婆', r'现在的老婆', r'现在老婆', r'原配', r'发妻', r'糟糠', r'娶老婆', r'娶媳妇', r'娶个老婆', r'娶个媳妇',
    r'我.{0,6}老婆', r'还娶她', r'还娶我', r'继续和我现在老婆', r'不结婚', r'不婚', r'单身', r'独身', r'只恋爱', r'不领证', r'为什么要结婚', r'结婚干嘛', r'为啥要结婚',
    r'为什么要娶', r'为啥要娶', r'为啥娶', r'干嘛要娶', r'为什么还要娶', r'为啥还要娶', r'还想着娶', r'还玩什么', r'还选上了', r'还选什么', r'选什么选', r'娶什么娶', r'有啥好选', r'有什么(?:好选的|好选)', r'有啥可选的', r'选妃', r'选美',
    r'何必(?:娶|选)', r'何苦(?:娶|选)', r'不值得', r'没必要', r'不需要', r'看腻', r'祛魅', r'轮不到', r'轮得到', r'想娶就能娶', r'别人愿意嫁', r'愿不愿意嫁', r'不一定嫁', r'不是有钱就能', r'有钱就任你挑', r'有钱就能',
    r'为什么要选', r'为什么一定要', r'为什么非得', r'为什么必须', r'为啥非得', r'为啥非要', r'为什么非要', r'非得(?:二选一|选|娶)', r'非要(?:二选一|选|娶)', r'还做什么选择', r'做什么选择', r'还做选择', r'小孩子才做选择', r'不做选择',
    r'想屁吃', r'做梦', r'大白天.{0,6}梦', r'洗洗睡', r'梦里', r'脑子有病', r'有病才', r'神经病', r'幻想', r'执念', r'想啥呢', r'想多了', r'离谱', r'可笑', r'无聊', r'低俗', r'物化',
    r'及格', r'清醒', r'说明我还不够有钱', r'不够有钱', r'有钱.{0,8}不想女人', r'不想女人', r'只想.{0,4}钱', r'只想搞钱', r'先赚钱', r'先搞钱', r'先想.{0,8}有钱',
    r'换一批', r'换个', r'换一个', r'换人', r'等选单', r'选单.{0,8}出现', r'别人不行吗', r'不能是别人', r'为什么不能是', r'为啥不能是', r'什么女人不能找', r'不能找', r'大幂幂|杨幂|颖宝|赵丽颖',
    r'我(?:会|肯定|一定|还是|直接|果断|必须|只|就)?(?:选|娶|要)\s*(?:了)?(?:18|十八|二十|20|年轻|小姑娘|大学生|女大|别人|其他人)',
]
OTHER_SELECT_RE = [
    r'我[^\s，。！？!?]{0,6}(?:选|选择|娶|要)\s*(?:了)?([\u4e00-\u9fffA-Za-z0-9·]{2,8})',
    r'为什么不能是\s*([\u4e00-\u9fffA-Za-z0-9·]{2,6})',
    r'换(?:成|个|一个)\s*([\u4e00-\u9fffA-Za-z0-9·]{2,6})',
    r'还是(?:选|娶|要)?\s*([\u4e00-\u9fffA-Za-z0-9·]{2,8})',
    r'只能是\s*([\u4e00-\u9fffA-Za-z0-9·]{2,6})',
    r'我(?:还是)?(?:喜欢|想要|选)\s*([\u4e00-\u9fff]{2,6})',
    r'(?:肯定|一定|必须|就|还是|当然|果断|直接|不如|我)?\s*(?:选|选择|娶)\s*([\u4e00-\u9fff]{2,6})(?:[，。！!\s]|$|因为|吧|啊|呗|呀)',
]
OTHER_STOP = set(['择','择了','哪个','谁','什么','一个','这样','那样','这个','那个','出来','不了','景甜','景田','大甜甜','景甜姐姐','刘亦菲','刘天仙','神仙姐姐','刘老师','刘','老婆','媳妇','妻子','她','她们','你','我','自己','这样吧','这些','这种','两者','两个','人','的话','东西','美女','明星','女明星','不出来了','不出来','不知道','可以','不行','吧','啊','18','年轻','这','那','啥','哪个都','谁啊','她俩','她们俩','其他的','别人','其他人','择杨超越','择景甜','择刘亦菲','择刘','是','要','钱','自由','自己过','想','不选','不娶','都不要','不结婚','单身','做梦','他','它','我们的','我们的错','错','问题','你妈','你爸','一个亿','十个八个','很多','更多'])

def clause_before(text, idx, window=16):
    pre = text[max(0, idx-window):idx]
    return re.split(r'[。！？!?\n；;]', pre)[-1]

NEG_ADVERB_RE = re.compile(r'(?:不|别|没|没有|未|从未|并没有|不会|不可能|不想|不能|不要|不打算|不考虑|绝不会|绝不|决不|休想|别想|妄想|做梦|幻想|奢望|痴心妄想|想得美|傻缺|傻子|蠢货|有病|神经病|脑子进水|谁|哪|哪个|谁会|凭什么|凭啥|为啥|为什么|干嘛|何必|何苦|难道|是否|怎么会|怎么可能|还敢|咋会|哪会|哪敢|没想|没想要|没有想|没打算|没真的|不会去|不可能会)(?:真的|会|去|要|再|也|都|还|敢|能|可能|想要|想|打算|配|有那么|是)?\s*$')

def neg_before(text, idx, window=14):
    pre = clause_before(text, idx, window)
    if NEG_ADVERB_RE.search(pre[-12:]): return True
    # explicit counterfactual / dismissive lead within the same clause
    if re.search(r'(?:不会|不可能|不可能会|绝不会|绝不|不想|不能|不打算|不考虑|拒绝|绝不会去|凭什么|为什么|为啥|干嘛|何必|何苦|怎么会|怎么可能|妄想|奢望|痴心妄想|傻缺|傻子|蠢货|有病|神经病|脑子进水)', pre): return True
    return False

def overridden_by_contrast(text, idx, side):
    name = JT if side=='jt' else LYF
    other = LYF if side=='jt' else JT
    end = min(len(text), idx+170)
    seg = text[idx:end]
    # Only treat the hit as a concessive clause when a concessive lead precedes it nearby,
    # or when a later contrast explicitly negates / replaces the choice.
    pre = text[max(0, idx-45):idx]
    pre = re.split(r'[。！？!?\n]', pre)[-1]
    has_concessive = bool(re.search(r'虽然|虽说|尽管|哪怕|即使|本来|原本|按理|一般应该|确实|当然想|肯定想|肯定无脑|确实喜欢', pre))
    m = re.search(r'(?:但是|但|不过|可是|然而|只是|结果)', seg[1:])
    if not m: return False
    after = seg[1+m.end():1+m.end()+100]
    # if the later clause clearly picks this same candidate, don't override
    if re.search(r'(?:还是|就|肯定|当然|必须|我)?\s*(?:选|娶|要)\s*(?:了)?\s*' + name, after) and not re.search(r'还是(?:选择|选)\s*(?!' + name + r')', after): return False
    strong = r'(?:请停止|不需要|没必要|为什么必须|为什么不能|为什么非得|为啥非得|不娶|不选|不会娶|不会选|不配|不合适|滚|换一|换个|换人|' + r'(?:还是|就|果断|直接)?\s*(?:选|选择|娶)\s*(?:了)?\s*(?!' + name + r')' + r'[\u4e00-\u9fff]{2,6}|' + r'(?:选|娶)\s*(?:了)?\s*' + other + ')'
    if re.search(strong, after): return True
    if has_concessive:
        cues = r'(?:不娶|不选|不会|不要|不能|不配|不合适|为什么必须|为什么不能|为什么非得|为啥非得|干嘛|何必|何苦|请停止|不需要|没必要|老|年轻|18|二十|换一|换个|其他|杨超越|战鹰|刘涛|高圆圆|赵今麦|田曦薇|白鹿|王楚然|陈都灵|秦岚|毛晓彤|李宇春|刘楚恬|20\d\d年|梦想|做梦|醒醒|洗洗睡|算了吧|算了|拉倒|去球)'
        if re.search(cues, after): return True
    return False

def score_candidate(text, side):
    name = JT if side=='jt' else LYF
    other = LYF if side=='jt' else JT
    score=0; hits=[]

    def turns_to_younger(start, end):
        """条件句里选了她，但紧接着说现在要选更年轻的，不算明确选边。"""
        pre = clause_before(text, start, 40)
        if not re.search(r'的话|如果|要是|假如|假设|万一', pre):
            return False
        after = text[end:end+80]
        return bool(re.search(
            r'(?:现在|如今|现实|实际上|但是|不过|可惜|毕竟|转头|结果).{0,30}(?:选|娶|找|要)(?:个|一个)?(?:18|十八|20|二十|年轻|更年轻|更小|小姑娘)',
            after))

    pat = re.compile(r'(?:选|择|选择|娶|要|喜欢|偏向|倾向|投|支持|pick|无脑选|无脑|认准|锁定)\s*(?:了)?\s*' + name)
    for m in pat.finditer(text):
        if neg_before(text, m.start(), 14): continue
        # “大部分男人会选景甜”是转述他人；“让刘亦菲娶景甜”是调侃，都不是本人选边。
        pre_clause = clause_before(text, m.start(), 14)
        if re.search(r'(?:大部分|多数|很多|许多|一些|某些)?(?:男人|男性|女人|女性|人们|大家|网友|观众|别人|他们|她们|普通人|有钱人|富豪|新贵|老钱|粉丝|男生|女生|受众)(?:们)?(?:会|都|也|一般|大概率|通常|基本上|多半|肯定|更是)?\s*$', pre_clause): continue
        if re.search(r'(?:让|叫|逼|请|安排)\s*(?:刘亦菲|刘天仙|神仙姐姐|景甜|景田|大甜甜)\s*$', pre_clause): continue
        # “不比娶刘亦菲有意思？”这类反问不是在选她。
        if re.search(r'(?:不比|不如|哪有|胜过|比得上)\s*$', clause_before(text, m.start(), 10)): continue
        if overridden_by_contrast(text, m.start(), side): continue
        tail = text[m.end():m.end()+20]
        wide_tail = text[m.end():m.end()+96]
        if re.search(r'捐给|捐出去|捐掉|捐了|捐给|捐款', wide_tail) and not re.search(r'不捐|不是说要捐', wide_tail): continue
        if re.search(r'至于\s*(?:她|亦菲|刘亦菲|天仙|景甜)[^。！？\n]{0,24}(?:脑海|梦里|心里|回忆|祝福)', wide_tail): continue
        if turns_to_younger(m.start(), m.end()): continue
        if re.search(r'^\s*(?:[，,、]\s*)?(?:还是|或|或者|和|与|跟|、)?\s*' + other, tail): continue
        if re.search(r'^\s*(?:(?:吧|啊|呀|嘛|呗)[，,、\s]*)?还是\s*(?:选|娶|要)?\s*' + other, tail): continue
        if re.search(r'^\s*(?:的)?(?:她|他)?\s*(?:妈妈|妈|女儿|粉丝|老公|男友|爸爸|母亲)', tail): continue
        # “有娶景甜的钱，就去娶别人”不是在选景甜。
        if re.search(r'^的(?:钱|资本|彩礼|成本|费用|本钱)', tail): continue
        if re.search(r'^(?:要花|需要花|得花|需要[0-9一二三四五六七八九十百千万]+|要[0-9一二三四五六七八九十百千万]+)', tail): continue
        if re.search(r'^(?:想都不敢想|不敢想|娶不到|轮不到|高攀|看不上我|看不上咱|不一定|未必|做梦|妄想|是在做梦)', tail): continue
        # “如果能娶刘亦菲，我会选择不娶刘亦菲”：后面的否定覆盖前面的假设。
        if re.search(r'(?:不|不会|不想|不能|不愿|没想要?|没打算|选择不|决定不|坚决不|绝不)(?:会|再|去|要|打算)?\s*(?:娶|选|嫁)\s*' + name, text[m.end():m.end()+48]): continue
        m2 = re.search(r'([\u4e00-\u9fff]{2,4})(?:更好|更合适|更漂亮|更香|更美)', tail)
        if m2 and not re.search(r'景甜|景田|大甜甜|刘亦菲|刘天仙|神仙姐姐|她|这个|那个|这里|那里|这款|这种|那样|这样', m2.group(1)): continue
        weight = 1 if m.group(0).startswith('喜欢') else 2
        score += weight
        hits.append(('direct', m.group(0), text[max(0,m.start()-10):m.end()+10].replace('\n',' ')))
    if side=='jt':
        pat_j = re.compile(r'还是\s*景(?!甜|田|区|点|观|色|气|象|物|况|致|明|亮|阳|山|水|天|地|德|行|仰|止|幕|片|别)\s*(?:吧|啊|呀|嘛)?(?=[，,。！!\s]|$)')
        for m in pat_j.finditer(text):
            if neg_before(text, m.start(), 10) or overridden_by_contrast(text, m.start(), side): continue
            score += 2; hits.append(('direct_short_j', m.group(0), text[max(0,m.start()-8):m.end()+8].replace('\n',' ')))
    if side=='lyf':
        pat_s = re.compile(r'(?:选|娶|要|喜欢|偏向|倾向|投|支持|无脑选|无脑|认准)\s*(?:了)?\s*' + SHORT_LIU)
        for m in pat_s.finditer(text):
            if neg_before(text, m.start(), 14): continue
            if re.search(r'(?:不比|不如|哪有|胜过|比得上)\s*$', clause_before(text, m.start(), 10)): continue
            if overridden_by_contrast(text, m.start(), side): continue
            tail=text[m.end():m.end()+12]
            if re.search(r'^\s*还是', tail): continue
            if re.search(r'^(?:想都不敢想|不敢想|娶不到|轮不到|高攀|看不上我|看不上咱|不一定|未必|做梦|妄想)', tail): continue
            score += 2
            hits.append(('direct_short', m.group(0), text[max(0,m.start()-10):m.end()+10].replace('\n',' ')))
    pat_assert = re.compile(r'(?:必须|肯定|一定|当然|绝对|必然|当然会|肯定会|一定会|就会|那就是|那就|只能是|只有|只可能是|应该是|无疑是|还得是|还得|还是得|最后是|最终是|我站)\s*(?:是|选|娶|要)?\s*(?:了)?\s*' + name)
    for m in pat_assert.finditer(text):
        if neg_before(text, m.start(), 8): continue
        if overridden_by_contrast(text, m.start(), side): continue
        if turns_to_younger(m.start(), m.end()): continue
        tail=text[m.end():m.end()+12]
        if re.search(r'还是|或|或者', tail[:6]) and re.search(other, tail): continue
        if re.search(r'^\s*(?:和|与|跟|、)?\s*' + other, tail): continue
        if re.search(r'^\s*(?:你|您|姐妹|宝)?(?:也|也请|千万别)?(?:不要|别|不用|不必)(?:太)?(?:伤心|难过|灰心|在意|气馁)', tail): continue
        score += 2
        hits.append(('assert', m.group(0), text[max(0,m.start()-6):m.end()+8].replace('\n',' ')))
    m=re.match(r'^\s*' + name + r'\s*(?:吧|啊|呀|嘛|呗|哦)?\s*(?:[。！!，,、\n]|$)', text)
    if m:
        rest=text[m.end():m.end()+30]
        if not re.search(r'算了|不行|不配|不好|太老|老阿姨|不合适|不喜欢|就算|不要|不选|不娶|比不过|输|没兴趣|不感兴趣|不怎么样|一般|老了|跟|和|与|都是', rest):
            if not overridden_by_contrast(text, m.start(), side):
                score += 2; hits.append(('standalone', m.group(0), rest.replace('\n',' ')))
    if side=='lyf':
        m=re.match(r'^\s*' + SHORT_LIU + r'\s*(?:吧|啊|呀|嘛)?\s*[。！!，,、\n]', text)
        if m and not overridden_by_contrast(text, m.start(), side):
            score += 2; hits.append(('standalone_short', m.group(0), text[:30].replace('\n',' ')))
    if re.fullmatch(r'\s*' + name + r'\s*[!！。.~～]*\s*', text):
        score += 2; hits.append(('only', text, text))
    if side=='lyf' and re.fullmatch(r'\s*' + SHORT_LIU + r'\s*[!！。.~～]*\s*', text):
        score += 2; hits.append(('only_short', text, text))
    pat2 = re.compile(name + r'[^。！？!?\n]{0,9}(?:更好一点|好一点|更合适|更适合|更胜一筹|胜出|赢了|胜在|强于|强多了|好多了|更适合做老婆|更适合当老婆|更贤惠|更接地气|当老婆更合适|适合当老婆|更好|更美|更漂亮)')
    for m in pat2.finditer(text):
        seg=m.group(0)
        if re.search(r'算了|就算了|不行|不配|不好|太老|老阿姨|不合适|不喜欢|就算|虽然|不适合|不如|比不过|输|没兴趣|不感兴趣|的选择|的伴侣|的婚姻|作品|事业|未来|发展', seg): continue
        if re.search(r'只能算|最多算|勉强算|顶多算|不过是|只是', seg): continue
        if neg_before(text, m.start(), 8): continue
        if overridden_by_contrast(text, m.start(), side): continue
        ob=re.search(r'(?:^|[，,。；;、])([\u4e00-\u9fff]{2,4})(?:更好|更漂亮|更美|更合适|更适合|更胜一筹|好一点|更好一点)$', seg)
        if ob and not re.search(r'景甜|景田|大甜甜|刘亦菲|刘天仙|神仙姐姐|她|这个|那个|这款|这样|那样', ob.group(1)): continue
        pre=text[max(0,m.start()-16):m.start()]
        if re.search(r'比\s*' + other + r'\s*$', pre[-12:]): continue
        if re.search(r'比不过|输给|不如', pre[-10:]): continue
        score += 1
        hits.append(('pred', m.group(0), text[max(0,m.start()-8):m.end()+8].replace('\n',' ')))
    pat3 = re.compile(name + r'[^。！？!?\n]{0,10}比\s*' + other + r'[^。！？!?\n]{0,10}(?:好|强|美|漂亮|合适|适合|贤惠|接地气|胜|赢|优秀|强多了|好多了|有气质|耐看)')
    for m in pat3.finditer(text):
        seg=m.group(0)
        if re.search(r'不比|不如|没有|没|输|比不过|的选择|的伴侣|作品', seg): continue
        if overridden_by_contrast(text, m.start(), side): continue
        score += 2; hits.append(('compare', m.group(0)[:60], m.group(0)))
    pat4 = re.compile(other + r'[^。！？!?\n]{0,14}(?:比不过|输给|输|比不上|不如)\s*' + name)
    for m in pat4.finditer(text):
        seg=m.group(0)
        if re.search(r'的选择|的伴侣|作品|粉丝|演技|事业|未来|发展|名气|流量|热度', seg): continue
        if overridden_by_contrast(text, m.start(), side): continue
        score += 2; hits.append(('other_loser', seg[:60], text[max(0,m.start()-10):m.end()+10].replace('\n',' ')))
    pat5 = re.compile(name + r'[^。！？!?\n]{0,14}(?:险胜|小胜|战胜|击败|赢了|胜了|胜过|赢过|打败)\s*' + other)
    for m in pat5.finditer(text):
        seg = m.group(0)
        if re.search(r'粉丝|演技|事业|未来|发展|名气|流量|热度|作品', seg): continue
        if overridden_by_contrast(text, m.start(), side): continue
        score += 2; hits.append(('compare_win', seg[:60], text[max(0,m.start()-10):m.end()+10].replace('\n',' ')))
    return score, hits

def count_re(text, pats):
    hits=[]
    for p in pats:
        for m in re.finditer(p, text, re.I): hits.append(m.group(0))
    return hits

def classify_text(text):
    """Classify one plain-text answer.

    Args:
        text: Plain-text answer body (``clean_html`` output).

    Returns:
        A dict with ``primary`` stance, candidate scores, matched cues and flags.
    """
    t_raw = text
    # Remove the well-known ranking proverb sentences so they don't get read as a literal 景甜 pick.
    meme_flag=False
    parts=re.split(r'(?<=[。！？!?\n])', t_raw)
    kept=[]
    for sent in parts:
        stripped = sent.strip()
        if stripped and PROVERB_RE.search(sent):
            meme_flag=True
            # keep any explicit tail after a full stop inside this segment (usually already split)
            continue
        # 换行的顺口溜常被拆成“就选景甜”等尾巴，整行丢弃，避免误当字面选择。
        if meme_flag and re.fullmatch(r'(?:就|才|干脆|直接|还是|再|然后|最后)?\s*(?:(?:选|娶|挑)\s*)?(?:景甜|景田|甜|井甜)\s*[。！!？?，,\s]*', stripped):
            continue
        if meme_flag and re.fullmatch(r'(?:无|没)菲.{0,4}(?:圆圆|圆|就圆|就甜|无圆|选甜|选景甜)[，,。！!？?\s]*', stripped):
            continue
        kept.append(sent)
    t=''.join(kept).strip()
    both_hits=[]
    for p in BOTH_RE:
        for m in re.finditer(p,t,re.I):
            pre=clause_before(t,m.start(),8)
            if re.search(r'(?:不|别|没|谁|哪)\s*$', pre): continue
            if re.search(r'不(?:要|娶|选|能|会|行|可以)', m.group(0)): continue
            if re.search(r'^(?:不|别|没|谁|哪)', t[m.start():m.start()+2]): continue
            after=t[m.end():m.end()+80]
            cm=re.search(r'(?:但是|但|不过|可是|然而|只是)', after)
            if cm and re.search(r'错|不对|有问题|物化|商品|可笑|离谱|为什么|凭啥|凭什么|不行|恶臭', after[cm.end():cm.end()+60]): continue
            if re.search(r'反悔|开玩笑|玩笑|算了吧|不要了|不选了|太老|老了|年轻|18岁|十八岁|二十岁|20岁', after[:45]): continue
            matched = m.group(0)
            ctx = t[max(0, m.start()-48):min(len(t), m.end()+48)]
            near_ctx = t[max(0, m.start()-16):min(len(t), m.end()+24)]
            inherent_two = bool(INHERENT_TWO_RE.match(matched))
            # “全都要 / 一起娶”不能离开题目语境：如果周围在说别的明星或四个以上的人，不算。
            if MORE_THAN_TWO_RE.search(near_ctx): continue
            if OTHER_ROSTER_RE.search(ctx) and not inherent_two: continue
            if not inherent_two and not CANDIDATE_CONTEXT_RE.search(ctx) and len(t) > 30: continue
            both_hits.append(matched)
    # “小孩子才做选择 / 成年人全都要”这类玩梗，只在语义明确指向两者时才计。
    meme_actor = re.search(r'(?:小孩子|小朋友|小孩|成年人|大人).{0,10}(?:才做选择(?:题)?|做选择题|不做选择(?:题)?)', t)
    if meme_actor and not re.search(r'(?:不结婚|不娶|不选|谁也不)', t):
        actor_after = t[meme_actor.end():meme_actor.end()+32]
        actor_ctx = t[max(0, meme_actor.start()-48):min(len(t), meme_actor.end()+48)]
        clear_positive = bool(re.search(r'都要|全要|全都要|都娶|两个|一起|绝不选一个|不做选择(?!题)', actor_after))
        bare_meme = bool(re.fullmatch(r'[。！!~～\s]*(?:(?:的|啦|呀|吧)[。！!~～\s]*)?', actor_after)) and len(t) <= 16
        if (clear_positive or bare_meme) \
                and not re.search(r'反悔|开玩笑|玩笑|算了|不要了|不选了|更不要|不要幻想|做梦|醒醒', actor_after) \
                and not OTHER_ROSTER_RE.search(actor_ctx) \
                and (CANDIDATE_CONTEXT_RE.search(actor_ctx) or len(t) <= 30):
            both_hits.append(meme_actor.group(0))
    both_positive = 1 if both_hits else 0
    strong_hits=count_re(t, STRONG_BOTH_REJECT_RE)
    rej_hits=count_re(t, REJECT_RE)
    jt_score,jt_hits=score_candidate(t, 'jt')
    lyf_score,lyf_hits=score_candidate(t, 'lyf')
    other_hits=[]
    for p in OTHER_SELECT_RE:
        for m in re.finditer(p,t):
            val=m.group(1) if m.groups() else ''
            if not val: continue
            val=val.lstrip('择')
            if val in OTHER_STOP: continue
            if re.match(r'^(?:景甜|景田|大甜甜|刘亦菲|刘天仙|神仙姐姐|刘老师)', val): continue
            if val == '刘': continue
            if neg_before(t, m.start(), 10): continue
            other_hits.append(m.group(0))
    # “刘晓莉”“刘涛老师吧”这类第三人称回答，归入其他对象。
    lead_other = re.match(r'^\s*([\u4e00-\u9fff]{2,4}?)(?:老师|姐姐|阿姨|同学|导演|老板)?\s*(?:吧|啊|呀|呗)(?=[，,。！!\s]|$)', t)
    if lead_other:
        val = lead_other.group(1)
        if val not in OTHER_STOP and not CANDIDATE_CONTEXT_RE.fullmatch(val) and val not in ('都行', '可以', '随便', '算了', '拉倒', '不好说', '看情况', '无所谓', '必须', '肯定', '不知道'):
            other_hits.append(lead_other.group(0))
    roster = OTHER_ROSTER_RE.search(t)
    if roster:
        other_hits.append(roster.group(0))
    # “颜值选刘天仙，性格选富贵花”是按维度各选一个，不能算成偏向某一位。
    split_choice = False
    face_pick = re.search(r'(?:颜值|长相|外貌|脸蛋|脸)\s*(?:上)?\s*(?:选|是|投给?|喜欢)\s*(刘亦菲|刘天仙|神仙姐姐|景甜|富贵花)', t)
    trait_pick = re.search(r'(?:性格|人品|内在|三观)\s*(?:上)?\s*(?:选|是|投给?|喜欢)\s*(刘亦菲|刘天仙|神仙姐姐|景甜|富贵花)', t)
    if face_pick and trait_pick:
        face_side = 'jt' if face_pick.group(1) in ('景甜', '富贵花') else 'lyf'
        trait_side = 'jt' if trait_pick.group(1) in ('景甜', '富贵花') else 'lyf'
        split_choice = face_side != trait_side
    # 按“老钱 / 新贵”分组给出两套偏好，属于条件分析，不算作者本人明确选边。
    if re.search(r'(?:老钱|老派富豪|真正的有钱人).{0,160}(?:选择|更?偏向于?|更?倾向?于?|更喜欢|更?偏好|选)\s*' + LYF, t, re.S) \
            and re.search(r'(?:新贵|暴发户).{0,200}(?:选择|更?偏向于?|更?倾向?于?|更喜欢|更?偏好|选)\s*' + JT, t, re.S):
        split_choice = True
    # “足够有钱选刘亦菲；没那么有钱选景甜”是附带条件的两套答案，题面问的是有钱，归刘亦菲。
    rich_conditional = bool(
        re.search(r'(?:足够|非常|很|特别|真的)有钱[^。！？\n]{0,18}(?:选|娶)\s*' + LYF, t)
        and re.search(r'(?:没|没有|不那么|不够|不太)(?:那么|足够)?有钱[^。！？\n]{0,18}(?:选|娶)\s*' + JT, t)
    )
    forced = bool(re.search(
        r'(?:非要|非得|必须|实在要|真要|硬要|硬选|退一万步|单选题|只能).{0,16}(?:二选一|选一个|从.{0,12}(?:中)?选|选|娶)'
        r'|(?:如果|要是|假如|万一).{0,18}(?:只能|非得|非要|必须).{0,12}(?:二选一|选一个|选|娶)'
        r'|二选一.{0,12}(?:的话|我|那|就|选|娶)|如果.{0,10}只能选', t))
    if both_positive>0:
        primary='全都要'
    elif len(strong_hits)>0 and not forced:
        primary='不选这两位'
    elif split_choice:
        primary='未明确'
    elif rich_conditional:
        primary='刘亦菲'
    elif jt_score>lyf_score and jt_score>0:
        primary='景甜'
    elif lyf_score>jt_score and lyf_score>0:
        primary='刘亦菲'
    elif len(rej_hits)>0 or len(strong_hits)>0 or len(other_hits)>0 or re.search(r'(?:18岁|十八岁|二十岁|20岁|05后|00后|年轻姑娘|年轻女孩|年轻妹子|大学生|女大|小姑娘|小花旦?|普通人|身家清白|清白(?:的)?(?:女孩|姑娘)|干净(?:的)?(?:女孩|姑娘)|我老婆|我媳妇|我太太|我妻子|不结婚|单身|不婚|看不上|无感|不感兴趣|不喜欢)', t):
        primary='不选这两位'
    else:
        primary='未明确'
    return {
        'primary': primary,
        'jt_score': jt_score,
        'lyf_score': lyf_score,
        'both_cnt': both_positive,
        'split_choice': split_choice,
        'rich_conditional': rich_conditional,
        'rej_cnt': len(rej_hits) + len(strong_hits),
        'strong_both': len(strong_hits) > 0,
        'forced': forced,
        'meme_flag': meme_flag,
        'jt_hits': jt_hits[:5],
        'lyf_hits': lyf_hits[:5],
        'both_hits': both_hits[:5],
        'rej_hits': (strong_hits + rej_hits + other_hits)[:8],
    }
