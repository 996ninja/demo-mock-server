/* ─────────────────────────────────────────────────────────────
   知乎「有钱了娶景甜还是刘亦菲」数据报告 · 纯逻辑层
   不读取 DOM、不发请求；浏览器和 Node 测试共用。
   ───────────────────────────────────────────────────────────── */
(function (global) {
  'use strict';

  /**
   * 把整数格式化为带千分位的字符串。
   * @param {number} value 待格式化的数字。
   * @returns {string} 例如 2539 → "2,539"。
   */
  function formatNumber(value) {
    const num = Number(value) || 0;
    return Math.round(num).toLocaleString('en-US');
  }

  /**
   * 计算 part 占 total 的百分比原始值。
   * @param {number} part 分子。
   * @param {number} total 分母。
   * @returns {number} 百分数（0–100）；分母不大于 0 时返回 0。
   */
  function percentValue(part, total) {
    if (!total || total <= 0) return 0;
    return (Number(part) / Number(total)) * 100;
  }

  /**
   * 把 part 占 total 的比例格式化为百分比字符串。
   * @param {number} part 分子。
   * @param {number} total 分母。
   * @param {number} [digits=1] 保留小数位数。
   * @returns {string} 例如 "58.2%"。
   */
  function formatPercent(part, total, digits) {
    const places = typeof digits === 'number' ? digits : 1;
    return percentValue(part, total).toFixed(places) + '%';
  }

  /**
   * 按 id 在类别数组中查找类别。
   * @param {object} data 报告数据。
   * @param {string} id 类别 id。
   * @returns {object|null} 类别对象；找不到时返回 null。
   */
  function getCategory(data, id) {
    if (!data || !Array.isArray(data.categories)) return null;
    return data.categories.find(function (item) { return item.id === id; }) || null;
  }

  /**
   * 汇总五类立场的数量、占比与颜色，保持数据中的类别顺序。
   * @param {object} data 报告数据。
   * @param {'count'|'votes'} [metric='count'] 统计口径。
   * @returns {Array<{id:string,label:string,fullLabel:string,value:number,share:number,color:string,desc:string}>} 类别行。
   */
  function computeStanceRows(data, metric) {
    const useVotes = metric === 'votes';
    const total = useVotes ? data.meta.totalVotes : data.meta.accessibleAnswers;
    return data.categories.map(function (cat) {
      const value = useVotes ? cat.votes : cat.count;
      return {
        id: cat.id,
        label: cat.label,
        fullLabel: cat.fullLabel,
        value: value,
        share: percentValue(value, total),
        color: cat.color,
        desc: cat.desc
      };
    });
  }

  /**
   * 计算“明确二选一”在回答条数与赞数两个口径下的对比。
   * @param {object} data 报告数据。
   * @returns {{totalCount:number,totalVotes:number,byCount:object,byVotes:object,marginCount:number,countRatio:number|null,countLeader:string,voteLeader:string,voteMultiple:number|null}} 对比指标；一方为 0 时倍数记为 null。
   */
  function computeExplicitStats(data) {
    const raw = (data && data.explicit) || {};
    const byCount = raw.byCount || {};
    const byVotes = raw.byVotes || {};
    const jtCount = Number(byCount.jingtian) || 0;
    const lyfCount = Number(byCount.liuyifei) || 0;
    const jtVotes = Number(byVotes.jingtian) || 0;
    const lyfVotes = Number(byVotes.liuyifei) || 0;
    const totalCount = jtCount + lyfCount;
    const totalVotes = jtVotes + lyfVotes;
    const marginCount = lyfCount - jtCount;
    return {
      totalCount: totalCount,
      totalVotes: totalVotes,
      byCount: {
        jingtian: { value: jtCount, share: percentValue(jtCount, totalCount) },
        liuyifei: { value: lyfCount, share: percentValue(lyfCount, totalCount) }
      },
      byVotes: {
        jingtian: { value: jtVotes, share: percentValue(jtVotes, totalVotes) },
        liuyifei: { value: lyfVotes, share: percentValue(lyfVotes, totalVotes) }
      },
      marginCount: marginCount,
      countRatio: jtCount > 0 && lyfCount > 0 ? Math.max(jtCount, lyfCount) / Math.min(jtCount, lyfCount) : null,
      countLeader: marginCount > 0 ? 'liuyifei' : (marginCount < 0 ? 'jingtian' : 'tie'),
      voteLeader: lyfVotes > jtVotes ? 'liuyifei' : (lyfVotes < jtVotes ? 'jingtian' : 'tie'),
      voteMultiple: jtVotes > 0 && lyfVotes > 0 ? lyfVotes / jtVotes : null
    };
  }

  /**
   * 拆出“明确二选一”中赞数第一的回答，以及剔除它后的赞数对照。
   * @param {object} data 报告数据。
   * @returns {{top:object,topShareOfOwnSide:number,topShareOfExplicit:number,excluding:object,top50:object,top100:object}|null} 敏感性结果。
   */
  function computeSensitivity(data) {
    if (!data || !data.sensitivity) return null;
    const explicit = computeExplicitStats(data);
    const s = data.sensitivity;
    const top = s.topExplicitAnswer;
    const ex = s.excludingTopExplicit;
    const ownSideVotes = explicit.byVotes[top.category] ? explicit.byVotes[top.category].value : 0;
    return {
      top: top,
      topShareOfOwnSide: percentValue(top.votes, ownSideVotes),
      topShareOfExplicit: percentValue(top.votes, explicit.totalVotes),
      excluding: {
        liuyifei: ex.liuyifei,
        jingtian: ex.jingtian,
        total: ex.total,
        liuyifeiShare: percentValue(ex.liuyifei, ex.total),
        jingtianShare: percentValue(ex.jingtian, ex.total),
        leader: ex.liuyifei > ex.jingtian ? 'liuyifei' : (ex.liuyifei < ex.jingtian ? 'jingtian' : 'tie')
      },
      top50: s.top50Explicit,
      top100: s.top100Explicit
    };
  }

  /**
   * 取“高赞切片”并按类别拆出占比，供交互表格使用。
   * @param {object} data 报告数据。
   * @param {number} [total=50] 切片大小（需在数据中存在）。
   * @returns {object|null} 含 label、total、rows 的切片；不存在时返回 null。
   */
  function computeTopSlice(data, total) {
    const target = typeof total === 'number' ? total : 50;
    const slice = (data.topSlices || []).find(function (item) { return item.total === target; });
    if (!slice) return null;
    return {
      label: slice.label,
      total: slice.total,
      rows: data.categories.map(function (cat) {
        const count = slice.counts[cat.id] || 0;
        return {
          id: cat.id,
          label: cat.label,
          count: count,
          share: percentValue(count, slice.total),
          color: cat.color
        };
      })
    };
  }

  /**
   * 计算“不选两位”回答里各理由关键词的命中情况（多标签）。
   * @param {object} data 报告数据。
   * @returns {Array<{id:string,label:string,desc:string,count:number,share:number,votes:number}>} 理由行，按命中数降序。
   */
  function computeThemeRows(data) {
    const total = data.rejectTotal || 0;
    return data.themes.slice().sort(function (a, b) {
      return b.count - a.count || a.id.localeCompare(b.id);
    }).map(function (theme) {
      return {
        id: theme.id,
        label: theme.label,
        desc: theme.desc,
        count: theme.count,
        share: percentValue(theme.count, total),
        votes: theme.votes
      };
    });
  }

  /**
   * 过滤精选回答：按立场分类与关键词（作者、摘要、备注）。
   * @param {Array<object>} answers 回答列表。
   * @param {{category?:string, query?:string}} [options] 过滤条件；category 为 all 或空时不筛分类。
   * @returns {Array<object>} 命中的回答，保持原顺序。
   */
  function filterAnswers(answers, options) {
    const opts = options || {};
    const category = !opts.category || opts.category === 'all' ? '' : opts.category;
    const query = String(opts.query || '').trim().toLowerCase();
    return (answers || []).filter(function (item) {
      if (category && item.category !== category) return false;
      if (!query) return true;
      const haystack = [item.author, item.excerpt, item.note].join(' ').toLowerCase();
      return haystack.indexOf(query) !== -1;
    });
  }

  /**
   * 对任意列表做确定性分页并夹紧页码。
   * @param {Array<object>} items 完整列表。
   * @param {number} page 请求页码（从 1 开始）。
   * @param {number} pageSize 每页条数。
   * @returns {{items:Array<object>,page:number,pageSize:number,total:number,totalPages:number,start:number,end:number,hasPrev:boolean,hasNext:boolean}} 分页结果。
   */
  function paginate(items, page, pageSize) {
    const list = items || [];
    const size = Math.max(1, Math.floor(Number(pageSize) || 1));
    const total = list.length;
    const totalPages = Math.ceil(total / size);
    const current = total === 0 ? 1 : Math.min(Math.max(1, Math.floor(Number(page) || 1)), totalPages);
    const startIndex = total === 0 ? 0 : (current - 1) * size;
    const pageItems = list.slice(startIndex, startIndex + size);
    return {
      items: pageItems,
      page: current,
      pageSize: size,
      total: total,
      totalPages: totalPages,
      start: total === 0 ? 0 : startIndex + 1,
      end: total === 0 ? 0 : startIndex + pageItems.length,
      hasPrev: total > 0 && current > 1,
      hasNext: total > 0 && current < totalPages
    };
  }

  /**
   * 生成当前口径下的一句话解读。
   * @param {object} data 报告数据。
   * @param {'count'|'votes'} [metric='count'] 统计口径。
   * @returns {string} 解读文案。
   */
  function buildStanceInsight(data, metric) {
    const useVotes = metric === 'votes';
    const reject = getCategory(data, 'reject');
    const unclear = getCategory(data, 'unclear');
    const explicit = computeExplicitStats(data);
    const sens = computeSensitivity(data);
    if (useVotes) {
      const base = '按赞数：不选两位 / 选别人的回答拿走 ' + formatNumber(reject.votes) + ' 个赞（'
        + formatPercent(reject.votes, data.meta.totalVotes) + '）；明确二选一的 ' + formatNumber(explicit.totalVotes)
        + ' 个赞里，刘亦菲表面占 ' + formatPercent(explicit.byVotes.liuyifei.value, explicit.totalVotes)
        + '，景甜占 ' + formatPercent(explicit.byVotes.jingtian.value, explicit.totalVotes) + '。';
      if (!sens) return base;
      return base + '但刘亦菲的赞里有 ' + formatNumber(sens.top.votes) + ' 个来自同一条回答；剔除它后，景甜以 '
        + formatNumber(sens.excluding.jingtian) + ' : ' + formatNumber(sens.excluding.liuyifei) + ' 反超（'
        + sens.excluding.jingtianShare.toFixed(1) + '% : ' + sens.excluding.liuyifeiShare.toFixed(1) + '%）。';
    }
    return '按回答数：不选两位 / 选别人的有 ' + formatNumber(reject.count) + ' 条（'
      + formatPercent(reject.count, data.meta.accessibleAnswers) + '），明确选景甜或刘亦菲的合计 '
      + formatNumber(explicit.totalCount) + ' 条（' + formatPercent(explicit.totalCount, data.meta.accessibleAnswers)
      + '）：刘亦菲 ' + formatNumber(explicit.byCount.liuyifei.value) + ' 条，景甜 '
      + formatNumber(explicit.byCount.jingtian.value) + ' 条，只差 ' + Math.abs(explicit.marginCount)
      + ' 条；另有 ' + formatNumber(unclear.count) + ' 条（'
      + formatPercent(unclear.count, data.meta.accessibleAnswers) + '）没给出可判断的立场。';
  }

  /**
   * 生成可一键复制的回答结论，数字全部来自当前数据。
   * @param {object} data 报告数据。
   * @returns {string} 适合直接贴到知乎回答里的数据摘要。
   */
  function buildSummaryText(data) {
    const meta = data.meta;
    const reject = getCategory(data, 'reject');
    const unclear = getCategory(data, 'unclear');
    const both = getCategory(data, 'both');
    const explicit = computeExplicitStats(data);
    const sens = computeSensitivity(data);
    const top = computeTopSlice(data, 10);
    const topReject = top ? (top.rows.find(function (row) { return row.id === 'reject'; }) || { count: 0 }).count : 0;
    const topExplicitCount = sens.top50 ? (sens.top100.liuyifei + sens.top100.jingtian) : 0;
    const head = '我抓取了这个问题下 ' + formatNumber(meta.accessibleAnswers) + ' 条可读回答（页面显示 '
      + formatNumber(meta.displayedAnswerCount) + ' 条，其余 ' + formatNumber(meta.unavailableAnswers)
      + ' 条接口没有返回）。按规则分类：' + formatNumber(reject.count) + ' 条（'
      + formatPercent(reject.count, meta.accessibleAnswers) + '）没有在景甜和刘亦菲中选边，'
      + formatNumber(unclear.count) + ' 条（' + formatPercent(unclear.count, meta.accessibleAnswers)
      + '）未明确表态，' + formatNumber(both.count) + ' 条（' + formatPercent(both.count, meta.accessibleAnswers)
      + '）说全都要；明确二选一的只有 ' + formatNumber(explicit.totalCount) + ' 条：刘亦菲 '
      + formatNumber(explicit.byCount.liuyifei.value) + ' 条（' + explicit.byCount.liuyifei.share.toFixed(1)
      + '%）对景甜 ' + formatNumber(explicit.byCount.jingtian.value) + ' 条（'
      + explicit.byCount.jingtian.share.toFixed(1) + '%），刘亦菲只多 ' + Math.abs(explicit.marginCount) + ' 条。';
    const voteBase = '按赞数算，刘亦菲拿到 '
      + formatNumber(explicit.byVotes.liuyifei.value) + ' 个赞，景甜 ' + formatNumber(explicit.byVotes.jingtian.value)
      + ' 个，占明确二选一总赞数的 ' + explicit.byVotes.liuyifei.share.toFixed(1) + '% 对 '
      + explicit.byVotes.jingtian.share.toFixed(1) + '%；但刘亦菲的赞里有 ' + formatNumber(sens.top.votes)
      + ' 个来自同一条回答，剔除它后景甜以 ' + formatNumber(sens.excluding.jingtian) + ' : '
      + formatNumber(sens.excluding.liuyifei) + ' 反超（' + sens.excluding.jingtianShare.toFixed(1) + '% : '
      + sens.excluding.liuyifeiShare.toFixed(1) + '%）。';
    return head + voteBase + '前 10 高赞回答里 ' + topReject + ' 条没有在两人中选；前 100 高赞里明确选景甜的 '
      + sens.top100.jingtian + ' 条、明确选刘亦菲的 ' + sens.top100.liuyifei + ' 条（共 ' + topExplicitCount
      + ' 条明确选边）。结论：多数回答拒绝按题面二选一；明确选边的人数几乎五五开，刘亦菲仅多 '
      + Math.abs(explicit.marginCount) + ' 条；按赞数看刘亦菲领先靠单条回答，不能说明高赞整体更偏向她。';
  }

  /**
   * 校验数据包的自洽性，供测试和页面启动时自检。
   * @param {object} data 报告数据。
   * @returns {string[]} 错误列表；空数组表示通过。
   */
  function validateData(data) {
    const errors = [];
    if (!data || !data.meta || !Array.isArray(data.categories)) {
      return ['缺少 meta 或 categories'];
    }
    const meta = data.meta;
    const explicitRaw = data.explicit || {};
    const sens = data.sensitivity || null;
    const slices = Array.isArray(data.topSlices) ? data.topSlices : [];
    const themes = Array.isArray(data.themes) ? data.themes : [];
    const curated = Array.isArray(data.answers) ? data.answers : [];
    const requiredIds = ['reject', 'unclear', 'liuyifei', 'jingtian', 'both'];
    if (data.categories.length !== 5) errors.push('categories 应恰好有 5 类');
    const ids = data.categories.map(function (cat) { return cat.id; });
    const validCats = new Set(ids);
    requiredIds.forEach(function (id) {
      if (ids.indexOf(id) === -1) errors.push('缺少类别 ' + id);
      if (ids.filter(function (item) { return item === id; }).length > 1) errors.push('类别重复 ' + id);
    });
    data.categories.forEach(function (cat) {
      if (!Number.isInteger(cat.count) || cat.count < 0) errors.push('类别 ' + cat.id + ' 计数无效');
      if (!Number.isInteger(cat.votes) || cat.votes < 0) errors.push('类别 ' + cat.id + ' 赞数无效');
    });
    const countSum = data.categories.reduce(function (sum, cat) { return sum + cat.count; }, 0);
    const voteSum = data.categories.reduce(function (sum, cat) { return sum + cat.votes; }, 0);
    if (countSum !== meta.accessibleAnswers) {
      errors.push('类别回答数合计 ' + countSum + ' 不等于 accessibleAnswers ' + meta.accessibleAnswers);
    }
    if (voteSum !== meta.totalVotes) {
      errors.push('类别赞数合计 ' + voteSum + ' 不等于 totalVotes ' + meta.totalVotes);
    }
    const reject = getCategory(data, 'reject');
    const metaSum = meta.normalAnswers + meta.collapsedAnswers;
    if (metaSum !== meta.accessibleAnswers) {
      errors.push('normalAnswers + collapsedAnswers 不等于 accessibleAnswers');
    }
    if (meta.displayedAnswerCount - meta.accessibleAnswers !== meta.unavailableAnswers) {
      errors.push('displayedAnswerCount - accessibleAnswers 不等于 unavailableAnswers');
    }
    if (meta.unavailableAnswers < 0 || meta.normalAnswers < 0 || meta.collapsedAnswers < 0) {
      errors.push('meta 中出现负的回答数');
    }
    if (!Number.isInteger(meta.memeAnswers) || meta.memeAnswers < 0 || meta.memeAnswers > meta.accessibleAnswers) {
      errors.push('memeAnswers 超出范围');
    }
    if (reject && data.rejectTotal !== reject.count) {
      errors.push('rejectTotal 与 reject 类别计数不一致');
    }

    // 明确二选一必须与类别表逐项一致，光核总数会被“一边 +1 一边 -1”蒙混过关。
    const explicit = computeExplicitStats(data);
    const rawByCount = explicitRaw.byCount || {};
    const rawByVotes = explicitRaw.byVotes || {};
    requiredIds.slice(2, 4).forEach(function (id) {
      const cat = getCategory(data, id);
      if (cat && rawByCount[id] !== cat.count) {
        errors.push('explicit.byCount.' + id + ' 与类别计数不一致');
      }
      if (cat && rawByVotes[id] !== cat.votes) {
        errors.push('explicit.byVotes.' + id + ' 与类别赞数不一致');
      }
    });
    if (explicit.totalCount !== explicitRaw.totalCount) {
      errors.push('explicit.totalCount 与类别计数不一致');
    }
    if (explicit.totalVotes !== explicitRaw.totalVotes) {
      errors.push('explicit.totalVotes 与类别赞数不一致');
    }
    if (rawByCount.liuyifei + rawByCount.jingtian !== explicitRaw.totalCount) {
      errors.push('explicit.byCount 两方相加不等于 totalCount');
    }
    if (rawByVotes.liuyifei + rawByVotes.jingtian !== explicitRaw.totalVotes) {
      errors.push('explicit.byVotes 两方相加不等于 totalVotes');
    }

    slices.forEach(function (slice) {
      if (!Number.isInteger(slice.total) || slice.total < 0 || slice.total > meta.accessibleAnswers) {
        errors.push((slice.label || '切片') + ' total 超出范围');
      }
      Object.keys(slice.counts || {}).forEach(function (key) {
        if (!validCats.has(key)) errors.push((slice.label || '切片') + ' 含未知类别 ' + key);
        if (!Number.isInteger(slice.counts[key]) || slice.counts[key] < 0) {
          errors.push((slice.label || '切片') + ' 的 ' + key + ' 计数无效');
        }
      });
      const sum = Object.keys(slice.counts).reduce(function (acc, key) { return acc + slice.counts[key]; }, 0);
      if (sum !== slice.total) errors.push(slice.label + ' 各类别合计不等于 ' + slice.total);
    });

    if (sens) {
      const top = sens.topExplicitAnswer || {};
      const ex = sens.excludingTopExplicit || {};
      if (top.category !== 'liuyifei' && top.category !== 'jingtian') {
        errors.push('sensitivity.topExplicitAnswer.category 无效');
      }
      if (!Number.isInteger(top.votes) || top.votes < 0) {
        errors.push('sensitivity.topExplicitAnswer.votes 无效');
      } else if (rawByVotes[top.category] !== undefined && top.votes > rawByVotes[top.category]) {
        errors.push('sensitivity.topExplicitAnswer.votes 超过该方明确选边赞数');
      }
      if (!top.id) errors.push('sensitivity.topExplicitAnswer.id 缺失');
      const topCurated = curated.find(function (item) { return item.id === top.id; });
      if (!topCurated) {
        errors.push('sensitivity.topExplicitAnswer.id 不在精选回答中');
      } else {
        if (topCurated.category !== top.category) {
          errors.push('sensitivity.topExplicitAnswer.category 与精选回答不一致');
        }
        if (topCurated.votes !== top.votes) {
          errors.push('sensitivity.topExplicitAnswer.votes 与精选回答不一致');
        }
        if (topCurated.author !== top.author) {
          errors.push('sensitivity.topExplicitAnswer.author 与精选回答不一致');
        }
      }
      const expectedLiu = rawByVotes.liuyifei - (top.category === 'liuyifei' ? top.votes : 0);
      const expectedJing = rawByVotes.jingtian - (top.category === 'jingtian' ? top.votes : 0);
      if (ex.liuyifei !== expectedLiu) errors.push('sensitivity.excludingTopExplicit.liuyifei 不一致');
      if (ex.jingtian !== expectedJing) errors.push('sensitivity.excludingTopExplicit.jingtian 不一致');
      if (ex.total !== expectedLiu + expectedJing) errors.push('sensitivity.excludingTopExplicit.total 不一致');
      if (ex.total > 0) {
        if (Math.abs(ex.liuyifeiShare - percentValue(expectedLiu, ex.total)) > 0.05) {
          errors.push('sensitivity.excludingTopExplicit.liuyifeiShare 不一致');
        }
        if (Math.abs(ex.jingtianShare - percentValue(expectedJing, ex.total)) > 0.05) {
          errors.push('sensitivity.excludingTopExplicit.jingtianShare 不一致');
        }
      }
      [50, 100].forEach(function (size) {
        const key = 'top' + size + 'Explicit';
        const slice = slices.find(function (item) { return item.total === size; });
        const reported = sens[key];
        if (!slice) errors.push('缺少前 ' + size + ' 高赞切片（敏感性核对用）');
        if (!reported || typeof reported !== 'object') {
          errors.push('缺少 sensitivity.' + key);
          return;
        }
        ['liuyifei', 'jingtian'].forEach(function (id) {
          if (!Number.isInteger(reported[id]) || reported[id] < 0) {
            errors.push('sensitivity.' + key + '.' + id + ' 无效');
          }
          if (slice && reported[id] !== (slice.counts[id] || 0)) {
            errors.push('sensitivity.' + key + '.' + id + ' 与切片不一致');
          }
        });
      });
    } else {
      errors.push('缺少 sensitivity 敏感性数据');
    }

    const seenThemes = new Set();
    themes.forEach(function (theme) {
      if (seenThemes.has(theme.id)) errors.push('主题重复 ' + theme.id);
      seenThemes.add(theme.id);
      if (!Number.isInteger(theme.count) || theme.count < 0 || theme.count > data.rejectTotal) {
        errors.push('主题 ' + theme.id + ' 命中数超出范围');
      }
      if (!Number.isInteger(theme.votes) || theme.votes < 0 || (reject && theme.votes > reject.votes)) {
        errors.push('主题 ' + theme.id + ' 赞数超出范围');
      }
    });

    const seenAnswers = new Set();
    curated.forEach(function (item) {
      if (!validCats.has(item.category)) errors.push('回答 ' + item.id + ' 类别无效');
      if (!item.author || !item.excerpt) errors.push('回答 ' + item.id + ' 缺少作者或摘要');
      if (!Number.isInteger(item.votes) || item.votes < 0) errors.push('回答 ' + item.id + ' 赞数无效');
      if (!item.url || typeof item.url !== 'string') errors.push('回答 ' + item.id + ' 缺少链接');
      if (seenAnswers.has(item.id)) errors.push('回答 ' + item.id + ' 重复');
      seenAnswers.add(item.id);
    });
    return errors;
  }

  const api = {
    formatNumber: formatNumber,
    percentValue: percentValue,
    formatPercent: formatPercent,
    getCategory: getCategory,
    computeStanceRows: computeStanceRows,
    computeExplicitStats: computeExplicitStats,
    computeSensitivity: computeSensitivity,
    computeTopSlice: computeTopSlice,
    computeThemeRows: computeThemeRows,
    filterAnswers: filterAnswers,
    paginate: paginate,
    buildStanceInsight: buildStanceInsight,
    buildSummaryText: buildSummaryText,
    validateData: validateData
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    global.ZhihuMarryEngine = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
