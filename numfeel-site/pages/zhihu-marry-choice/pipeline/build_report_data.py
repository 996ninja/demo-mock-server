#!/usr/bin/env python3
"""Build the static data bundle for the Zhihu marriage-choice report page.

Input: raw files produced by the Playwright scrape, stored outside the site
(by default under ``<workspace>/temp/zhihu-question-1949074584109299266``).

Output:
  * ``../report-data.json`` — downloadable aggregate + curated excerpts.
  * ``../data.js`` — same payload wrapped as ``window.ZHIHU_MARRY_DATA`` so the
    page also works when opened directly from disk (no fetch/CORS dependency).

Run from this directory:
    python3 build_report_data.py
    python3 build_report_data.py --raw-dir /path/to/raw --out-dir ..
"""

from __future__ import annotations

import argparse
import collections
import datetime as dt
import json
from pathlib import Path
from typing import Any

from classifier import classify_text, clean_html

SCRIPT_DIR = Path(__file__).resolve().parent
PAGE_DIR = SCRIPT_DIR.parent
WORKSPACE_ROOT = SCRIPT_DIR.parents[4]
DEFAULT_RAW_DIR = WORKSPACE_ROOT / "temp" / "zhihu-question-1949074584109299266"
QUESTION_ID = "1949074584109299266"
QUESTION_TITLE = "如果你有钱了，你会娶景甜，还是刘亦菲？"
QUESTION_URL = f"https://www.zhihu.com/question/{QUESTION_ID}"
SNAPSHOT_AT = "2026-12-19T22:03:32+08:00"
DISPLAYED_ANSWER_COUNT = 2572

PRIMARY_TO_ID = {
    "不选这两位": "reject",
    "未明确": "unclear",
    "刘亦菲": "liuyifei",
    "景甜": "jingtian",
    "全都要": "both",
}

CATEGORY_DEFS = [
    {
        "id": "reject",
        "label": "不选这两位",
        "fullLabel": "不选这两位 / 选别人",
        "desc": "没有在两人中选边：明确不选，或转向年轻对象、身边人、其他对象、不婚、别的安排等。",
        "color": "#ffd700",
    },
    {
        "id": "unclear",
        "label": "未明确",
        "fullLabel": "未明确表态 / 其他",
        "desc": "玩梗、跑题、只评论问题，或文本里没有足够信息判断立场。",
        "color": "#8b93a7",
    },
    {
        "id": "liuyifei",
        "label": "刘亦菲",
        "fullLabel": "明确选刘亦菲",
        "desc": "明确表示会选或娶刘亦菲，或在两人的比较中偏向刘亦菲。",
        "color": "#90caf9",
    },
    {
        "id": "jingtian",
        "label": "景甜",
        "fullLabel": "明确选景甜",
        "desc": "明确表示会选或娶景甜，或在两人的比较中偏向景甜。",
        "color": "#ce93d8",
    },
    {
        "id": "both",
        "label": "全都要",
        "fullLabel": "全都要 / 都行",
        "desc": "明确表示两个都娶、全都要，或回答“都行 / 都可以”。",
        "color": "#81c784",
    },
]

# Multi-label keyword themes among answers in the "reject / other" bucket.
# Counts are a lower-bound taste of recurring justifications, not a partition.
THEME_DEFS = [
    {
        "id": "age",
        "label": "嫌年龄大 / 想找更年轻的",
        "desc": "出现年轻、18 岁、20 岁、大学生、小姑娘、太老、阿姨、四十岁等说法。",
        "pattern": r"(?:18岁|十八岁|20岁|二十岁|05后|00后|10后|大学生|女大|小姑娘|小女生|年轻(?:姑娘|女孩|妹子|漂亮|点|的)|胶原蛋白|太老|老阿姨|老女人|老姐姐|大龄|四十|40岁|快40|年纪|年龄|岁数|小花)",
    },
    {
        "id": "other",
        "label": "换成其他对象",
        "desc": "点名了别人，或说换人、换一批、其他人之类。",
        "pattern": r"(?:换一个|换一批|换个|其他(?:人|女|明星|女孩|姑娘)|别人|杨超越|高圆圆|战鹰|刘涛|赵今麦|田曦薇|白鹿|王楚然|陈都灵|秦岚|毛晓彤|宋轶|李宇春|贾静雯|女同学|小花旦?)",
    },
    {
        "id": "value",
        "label": "不值 / 资产折旧",
        "desc": "把婚姻或女明星说成资产、交易、租赁、成本或风险。",
        "pattern": r"(?:不值得|不配|没必要|贬值|租|买|交易|生意|成本|风险|冤大头|智商税|性价比|赔本|分财产|离婚|资产|折旧|消费|消耗品)",
    },
    {
        "id": "partner",
        "label": "现有伴侣 / 不婚",
        "desc": "提到老婆、媳妇、太太、不结婚、单身、只恋爱等。",
        "pattern": r"(?:我老婆|我媳妇|我太太|我妻子|现在老婆|发妻|糟糠|不结婚|不婚|单身|独身|只恋爱|不领证|娶老婆|娶媳妇)",
    },
    {
        "id": "mutual",
        "label": "感情要双向",
        "desc": "强调两情相悦、感情、互相喜欢、三观、投缘、尊重。",
        "pattern": r"(?:两情相悦|双向|感情|互相喜欢|三观|投缘|相互|真心|爱情|相知|相识|灵魂|了解|尊重)",
    },
    {
        "id": "question",
        "label": "质疑问题 / 反对物化",
        "desc": "出现物化、商品、不尊重、冒犯、凭什么、二选一、问题本身等。",
        "pattern": r"(?:物化|商品|不尊重|冒犯|恶心|低俗|爹味|封建|大清|女性不是|不是物品|不是商品|凭什么|为什么必须|二选一|一个问题|问题本身|提问)",
    },
]

# Curated answer excerpts shown on the page. All IDs are real answer IDs from the
# snapshot; `category` must match the classifier's primary stance (asserted below).
CURATED_ANSWERS = [
    {
        "id": "2080653690923397981",
        "category": "reject",
        "excerpt": "都不。",
        "note": "第一高赞只有两个字；后文转向一段直播公司的设想。",
        "featured": True,
    },
    {
        "id": "2039749190234936341",
        "category": "reject",
        "excerpt": "热知识：景甜88的，刘亦菲87的。我都有钱了，为什么不找个05后或者10后？",
        "featured": True,
    },
    {
        "id": "2078041574169130240",
        "category": "reject",
        "excerpt": "不娶景甜，不娶刘亦菲，还娶我老婆。因为景甜和刘亦菲在知乎没有号，我老婆真有……",
        "featured": True,
    },
    {
        "id": "2061831104064119457",
        "category": "reject",
        "excerpt": "如果一个女人只有当你有钱了以后才能娶到的话，那就绝对不值得去娶。没有陪你走过人生低谷的人，是不配分享你的财富的。",
        "featured": True,
    },
    {
        "id": "2015363836539056785",
        "category": "reject",
        "excerpt": "虽然这俩我肯定无脑选刘亦菲\n但是我真的有钱了，为什么必须是他们俩\n为什么不能是战鹰？",
        "featured": True,
    },
    {
        "id": "2041400522704475821",
        "category": "reject",
        "excerpt": "如果我有钱了……我就在武汉开个腰椎专科医院，给全国月收入一万以下的人免费做腰椎手术，用最好的人造关节，希望他们余生能站直躺平，劳累一辈子，腰一定要直。",
        "note": "原文节选，开头有删节。",
    },
    {
        "id": "2078990511818421738",
        "category": "reject",
        "excerpt": "我老婆陪我穷了十几年，我有钱了肯定给我老婆花啊，再是大明星，我也不认识啊，为什么要给不认识的人花钱。",
    },
    {
        "id": "2040048503989195712",
        "category": "reject",
        "excerpt": "我要宋轶，只许她穿古装，另外不许唱歌",
    },
    {
        "id": "2044579096710091152",
        "category": "reject",
        "excerpt": "我选李宇春。就想让你们开开眼界。",
    },
    {
        "id": "2040032398960768504",
        "category": "reject",
        "excerpt": "不会。我会娶一个20岁的小姑娘。",
    },
    {
        "id": "2039990917885646049",
        "category": "liuyifei",
        "excerpt": "我如果有钱了，我不仅会娶刘亦菲，还会给刘亦菲办一个工作室，就叫睡后消息，专门反驳马前卒",
        "featured": True,
    },
    {
        "id": "2044097630125421826",
        "category": "liuyifei",
        "excerpt": "就当我在做梦了。当然刘亦菲啊，不光漂亮，喜欢看书，偶尔还有点搞笑，长期练跳舞，身体素质还好。最关键的，她三观还很正啊。",
    },
    {
        "id": "2103179499428902567",
        "category": "liuyifei",
        "excerpt": "如果非要二选一，我选刘亦菲。理由很简单，我更喜欢她的荧幕形象。",
        "note": "后文对“有钱就能选人”的前提提出质疑，原文较长。",
    },
    {
        "id": "2040413810163442104",
        "category": "liuyifei",
        "excerpt": "要是能娶刘亦菲我天天开直播，不为别的就为告诉大家我娶了刘亦菲。",
    },
    {
        "id": "2039758254704695232",
        "category": "liuyifei",
        "excerpt": "废话，肯定刘亦菲。天天晚上睡前看一集带弹幕的神雕侠侣或者仙剑奇侠传。再看一看某乎相关帖子的评论区。",
    },
    {
        "id": "2013152794840953265",
        "category": "jingtian",
        "excerpt": "选景甜。因为从综艺和各种vlog来看，景甜性格更好，生活气息更重。",
        "note": "原文先说“如果必须在她们两个中间选一个”，再给出选择。",
        "featured": True,
    },
    {
        "id": "1949088572998123716",
        "category": "jingtian",
        "excerpt": "我当然选景甜了，长相好性格好人品好业务能力也强。问题是你有钱了，就轮得到你选吗？人家也不差钱。",
    },
    {
        "id": "2040018580130025890",
        "category": "jingtian",
        "excerpt": "小龙女留给你们了。我选景甜。",
    },
    {
        "id": "2014002165874730783",
        "category": "jingtian",
        "excerpt": "景甜有过蘑菇头造型，而且身材好，最关键的是比较像我高中喜欢的女生，我选景甜",
    },
    {
        "id": "2079725691432613275",
        "category": "both",
        "excerpt": "小孩子才做选择，像我这种大人，当然是都要！",
        "featured": True,
    },
    {
        "id": "2040093390990201273",
        "category": "both",
        "excerpt": "你都说我有钱了，我就不能两个都娶吗？\n不是说我贪心，只是不忍辜负她俩。\n一三五亦菲，二四六景甜，星期天我们仨",
        "note": "把“全都要”落实成了排班表：一三五刘亦菲，二四六景甜。",
    },
    {
        "id": "2112208657215767071",
        "category": "both",
        "excerpt": "有钱也不是想娶谁就能娶到谁的。\n你得问问她俩谁愿意嫁\n要是她俩都愿意，那我俩都娶。都做梦了还不大胆点？",
    },
    {
        "id": "2040020096286995241",
        "category": "reject",
        "excerpt": "刘涛老师吧，然后天天在家玩cosplay还不给知友看",
        "note": "转向了刘涛，没有在题目给的两个人里选。",
    },
    {
        "id": "2047675981121507832",
        "category": "unclear",
        "excerpt": "有钱人之所以是有钱人，就是因为他们在重大投资时，不会受到感情因素的影响，去买一些价值虚高的老旧资产",
        "note": "只评论“有钱人怎么想”，没有直接表明自己的选择。",
    },
]


def load_snapshot(raw_dir: Path, displayed_count: int) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """Load and merge the raw scrape files into a de-duplicated answer list.

    Args:
        raw_dir: Directory with raw-default-full.json, raw-collapsed-feeds.json
            and optionally raw-latest.json.
        displayed_count: Answer counter shown on the question page.

    Returns:
        Tuple of (answers sorted by votes desc, snapshot meta dict).
    """
    default_pages = json.loads((raw_dir / "raw-default-full.json").read_text(encoding="utf-8"))
    collapsed_items = json.loads((raw_dir / "raw-collapsed-feeds.json").read_text(encoding="utf-8"))["items"]
    latest_path = raw_dir / "raw-latest.json"
    latest_items = json.loads(latest_path.read_text(encoding="utf-8"))["items"] if latest_path.exists() else []

    raw_by_id: dict[str, dict[str, Any]] = {}
    for page in default_pages["pages"]:
        for item in page["data"]:
            raw_by_id[str(item["id"])] = item
    for item in collapsed_items:
        raw_by_id[str(item["id"])] = item
    for item in latest_items:
        raw_by_id.setdefault(str(item["id"]), item)

    answers = []
    for answer_id, item in raw_by_id.items():
        author = item.get("author") or {}
        text = clean_html(item.get("content", ""))
        stance = classify_text(text)
        answers.append(
            {
                "id": answer_id,
                "author": author.get("name") or "匿名用户",
                "votes": int(item.get("voteup_count") or 0),
                "comments": int(item.get("comment_count") or 0),
                "created": int(item.get("created_time") or 0),
                "collapsed": bool(item.get("is_collapsed")),
                "stance": PRIMARY_TO_ID[stance["primary"]],
                "meme": bool(stance["meme_flag"]),
                "text": text,
            }
        )

    answers.sort(key=lambda row: (-row["votes"], row["id"]))
    meta = {
        "displayedAnswerCount": displayed_count,
        "accessibleAnswers": len(answers),
        "normalAnswers": sum(1 for row in answers if not row["collapsed"]),
        "collapsedAnswers": sum(1 for row in answers if row["collapsed"]),
        "unavailableAnswers": displayed_count - len(answers),
        "totalVotes": sum(row["votes"] for row in answers),
    }
    return answers, meta


def excerpt_text(text: str, limit: int = 84) -> str:
    """Return a compact single-paragraph excerpt ending on a natural boundary.

    Args:
        text: Clean plain-text answer body.
        limit: Maximum approximate character count.

    Returns:
        Flattened excerpt, suffixed with an ellipsis when truncated.
    """
    flat = " ".join(text.split())
    if len(flat) <= limit:
        return flat
    cut = flat[:limit]
    for mark in ("。", "！", "？", "；", "，", " "):
        pos = cut.rfind(mark)
        if pos >= limit * 0.55:
            return cut[: pos + 1].rstrip() + "……"
    return cut.rstrip() + "……"


def build_payload(answers: list[dict[str, Any]], meta: dict[str, Any]) -> dict[str, Any]:
    """Compute aggregates and curated answer cards for the report page.

    Args:
        answers: De-duplicated list from ``load_snapshot``.
        meta: Snapshot counts from ``load_snapshot``.

    Returns:
        JSON-serializable report payload.
    """
    counts = collections.Counter(row["stance"] for row in answers)
    votes = collections.Counter()
    for row in answers:
        votes[row["stance"]] += row["votes"]

    categories = []
    for definition in CATEGORY_DEFS:
        cid = definition["id"]
        categories.append({**definition, "count": counts[cid], "votes": votes[cid]})

    if sum(counts.values()) != len(answers) or counts["liuyifei"] + counts["jingtian"] == 0:
        raise ValueError("stance counts do not add up")

    top_slices = []
    for size in (10, 20, 50, 100):
        bucket = collections.Counter(row["stance"] for row in answers[:size])
        top_slices.append(
            {
                "label": f"前 {size} 高赞",
                "total": size,
                "counts": {definition["id"]: bucket[definition["id"]] for definition in CATEGORY_DEFS},
            }
        )

    reject_rows = [row for row in answers if row["stance"] == "reject"]
    themes = []
    import re

    for definition in THEME_DEFS:
        regex = re.compile(definition["pattern"])
        matched = [row for row in reject_rows if regex.search(row["text"])]
        themes.append(
            {
                "id": definition["id"],
                "label": definition["label"],
                "desc": definition["desc"],
                "count": len(matched),
                "votes": sum(row["votes"] for row in matched),
            }
        )
    themes.sort(key=lambda item: (-item["count"], item["id"]))

    by_id = {row["id"]: row for row in answers}
    compact = lambda value: "".join(value.split())
    curated = []
    for item in CURATED_ANSWERS:
        row = by_id.get(item["id"])
        if row is None:
            raise ValueError(f"curated answer {item['id']} is missing from the snapshot")
        if row["stance"] != item["category"]:
            raise ValueError(
                f"curated answer {item['id']} category mismatch: "
                f"expected {item['category']}, classifier said {row['stance']}"
            )
        source_compact = compact(row["text"])
        for fragment in item["excerpt"].split("……"):
            fragment = compact(fragment).strip("“”\"")
            if fragment and fragment not in source_compact:
                raise ValueError(
                    f"curated answer {item['id']} excerpt drifted from raw text: {fragment[:40]}"
                )
        curated.append(
            {
                "id": row["id"],
                "author": row["author"],
                "votes": row["votes"],
                "comments": row["comments"],
                "date": dt.datetime.fromtimestamp(row["created"], dt.timezone(dt.timedelta(hours=8))).strftime("%Y-%m-%d"),
                "category": row["stance"],
                "excerpt": item["excerpt"],
                "note": item.get("note", ""),
                "featured": bool(item.get("featured")),
                "url": f"{QUESTION_URL}/answer/{row['id']}",
            }
        )

    explicit_count = counts["liuyifei"] + counts["jingtian"]
    explicit_votes = votes["liuyifei"] + votes["jingtian"]
    explicit_rows = sorted(
        (row for row in answers if row["stance"] in ("liuyifei", "jingtian")),
        key=lambda row: (-row["votes"], row["id"]),
    )
    top_explicit = explicit_rows[0]
    ex_wo = {
        "liuyifei": votes["liuyifei"] - (top_explicit["votes"] if top_explicit["stance"] == "liuyifei" else 0),
        "jingtian": votes["jingtian"] - (top_explicit["votes"] if top_explicit["stance"] == "jingtian" else 0),
    }
    ex_wo_total = ex_wo["liuyifei"] + ex_wo["jingtian"]
    def slice_explicit(rows: list[dict[str, Any]]) -> dict[str, int]:
        return {
            "liuyifei": sum(1 for row in rows if row["stance"] == "liuyifei"),
            "jingtian": sum(1 for row in rows if row["stance"] == "jingtian"),
        }
    payload = {
        "meta": {
            "questionId": QUESTION_ID,
            "questionTitle": QUESTION_TITLE,
            "questionUrl": QUESTION_URL,
            "scrapedAt": SNAPSHOT_AT,
            "scrapedLabel": "2026-12-19 22:03（北京时间）",
            "totalVotes": meta["totalVotes"],
            "displayedAnswerCount": meta["displayedAnswerCount"],
            "accessibleAnswers": meta["accessibleAnswers"],
            "normalAnswers": meta["normalAnswers"],
            "collapsedAnswers": meta["collapsedAnswers"],
            "unavailableAnswers": meta["unavailableAnswers"],
            "firstAnswerDate": dt.datetime.fromtimestamp(
                min(row["created"] for row in answers), dt.timezone(dt.timedelta(hours=8))
            ).strftime("%Y-%m-%d"),
            "lastAnswerDate": dt.datetime.fromtimestamp(
                max(row["created"] for row in answers), dt.timezone(dt.timedelta(hours=8))
            ).strftime("%Y-%m-%d"),
            "memeAnswers": sum(1 for row in answers if row["meme"]),
        },
        "categories": categories,
        "explicit": {
            "totalCount": explicit_count,
            "totalVotes": explicit_votes,
            "byCount": {"jingtian": counts["jingtian"], "liuyifei": counts["liuyifei"]},
            "byVotes": {"jingtian": votes["jingtian"], "liuyifei": votes["liuyifei"]},
        },
        "sensitivity": {
            "topExplicitAnswer": {
                "id": top_explicit["id"],
                "author": top_explicit["author"],
                "category": top_explicit["stance"],
                "votes": top_explicit["votes"],
            },
            "excludingTopExplicit": {
                "liuyifei": ex_wo["liuyifei"],
                "jingtian": ex_wo["jingtian"],
                "total": ex_wo_total,
                "liuyifeiShare": round(100.0 * ex_wo["liuyifei"] / ex_wo_total, 4) if ex_wo_total else 0.0,
                "jingtianShare": round(100.0 * ex_wo["jingtian"] / ex_wo_total, 4) if ex_wo_total else 0.0,
            },
            "top50Explicit": slice_explicit(answers[:50]),
            "top100Explicit": slice_explicit(answers[:100]),
        },
        "topSlices": top_slices,
        "themes": themes,
        "rejectTotal": len(reject_rows),
        "answers": curated,
    }
    return payload


def main() -> None:
    """CLI entry point."""
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--raw-dir", type=Path, default=DEFAULT_RAW_DIR)
    parser.add_argument("--out-dir", type=Path, default=PAGE_DIR)
    parser.add_argument("--displayed-count", type=int, default=DISPLAYED_ANSWER_COUNT)
    args = parser.parse_args()

    answers, meta = load_snapshot(args.raw_dir, args.displayed_count)
    payload = build_payload(answers, meta)

    args.out_dir.mkdir(parents=True, exist_ok=True)
    (args.out_dir / "report-data.json").write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    (args.out_dir / "data.js").write_text(
        "window.ZHIHU_MARRY_DATA = " + json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + ";\n",
        encoding="utf-8",
    )

    counts = {item["id"]: item["count"] for item in payload["categories"]}
    print(f"wrote {args.out_dir / 'report-data.json'} and data.js")
    print(f"accessible={payload['meta']['accessibleAnswers']} counts={counts}")


if __name__ == "__main__":
    main()
