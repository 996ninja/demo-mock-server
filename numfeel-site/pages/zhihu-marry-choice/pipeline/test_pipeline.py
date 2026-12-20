"""Regression tests for the stance classifier and the generated report data.

Run from the pipeline directory:
    python3 -m unittest discover -s . -p 'test_*.py'
"""
import json
import os
import pathlib
import unittest

import classifier

ROOT = pathlib.Path(__file__).resolve().parent
PAGE = ROOT.parent
RAW_DIR = pathlib.Path(os.environ.get(
    "ZHIHU_MARRY_RAW_DIR",
    PAGE.parents[3] / "temp" / "zhihu-question-1949074584109299266",
))


class CleanHtmlTest(unittest.TestCase):
    def test_paragraphs_and_entities(self):
        raw = '<p>第一段&nbsp;文字</p><p>第二段<br/>换行 &amp; 结束</p>'
        text = classifier.clean_html(raw)
        self.assertIn('第一段 文字', text)
        self.assertIn('第二段\n换行 & 结束', text)
        self.assertNotIn('<p>', text)

    def test_empty(self):
        self.assertEqual(classifier.clean_html(''), '')
        self.assertEqual(classifier.clean_html(None), '')


class StanceRegressionTest(unittest.TestCase):
    """Each case is a minimal or trimmed real answer that once broke a rule."""

    def assertStance(self, text, expected, meme=False, split=False, rich=False):
        result = classifier.classify_text(text)
        self.assertEqual(result['primary'], expected, msg=result)
        if meme:
            self.assertTrue(result['meme_flag'])
        if split:
            self.assertTrue(result['split_choice'])
        if rich:
            self.assertTrue(result['rich_conditional'])
        return result

    # ── 全都要：保留真阳性 ───────────────────────────────
    def test_true_both(self):
        self.assertStance(
            '你都说我有钱了，我就不能两个都娶吗？\n不是说我贪心，只是不忍辜负她俩。\n'
            '一三五亦菲，二四六景甜，星期天我们仨', '全都要')
        self.assertStance('成年人不做选择，两个都要', '全都要')
        self.assertStance('小孩子才做选择，成年人全都要', '全都要')
        self.assertStance('我全都要', '全都要')
        self.assertStance('有钱了两个都要呀。', '全都要')
        self.assertStance('肯定是都要啊。', '全都要')
        self.assertStance('成年人不做选择题，这两个我都要。', '全都要')

    def test_meme_confirmations_are_both(self):
        self.assertStance('小孩子才做选择。', '全都要')
        self.assertStance('小朋友才做选择题', '全都要')
        self.assertStance('成年人是不做选择题的。', '全都要')
        self.assertStance('小孩子才做选择，像我这种大人，当然是都要！', '全都要')

    # ── 全都要：跨题、否定、反悔、其他名单都排除 ─────────
    def test_other_people_are_not_both(self):
        # 663 赞误判：讲的是长泽雅美和新垣结衣，顺带提到娶景甜的成本。
        self.assertStance(
            '我要是有娶景甜的钱，我就一三五长泽雅美，二四六新垣结衣', '不选这两位')
        self.assertStance(
            '假如我有钱了，我一定要把肖战泡到手。目前的计划是一三五肖战，二四六张凌赫。',
            '不选这两位')
        self.assertStance('一三五郭美美，二四六翟欣欣。周日和兽兽。这三个才是我最想娶的。', '不选这两位')
        self.assertStance('又做选择题\n难道标准答案不是连带高圆圆刘涛全要嘛', '不选这两位')
        self.assertStance('刘诗诗，刘亦菲，刘涛，刘浩存\n四个一起娶了。。。。。', '不选这两位')
        self.assertStance(
            '人家西门小恨恨作为一个女人有钱了都敢喊琼瑶两大男主焦恩俊和刘德凯一起陪她拍电视剧啊！\n'
            '成年人不做选择、全都要不好吗？', '不选这两位')

    def test_not_choosing_is_not_both(self):
        self.assertStance('有钱人不结婚，也不做选择。', '不选这两位')
        self.assertStance('有钱人不做选择。除非是不够有钱。', '不选这两位')
        self.assertStance('成年人不做选择，更不要幻想哪些不着边际事情！', '不选这两位')

    def test_regret_overrides_both(self):
        self.assertStance(
            '成年人不做选择，两个都要！呃…我反悔了，都四十好几了！我选年轻的摇一摇，我要打十个！',
            '不选这两位')
        self.assertStance('全收集玩家而已。', '未明确')

    # ── 顺口溜：整句和换行版本都不算选景甜 ───────────────
    def test_proverb_never_counts_as_jingtian(self):
        self.assertStance('有菲选菲，无菲选圆，无菲无圆，就选景甜。', '未明确', meme=True)
        self.assertStance('有菲选菲，\n无菲选圆，\n无菲无圆，\n就选景甜 。', '未明确', meme=True)
        self.assertStance('有菲选菲，无菲选圆，没菲没圆选景甜', '未明确', meme=True)
        self.assertStance('有菲选菲无菲选甜', '未明确', meme=True)
        # 顺口溜后面作者补了自己的真实选择，仍应识别为真实选择。
        self.assertStance('有菲选菲，无菲选圆，无菲无圆选景甜。所以我选景甜，同时也接受调剂。', '景甜', meme=True)

    # ── 明确选边：真阳性 ─────────────────────────────────
    def test_clear_picks(self):
        self.assertStance('如果非要二选一，我选刘亦菲。', '刘亦菲')
        self.assertStance('如果必须在她们两个中间选一个且对方能答应的情况下，我选景甜。', '景甜')
        self.assertStance('回归主题，我选景甜吧，还是好看的。刘亦菲到底哪里好看了', '景甜')
        self.assertStance('很不要脸的回答，我选刘亦菲。就张继科身上那些事，景甜的智商和人品有问题。', '刘亦菲')
        self.assertStance('当然会是景甜。因为钱可以打动她，而刘亦菲已经不是钱能打动的了。', '景甜')

    def test_short_name_only_when_standalone(self):
        self.assertStance('刘', '刘亦菲')
        self.assertStance('选刘，瘦马那个。', '刘亦菲')
        # 刘晓莉（刘亦菲母亲）不是刘亦菲。
        self.assertStance('我会娶刘晓莉。', '不选这两位')
        self.assertStance('看着刘涛就想选刘涛老师吧。', '不选这两位')

    # ── 明确选边：否定、反问、他者、条件、分维度 ─────────
    def test_negation_after_hypothesis(self):
        self.assertStance('如果我真能娶刘亦菲，那么我会选择不娶刘亦菲。', '不选这两位')
        self.assertStance('如果我有钱了，我谁也不娶。颜值上，我个人还是喜欢刘亦菲一些。', '不选这两位')
        self.assertStance(
            '但是真的我要有钱到可以娶刘亦菲了（当然，有钱也不一定能娶到她），我想我会把这个钱拿出来，捐给中国医学科学院。'
            '至于亦菲，就让她继续在我的脑海里陪伴我就好了。', '未明确')
        self.assertStance('她俩都是18岁的话，当然选刘亦菲。现在嘛，我想选个18的。', '不选这两位')
        # 条件句成立时确实选她、后面没有转向别人，仍算明确选边。
        self.assertStance('如果她们都是普通人的话，我会选刘亦菲。', '刘亦菲')

    def test_rhetorical_question(self):
        self.assertStance('年终奖双份！这不比娶刘亦菲有意思？', '未明确')

    def test_third_person_and_cost_statements(self):
        self.assertStance(
            '我作为刘亦菲的粉丝，实话实说，大部分男人会选景甜当老婆，会把刘亦菲当女神！',
            '未明确')
        self.assertStance('娶景甜要花5000万', '未明确')
        self.assertStance('而我，会让刘亦菲娶景甜！', '未明确')
        self.assertStance('景甜只能算路人里稍微好一点的，刘亦菲惊为天人，两个人完全不是一个档次的。', '未明确')

    def test_conditional_and_dimension_split(self):
        self.assertStance('颜值选刘天仙，性格选富贵花。', '未明确', split=True)
        self.assertStance('如果我足够有钱，我选刘亦菲。如果我没那么有钱，我选景甜。', '刘亦菲', rich=True)
        self.assertStance(
            '真正的老钱，一定会选择刘亦菲。而新贵们，则总是更偏向于景甜了。', '未明确', split=True)

    def test_other_people_and_forced_scale(self):
        self.assertStance('刘涛老师吧，然后天天在家玩cosplay还不给知友看', '不选这两位')
        self.assertStance(
            '80后的A8再奢华老了也是老了，你都有机会选刘亦菲景甜了，为什么不试试杨超越王楚然田曦薇？',
            '不选这两位')


class GeneratedDataTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = json.loads((PAGE / 'report-data.json').read_text(encoding='utf-8'))

    def test_meta(self):
        meta = self.data['meta']
        self.assertEqual(meta['displayedAnswerCount'], 2572)
        self.assertEqual(meta['accessibleAnswers'], 2539)
        self.assertEqual(meta['normalAnswers'], 2516)
        self.assertEqual(meta['collapsedAnswers'], 23)
        self.assertEqual(meta['displayedAnswerCount'] - meta['accessibleAnswers'], 33)
        self.assertEqual(meta['totalVotes'], 79327)
        self.assertEqual(meta['memeAnswers'], 20)

    def test_category_totals(self):
        cats = {c['id']: c for c in self.data['categories']}
        self.assertEqual(sum(c['count'] for c in cats.values()), 2539)
        self.assertEqual(sum(c['votes'] for c in cats.values()), 79327)
        self.assertEqual(cats['reject']['count'], 1477)
        self.assertEqual(cats['unclear']['count'], 836)
        self.assertEqual(cats['liuyifei']['count'], 85)
        self.assertEqual(cats['jingtian']['count'], 81)
        self.assertEqual(cats['both']['count'], 60)
        self.assertEqual(cats['reject']['votes'], 59804)
        self.assertEqual(cats['liuyifei']['votes'], 4952)

    def test_explicit_and_sensitivity(self):
        explicit = self.data['explicit']
        sens = self.data['sensitivity']
        self.assertEqual(explicit['totalCount'], 166)
        self.assertEqual(explicit['totalVotes'], 5659)
        self.assertEqual(explicit['byCount'], {'jingtian': 81, 'liuyifei': 85})
        self.assertEqual(explicit['byVotes'], {'jingtian': 707, 'liuyifei': 4952})
        self.assertEqual(sens['topExplicitAnswer']['votes'], 4751)
        self.assertEqual(sens['excludingTopExplicit']['liuyifei'], 201)
        self.assertEqual(sens['excludingTopExplicit']['jingtian'], 707)
        self.assertEqual(sens['excludingTopExplicit']['total'], 908)
        self.assertGreater(sens['excludingTopExplicit']['jingtianShare'], 77.8)
        self.assertEqual(sens['top100Explicit'], {'liuyifei': 3, 'jingtian': 4})

    def test_top_slices(self):
        top = {s['total']: s['counts'] for s in self.data['topSlices']}
        self.assertEqual(len(top), 4)
        for total, rows in top.items():
            self.assertEqual(sum(rows.values()), total)
        self.assertEqual(top[10]['reject'], 9)
        self.assertEqual(top[10]['liuyifei'], 1)
        self.assertEqual(top[10]['unclear'], 0)
        self.assertEqual(top[50]['reject'], 33)
        self.assertEqual(top[100]['reject'], 62)

    def test_curated_excerpts_match_raw_text(self):
        """Every excerpt must be contiguous in the raw source (after whitespace normalization)."""
        raw_dir = RAW_DIR
        if not raw_dir.exists():
            self.skipTest('raw snapshot not present')
        raw_by_id = {}
        default_pages = json.loads((raw_dir / 'raw-default-full.json').read_text(encoding='utf-8'))
        for page in default_pages['pages']:
            for item in page['data']:
                raw_by_id[str(item['id'])] = classifier.clean_html(item['content'])
        for name in ('raw-collapsed-feeds.json', 'raw-latest.json'):
            payload = json.loads((raw_dir / name).read_text(encoding='utf-8'))
            for item in payload.get('items', []):
                raw_by_id.setdefault(str(item['id']), classifier.clean_html(item['content']))
        norm = lambda s: ''.join(s.split())
        for a in self.data['answers']:
            self.assertIn(a['id'], raw_by_id, f"missing raw {a['id']}")
            source = norm(raw_by_id[a['id']])
            for fragment in a['excerpt'].split('……'):
                fragment = fragment.strip()
                if not fragment:
                    continue
                # Quotation marks are sometimes added as a pair in excerpts; compare their inner text.
                clean_fragment = norm(fragment).strip('“”"')
                self.assertIn(clean_fragment, source,
                              f"excerpt drift for {a['id']} ({a['author']}): {fragment[:40]}")


if __name__ == '__main__':
    unittest.main(verbosity=2)
