/**
 * home.js — 首页「抽卡探索」DOM 交互层。
 * 纯数据逻辑在 components/home-logic.js（可由 Node 单测），这里只做渲染与事件绑定。
 */
(function() {
  'use strict';

  var L = window.NFHomeLogic;
  if (!L) {
    return;
  }

  var PLAYED_KEY = 'nf_played_v1';
  var COLLECTION_SLOTS = 6;
  var REPO_URL = 'https://github.com/996ninja/demo-mock-server';
  /** 与 home.css 中 .home-deck-center / .home-card 的 0.34s 过渡时长保持一致 */
  var DECK_SWIPE_ANIM_MS = 340;

  /** 主题花色文案（编辑性短语，不是数据或热度） */
  var CATEGORY_TAGLINES = {
    probability: '你以为的巧合',
    gambling: '赢与输的错觉',
    finance: '贪婪与风险',
    'game-theory': '策略与均衡',
    math: '隐藏的规律',
    psychology: '大脑的快捷方式',
    fun: '手边的小玩具',
    tech: '机器的心跳'
  };

  /** 主题花色到卡面素材图的映射：8 个主题各用各的专属图，不用再靠滤镜区分。 */
  var CATEGORY_ART = {
    probability: 'probability',
    gambling: 'gambling',
    finance: 'finance',
    'game-theory': 'game-theory',
    math: 'math',
    psychology: 'psychology',
    fun: 'fun',
    tech: 'tech'
  };

  var state = {
    data: null,
    categories: [],
    demos: [],
    demosBySlug: {},
    played: [],
    playedSet: {},
    central: null,
    deckMode: 'featured',
    featuredSlugs: L.FEATURED_SLUGS.slice(),
    category: 'all',
    query: '',
    sortMode: 'default',
    randomRanks: null,
    busy: false,
    ready: false
  };

  var els = {};
  var reduceMotion = null;
  var swipe = {
    pointerId: null,
    down: false,
    axis: null,
    moved: false,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    cardWidth: 300,
    samples: [],
    neighbors: null,
    suppressClick: false,
    suppressTimer: 0,
    releasing: false
  };

  function $(id) {
    return document.getElementById(id);
  }

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function(ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function prefersReducedMotion() {
    if (!reduceMotion) {
      reduceMotion = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    }
    return !!(reduceMotion && reduceMotion.matches);
  }

  function rarityIcon(rarity) {
    if (rarity === 'SSR') return 'ti-sparkles';
    if (rarity === 'SR') return 'ti-diamond';
    return 'ti-point';
  }

  function taglineFor(categoryId) {
    return CATEGORY_TAGLINES[categoryId] || '换个角度看世界';
  }

  function artForCategory(categoryId) {
    var name = CATEGORY_ART[categoryId];
    return name ? 'images/home-cards/' + name + '.webp' : null;
  }

  /**
   * 卡面主视觉：有专属封面的 demo 一律用专属封面，否则回退分类主题图。
   * @param {Object} demo 扁平化 demo
   * @returns {{src:string, position:string}|null}
   */
  function artForDemo(demo) {
    if (!demo) {
      return null;
    }
    var cover = L.getDemoCover(demo.slug);
    if (cover) {
      return { src: cover.src, position: cover.cardPosition };
    }
    var categoryArt = artForCategory(demo.categoryId);
    return categoryArt ? { src: categoryArt, position: '' } : null;
  }

  /**
   * 当前是否为「历史总榜精选」模式。
   * @returns {boolean}
   */
  function isFeaturedMode() {
    return state.deckMode === 'featured';
  }

  /**
   * 该 demo 是否属于当前精选卡组。
   * @param {string} slug demo slug
   * @returns {boolean}
   */
  function isFeaturedSlug(slug) {
    return state.featuredSlugs.indexOf(slug) !== -1;
  }

  /**
   * 当前卡组的相邻卡：精选模式在精选五张里循环（左右各 2 张），其余模式沿用相邻推荐。
   * @param {Object} demo 当前中央卡
   * @param {number} [count=2] 非精选模式每侧数量
   * @returns {{left:Array<Object>, right:Array<Object>}}
   */
  function getDeckNeighbors(demo, count) {
    if (!demo) {
      return { left: [], right: [] };
    }
    if (isFeaturedMode() && isFeaturedSlug(demo.slug)) {
      return L.getFeaturedNeighbors(state.demos, demo.slug, state.featuredSlugs);
    }
    return L.getNeighborRecommendations(state.demos, demo.slug, count);
  }

  function categoryName(categoryId) {
    var hit = state.categories.filter(function(cat) { return cat.id === categoryId; })[0];
    return hit ? hit.name : '';
  }

  function categoryTotal(categoryId) {
    var hit = state.categories.filter(function(cat) { return cat.id === categoryId; })[0];
    return hit && Array.isArray(hit.demos) ? hit.demos.length : 0;
  }

  function setStatus(text) {
    if (els.drawStatus) {
      els.drawStatus.textContent = text;
    }
  }

  // ── 已玩记录（localStorage） ────────────────────────────

  function readPlayedRaw() {
    try {
      return window.localStorage.getItem(PLAYED_KEY);
    } catch (e) {
      return null;
    }
  }

  function persistPlayed() {
    try {
      window.localStorage.setItem(PLAYED_KEY, JSON.stringify(state.played));
    } catch (e) {
      // localStorage 不可用时静默降级：本次会话内仍可记录
    }
  }

  function loadPlayed() {
    var parsed = L.parsePlayed(readPlayedRaw());
    var valid = parsed.filter(function(item) {
      return item.slug && state.demosBySlug[item.slug];
    });
    state.played = valid;
    var set = {};
    valid.forEach(function(item) { set[item.slug] = true; });
    state.playedSet = set;
    if (parsed.length !== valid.length && readPlayedRaw() !== null) {
      persistPlayed();
    }
  }

  function updateCentralPlayedMarker() {
    if (!els.deck || !state.central) {
      return;
    }
    var card = els.deck.querySelector('.home-card--center');
    if (!card) {
      return;
    }
    var played = !!state.playedSet[state.central.slug];
    var cat = card.querySelector('.home-card-cat');
    var flag = card.querySelector('.home-card-played');
    if (played && !flag && cat) {
      flag = document.createElement('span');
      flag.className = 'home-card-played';
      flag.innerHTML = '<i class="ti ti-check" aria-hidden="true"></i>已玩';
      cat.appendChild(flag);
    } else if (!played && flag) {
      flag.remove();
    }
  }

  function recordPlayed(slug) {
    if (!slug || !state.demosBySlug[slug]) {
      return;
    }
    state.played = L.markPlayed(state.played, slug, Date.now());
    var set = {};
    state.played.forEach(function(item) { set[item.slug] = true; });
    state.playedSet = set;
    persistPlayed();
    updatePlayedMarkers();
    updateCentralPlayedMarker();
    // 延后一帧重绘收藏墙，避免点击收藏墙里的链接时在 click 中移除正在跳转的 <a>
    window.setTimeout(renderCollection, 0);
  }

  // ── 首屏：扇形卡组 ──────────────────────────────────────

  function centerCardHtml(demo, animClass) {
    var played = !!state.playedSet[demo.slug];
    var art = artForDemo(demo);
    var themeClass = demo.categoryId ? ' theme-' + esc(demo.categoryId) : '';
    var featuredBadge = isFeaturedSlug(demo.slug)
      ? '<span class="home-card-featured-badge"><i class="ti ti-star-filled" aria-hidden="true"></i>精选</span>'
      : '';
    return '' +
      '<div class="home-deck-center">' +
        '<article class="home-card home-card--center rarity-' + esc(demo.rarity) + themeClass + (animClass ? ' ' + animClass : '') + '" data-central-slug="' + esc(demo.slug) + '" data-rarity="' + esc(demo.rarity) + '">' +
          '<div class="home-card-media">' +
            (art
              ? '<img class="home-card-art" src="' + esc(art.src) + '" alt="" draggable="false" decoding="async" loading="eager"' +
                  (art.position ? ' style="--art-pos:' + esc(art.position) + '"' : '') + '>' +
                '<div class="home-card-scrim" aria-hidden="true"></div>'
              : '<div class="home-card-fallback" aria-hidden="true"><i class="ti ' + esc(demo.icon || 'ti-sparkles') + '"></i></div>') +
            '<div class="home-card-top">' +
              '<span class="home-rarity rarity-' + esc(demo.rarity) + '" title="卡牌稀有度">' +
                '<i class="ti ' + rarityIcon(demo.rarity) + '" aria-hidden="true"></i>' + esc(demo.rarity) +
              '</span>' +
              '<span class="home-card-badges">' + featuredBadge +
                '<span class="home-card-no">NO.' + String(demo.orderIndex + 1).padStart(3, '0') + '</span>' +
              '</span>' +
            '</div>' +
            '<div class="home-card-cat">' +
              '<i class="ti ' + esc(demo.categoryIcon || 'ti-apps') + '" aria-hidden="true"></i>' +
              '<span>' + esc(demo.categoryName) + '</span>' +
              (played ? '<span class="home-card-played"><i class="ti ti-check" aria-hidden="true"></i>已玩</span>' : '') +
            '</div>' +
          '</div>' +
          '<div class="home-card-body">' +
            '<h3 class="home-card-title">' + esc(demo.title) + '</h3>' +
            '<p class="home-card-desc">' + esc(demo.desc) + '</p>' +
            '<div class="home-card-meta">' +
              '<span><i class="ti ti-player-play" aria-hidden="true"></i>交互实验</span>' +
              '<span><i class="ti ti-clock" aria-hidden="true"></i>即点即玩</span>' +
            '</div>' +
            '<a class="home-card-cta" href="' + esc(demo.href) + '" data-demo-slug="' + esc(demo.slug) + '">' +
              '<span>开始实验</span>' +
              '<i class="ti ti-arrow-right" aria-hidden="true"></i>' +
            '</a>' +
          '</div>' +
        '</article>' +
      '</div>';
  }

  function peekCardHtml(demo, side, index) {
    var disabled = state.busy ? ' disabled' : '';
    var art = artForDemo(demo);
    var themeClass = demo.categoryId ? ' theme-' + esc(demo.categoryId) : '';
    var featuredBadge = isFeaturedSlug(demo.slug)
      ? '<span class="home-peek-featured"><i class="ti ti-star-filled" aria-hidden="true"></i>精选</span>'
      : '';
    return '' +
      '<button type="button" class="home-peek home-peek--' + side + '-' + index + ' rarity-' + esc(demo.rarity) + themeClass + '"' +
        ' data-peek-slug="' + esc(demo.slug) + '"' +
        ' aria-label="切换到实验：' + esc(demo.title) + '"' + disabled + '>' +
        (art
          ? '<img class="home-peek-art" src="' + esc(art.src) + '" alt="" aria-hidden="true" draggable="false" decoding="async" loading="lazy"' +
              (art.position ? ' style="--art-pos:' + esc(art.position) + '"' : '') + '>'
          : '<span class="home-peek-glyph" aria-hidden="true"><i class="ti ti-sparkles"></i></span>') +
        '<span class="home-peek-scrim" aria-hidden="true"></span>' +
        '<span class="home-peek-top">' +
          '<span class="home-peek-rarity rarity-' + esc(demo.rarity) + '">' +
            '<i class="ti ' + rarityIcon(demo.rarity) + '" aria-hidden="true"></i>' + esc(demo.rarity) +
          '</span>' +
          featuredBadge +
        '</span>' +
        '<span class="home-peek-body">' +
          '<span class="home-peek-title">' + esc(demo.title) + '</span>' +
          '<span class="home-peek-cat"><i class="ti ' + esc(demo.categoryIcon || 'ti-apps') + '" aria-hidden="true"></i>' + esc(demo.categoryName) + '</span>' +
        '</span>' +
      '</button>';
  }

  function captureDeckFocus() {
    var active = document.activeElement;
    if (!active || !els.deck || !els.deck.contains(active)) {
      return null;
    }
    if (active.classList && active.classList.contains('home-card-cta')) {
      return { type: 'cta' };
    }
    if (active.classList && active.classList.contains('home-peek')) {
      return {
        type: 'peek',
        side: active.classList.contains('home-peek--left-1') || active.classList.contains('home-peek--left-2') ? 'left' : 'right',
        index: active.classList.contains('home-peek--left-2') || active.classList.contains('home-peek--right-2') ? 2 : 1
      };
    }
    return { type: 'other' };
  }

  function focusDeckTarget(target) {
    if (!els.deck) {
      return;
    }
    var node = null;
    if (target && target.type === 'peek') {
      node = els.deck.querySelector('.home-peek--' + target.side + '-' + target.index);
    }
    if (!node) {
      node = els.deck.querySelector('.home-card-cta');
    }
    if (node && typeof node.focus === 'function') {
      node.focus({ preventScroll: true });
    }
  }

  function resetDeckDragVisual() {
    if (!els.deck) {
      return;
    }
    els.deck.classList.remove('is-dragging', 'is-releasing', 'is-committing');
    els.deck.style.removeProperty('--deck-drag-x');
    els.deck.style.removeProperty('--deck-drag-rot');
  }

  function renderDeck(options) {
    var opts = options || {};
    var demo = state.central;
    if (!demo || !els.deck) {
      return;
    }
    var focusInfo = opts.focusInfo !== undefined ? opts.focusInfo : captureDeckFocus();
    var neighbors = getDeckNeighbors(demo, 2);
    var animMap = {
      deal: 'is-dealt',
      switch: 'is-switching',
      'slide-next': 'is-slide-from-right',
      'slide-prev': 'is-slide-from-left'
    };
    var animClass = opts.animate ? (animMap[opts.animate] || '') : '';

    if (els.heroLabel) {
      els.heroLabel.textContent = state.deckMode === 'draw'
        ? '本次抽中的实验'
        : state.deckMode === 'peek'
          ? '相邻推荐实验'
          : '历史总榜精选';
    }

    var peeks = [];
    ['left', 'right'].forEach(function(side) {
      (neighbors[side] || []).slice(0, 2).forEach(function(item, index) {
        peeks.push(peekCardHtml(item, side, index + 1));
      });
    });

    resetDeckDragVisual();
    els.deck.innerHTML = centerCardHtml(demo, animClass) + peeks.join('');
    els.deck.setAttribute('data-central-slug', demo.slug);
    updateDeckModeUi();

    if (opts.focusCta || (focusInfo && focusInfo.type === 'peek')) {
      focusDeckTarget({ type: 'cta' });
    } else if (focusInfo) {
      focusDeckTarget(focusInfo);
    }
  }

  function updateDeckModeUi() {
    if (els.featuredBack) {
      els.featuredBack.hidden = isFeaturedMode();
      els.featuredBack.disabled = state.busy || !state.ready;
    }
  }

  function setDeckBusy(busy) {
    state.busy = !!busy;
    if (els.deck) {
      els.deck.classList.toggle('is-busy', !!busy);
      els.deck.setAttribute('aria-busy', busy ? 'true' : 'false');
      els.deck.querySelectorAll('.home-peek').forEach(function(btn) {
        btn.disabled = !!busy;
      });
    }
    if (els.drawBtn) {
      els.drawBtn.disabled = !!busy || !state.ready;
    }
    updateDeckModeUi();
  }

  function announceDeckResult() {
    if (!state.central) {
      return;
    }
    var prefix = state.deckMode === 'draw' ? '抽到了：' : state.deckMode === 'peek' ? '已切换到：' : '历史总榜精选：';
    setStatus(prefix + state.central.title);
  }

  function drawRandom() {
    if (state.busy || !state.ready || !state.central) {
      return;
    }
    var next = L.weightedPick(state.demos, Math.random, state.central.slug);
    if (!next) {
      return;
    }
    var label = els.drawBtn ? els.drawBtn.querySelector('.home-draw-btn-label') : null;

    if (prefersReducedMotion()) {
      state.central = next;
      state.deckMode = 'draw';
      renderDeck();
      announceDeckResult();
      return;
    }

    setDeckBusy(true);
    if (label) label.textContent = '洗牌中…';
    els.drawBtn.classList.add('is-drawing');
    els.deck.classList.add('is-shuffling');
    setStatus('正在洗牌，抽取一张实验…');

    window.setTimeout(function() {
      els.deck.classList.remove('is-shuffling');
      state.central = next;
      state.deckMode = 'draw';
      renderDeck({ animate: 'deal' });
      announceDeckResult();
      window.setTimeout(function() {
        setDeckBusy(false);
        if (label) label.textContent = '抽一张实验';
        els.drawBtn.classList.remove('is-drawing');
      }, 420);
    }, 400);
  }

  function returnToFeatured() {
    if (state.busy || !state.ready) {
      return;
    }
    var next = L.pickFeaturedCenter(state.demos, new Date(), state.featuredSlugs) ||
      L.getFeaturedDemos(state.demos, state.featuredSlugs)[0];
    if (!next) {
      return;
    }
    state.central = next;
    state.deckMode = 'featured';
    if (prefersReducedMotion()) {
      renderDeck();
      announceDeckResult();
      return;
    }
    renderDeck({ animate: 'switch' });
    setDeckBusy(true);
    announceDeckResult();
    window.setTimeout(function() {
      setDeckBusy(false);
    }, 440);
  }

  function switchCentral(slug, options) {
    var opts = options || {};
    if (state.busy || !state.ready) {
      return false;
    }
    var next = state.demosBySlug[slug];
    if (!next || !state.central || next.slug === state.central.slug) {
      return false;
    }
    var focusInfo = opts.focusInfo !== undefined ? opts.focusInfo : captureDeckFocus();
    var direction = opts.direction || '';
    var nextMode = (state.deckMode === 'featured' && isFeaturedSlug(next.slug)) ? 'featured' : 'peek';
    if (prefersReducedMotion()) {
      state.central = next;
      state.deckMode = nextMode;
      renderDeck({
        focusInfo: focusInfo,
        focusCta: opts.focusCta === true || !!(focusInfo && focusInfo.type === 'peek')
      });
      announceDeckResult();
      return true;
    }
    state.central = next;
    state.deckMode = nextMode;
    var animate = direction === 'next' ? 'slide-next' : direction === 'prev' ? 'slide-prev' : 'switch';
    renderDeck({
      animate: animate,
      focusInfo: focusInfo,
      focusCta: opts.focusCta === true || !!(focusInfo && focusInfo.type === 'peek')
    });
    setDeckBusy(true);
    announceDeckResult();
    window.setTimeout(function() {
      setDeckBusy(false);
    }, 440);
    return true;
  }

  function switchRelative(direction) {
    if (state.busy || !state.ready || !state.central) {
      return false;
    }
    var neighbors = getDeckNeighbors(state.central, 1);
    var target = direction === 'prev' ? neighbors.left[0] : neighbors.right[0];
    if (!target) {
      return false;
    }
    var focusInfo = captureDeckFocus();
    return switchCentral(target.slug, {
      direction: direction,
      focusInfo: focusInfo
    });
  }

  // ── 卡组横向拖拽 / 轻扫 ─────────────────────────────────

  function pointerNow() {
    return window.performance && typeof window.performance.now === 'function'
      ? window.performance.now()
      : Date.now();
  }

  function suppressDeckClick() {
    swipe.suppressClick = true;
    if (swipe.suppressTimer) {
      window.clearTimeout(swipe.suppressTimer);
    }
    swipe.suppressTimer = window.setTimeout(function() {
      swipe.suppressClick = false;
      swipe.suppressTimer = 0;
    }, 80);
  }

  function clearSwipeTracking() {
    swipe.down = false;
    swipe.pointerId = null;
    swipe.axis = null;
    swipe.moved = false;
    swipe.samples = [];
  }

  function applyDeckDragVisual(dx, cardWidth) {
    if (!els.deck || prefersReducedMotion()) {
      return;
    }
    var neighbors = swipe.neighbors || { left: [], right: [] };
    var hasPrev = !!(neighbors.left && neighbors.left[0]);
    var hasNext = !!(neighbors.right && neighbors.right[0]);
    var visualX = L.clampDragOffset(dx, hasPrev, hasNext, cardWidth);
    var rot = Math.max(-5, Math.min(5, (visualX / cardWidth) * 7));
    els.deck.style.setProperty('--deck-drag-x', visualX.toFixed(2) + 'px');
    els.deck.style.setProperty('--deck-drag-rot', rot.toFixed(2) + 'deg');
  }

  function snapDeckBack() {
    if (prefersReducedMotion()) {
      resetDeckDragVisual();
      return;
    }
    if (!els.deck) {
      return;
    }
    els.deck.classList.remove('is-dragging');
    els.deck.classList.add('is-releasing');
    swipe.releasing = true;
    els.deck.style.setProperty('--deck-drag-x', '0px');
    els.deck.style.setProperty('--deck-drag-rot', '0deg');
    window.setTimeout(function() {
      resetDeckDragVisual();
      swipe.releasing = false;
    }, DECK_SWIPE_ANIM_MS);
  }

  function commitDeckSwipe(direction, target) {
    if (!els.deck || !target) {
      resetDeckDragVisual();
      return;
    }
    if (prefersReducedMotion()) {
      resetDeckDragVisual();
      swipe.releasing = false;
      switchCentral(target.slug, { direction: direction, focusCta: false });
      return;
    }
    var cardWidth = swipe.cardWidth || 300;
    var outX = Math.max(190, cardWidth * 0.86);
    var signedX = direction === 'next' ? -outX : outX;
    var outRot = direction === 'next' ? -7 : 7;
    swipe.releasing = true;
    els.deck.classList.remove('is-dragging');
    els.deck.classList.add('is-committing');
    els.deck.style.setProperty('--deck-drag-x', signedX.toFixed(0) + 'px');
    els.deck.style.setProperty('--deck-drag-rot', outRot + 'deg');
    // 等旧卡滑出过渡真正结束再重新渲染，避免中途打断造成跳变
    var center = els.deck.querySelector('.home-deck-center');
    var finished = false;
    var fallbackTimer = 0;
    function finishCommit() {
      if (finished) {
        return;
      }
      finished = true;
      if (center) {
        center.removeEventListener('transitionend', onCommitTransitionEnd);
      }
      if (fallbackTimer) {
        window.clearTimeout(fallbackTimer);
        fallbackTimer = 0;
      }
      resetDeckDragVisual();
      swipe.releasing = false;
      if (!els.deck) {
        return;
      }
      var switched = switchCentral(target.slug, { direction: direction });
      if (!switched) {
        swipe.releasing = false;
      }
    }
    function onCommitTransitionEnd(event) {
      if (event.target === center && event.propertyName === 'translate') {
        finishCommit();
      }
    }
    if (center) {
      center.addEventListener('transitionend', onCommitTransitionEnd);
    }
    fallbackTimer = window.setTimeout(finishCommit, DECK_SWIPE_ANIM_MS + 180);
  }

  function onDeckPointerDown(event) {
    if (!els.deck || !state.ready || state.busy || swipe.releasing || swipe.down) {
      return;
    }
    if (event.pointerType === 'mouse' && event.button !== 0) {
      return;
    }
    if (event.isPrimary === false) {
      return;
    }
    if (!state.central) {
      return;
    }
    swipe.pointerId = event.pointerId;
    swipe.down = true;
    swipe.axis = null;
    swipe.moved = false;
    swipe.startX = event.clientX;
    swipe.startY = event.clientY;
    swipe.lastX = event.clientX;
    swipe.lastY = event.clientY;
    swipe.samples = [{ x: event.clientX, t: pointerNow() }];
    swipe.neighbors = getDeckNeighbors(state.central, 1);
    var card = els.deck.querySelector('.home-card--center');
    swipe.cardWidth = card ? Math.max(1, card.getBoundingClientRect().width) : 300;
  }

  function onDeckPointerMove(event) {
    if (!swipe.down || event.pointerId !== swipe.pointerId) {
      return;
    }
    var x = event.clientX;
    var y = event.clientY;
    swipe.lastX = x;
    swipe.lastY = y;
    var dx = x - swipe.startX;
    var dy = y - swipe.startY;
    if (!swipe.axis) {
      var absX = Math.abs(dx);
      var absY = Math.abs(dy);
      if (Math.max(absX, absY) < 6) {
        return;
      }
      if (absX > absY * 1.15) {
        swipe.axis = 'x';
        swipe.moved = true;
        if (els.deck.setPointerCapture && event.pointerId !== undefined) {
          try {
            els.deck.setPointerCapture(event.pointerId);
          } catch (e) {
            // 某些触摸环境不支持 pointer capture，继续用普通事件
          }
        }
        if (!prefersReducedMotion()) {
          els.deck.classList.add('is-dragging');
        }
      } else {
        // 纵向滚动交给浏览器，不拦截，也不触发点击抑制
        clearSwipeTracking();
        return;
      }
    }
    if (swipe.axis !== 'x') {
      return;
    }
    if (event.cancelable) {
      event.preventDefault();
    }
    swipe.moved = true;
    swipe.samples.push({ x: x, t: pointerNow() });
    if (swipe.samples.length > 6) {
      swipe.samples.shift();
    }
    applyDeckDragVisual(dx, swipe.cardWidth || 300);
  }

  function abandonSwipeGesture() {
    if (!swipe.down) {
      return;
    }
    var wasHorizontal = swipe.axis === 'x';
    var pointerId = swipe.pointerId;
    clearSwipeTracking();
    if (wasHorizontal && els.deck && els.deck.releasePointerCapture && pointerId !== null) {
      try {
        els.deck.releasePointerCapture(pointerId);
      } catch (e) {
        // 指针已释放
      }
    }
    if (wasHorizontal) {
      snapDeckBack();
    }
  }

  function onDeckPointerAbort(event) {
    if (!swipe.down) {
      return;
    }
    if (event && event.pointerId !== undefined && event.pointerId !== null &&
        event.pointerId !== swipe.pointerId) {
      return;
    }
    abandonSwipeGesture();
  }

  function onDeckLostPointerCapture(event) {
    // 触摸指针最初隐式捕获在卡片子节点上，转移到 deck 时子节点的 lostpointercapture 会冒泡上来，忽略它
    if (event && event.target !== els.deck) {
      return;
    }
    onDeckPointerAbort(event);
  }

  function onDeckPointerUp(event) {
    if (!swipe.down || (event && event.pointerId !== swipe.pointerId)) {
      return;
    }
    var pointerId = swipe.pointerId;
    var wasHorizontal = swipe.axis === 'x';
    var wasMoved = swipe.moved;
    var cancelled = event && event.type === 'pointercancel';
    var endX = event && !cancelled && typeof event.clientX === 'number' ? event.clientX : swipe.lastX;
    var endY = event && !cancelled && typeof event.clientY === 'number' ? event.clientY : swipe.lastY;
    var dx = endX - swipe.startX;
    var dy = endY - swipe.startY;
    if (!cancelled && swipe.samples && swipe.samples.length) {
      // 追加松手时刻样本：停顿后松手时，过期速度会在时间窗口外被清零
      swipe.samples.push({ x: endX, t: pointerNow() });
      if (swipe.samples.length > 7) {
        swipe.samples.shift();
      }
    }
    var vx = L.computeSwipeVelocityX(swipe.samples);
    var neighbors = swipe.neighbors || { left: [], right: [] };
    var cardWidth = swipe.cardWidth || 300;

    clearSwipeTracking();
    if (wasHorizontal && els.deck && els.deck.releasePointerCapture && pointerId !== null) {
      try {
        els.deck.releasePointerCapture(pointerId);
      } catch (e) {
        // 指针已释放
      }
    }

    if (!wasHorizontal) {
      return;
    }
    if (wasMoved) {
      suppressDeckClick();
    }
    if (cancelled) {
      snapDeckBack();
      return;
    }

    var direction = L.resolveSwipeDirection({
      dx: dx,
      dy: dy,
      vx: vx,
      cardWidth: cardWidth
    });
    var target = null;
    if (direction === 'prev') {
      target = neighbors.left && neighbors.left[0];
    } else if (direction === 'next') {
      target = neighbors.right && neighbors.right[0];
    }
    if (!target) {
      direction = null;
    }

    if (direction && target) {
      commitDeckSwipe(direction, target);
    } else {
      snapDeckBack();
    }
  }

  // ── 主题花色 ────────────────────────────────────────────

  function renderThemes() {
    if (!els.suits) {
      return;
    }
    var activeEl = document.activeElement;
    var focusCat = activeEl && els.suits.contains(activeEl) && activeEl.getAttribute
      ? activeEl.getAttribute('data-suit-category')
      : null;
    els.suits.innerHTML = state.categories.map(function(cat) {
      var active = state.category === cat.id;
      var count = Array.isArray(cat.demos) ? cat.demos.length : 0;
      return '' +
        '<button type="button" class="home-suit' + (active ? ' is-active' : '') + '" data-suit-category="' + esc(cat.id) + '" aria-pressed="' + (active ? 'true' : 'false') + '">' +
          '<span class="home-suit-icon" aria-hidden="true"><i class="ti ' + esc(cat.icon || 'ti-apps') + '"></i></span>' +
          '<span class="home-suit-name">' + esc(cat.name) + '</span>' +
          '<span class="home-suit-tag">' + esc(taglineFor(cat.id)) + '</span>' +
          '<span class="home-suit-count">' + count + ' 张</span>' +
        '</button>';
    }).join('');
    if (focusCat) {
      var suits = els.suits.querySelectorAll('[data-suit-category]');
      for (var i = 0; i < suits.length; i++) {
        if (suits[i].getAttribute('data-suit-category') === focusCat) {
          suits[i].focus({ preventScroll: true });
          break;
        }
      }
    }
  }

  // ── 收藏墙 ──────────────────────────────────────────────

  function lockedSlotHtml() {
    return '' +
      '<div class="home-mini-card is-locked" aria-hidden="true">' +
        '<span class="home-mini-lock"><i class="ti ti-lock"></i></span>' +
        '<strong>???</strong>' +
        '<span class="home-mini-cat">未解锁</span>' +
      '</div>';
  }

  function playedSlotHtml(demo) {
    return '' +
      '<a class="home-mini-card is-played rarity-' + esc(demo.rarity) + '" href="' + esc(demo.href) + '" data-demo-slug="' + esc(demo.slug) + '">' +
        '<span class="home-mini-top">' +
          '<span class="home-rarity rarity-' + esc(demo.rarity) + '"><i class="ti ' + rarityIcon(demo.rarity) + '" aria-hidden="true"></i>' + esc(demo.rarity) + '</span>' +
          '<span class="home-mini-played"><i class="ti ti-check" aria-hidden="true"></i>已玩</span>' +
        '</span>' +
        '<strong>' + esc(demo.title) + '</strong>' +
        '<span class="home-mini-cat"><i class="ti ' + esc(demo.categoryIcon || 'ti-apps') + '" aria-hidden="true"></i>' + esc(demo.categoryName) + '</span>' +
      '</a>';
  }

  function renderCollection() {
    if (!els.collectionBody) {
      return;
    }
    var total = state.demos.length;
    var playedDemos = state.played.map(function(item) {
      return state.demosBySlug[item.slug];
    }).filter(Boolean);
    var count = playedDemos.length;
    var ratio = total > 0 ? count / total : 0;

    var progressHtml = '' +
      '<div class="home-progress-row">' +
        '<div class="home-progress-text">' +
          '<strong>已玩 ' + count + '/' + total + '</strong>' +
          '<span>' + (count === 0
            ? '从第一张卡开始，点亮你的收藏墙'
            : count >= total
              ? '全部图鉴已点亮'
              : '再玩 ' + (total - count) + ' 张，解锁完整图鉴') + '</span>' +
        '</div>' +
        '<div class="home-progress-track" role="progressbar" aria-label="已玩进度" aria-valuemin="0" aria-valuemax="' + total + '" aria-valuenow="' + count + '">' +
          '<span style="transform:scaleX(' + ratio.toFixed(4) + ')"></span>' +
        '</div>' +
      '</div>';

    if (count === 0) {
      var locked = [];
      for (var i = 0; i < 4; i++) locked.push(lockedSlotHtml());
      els.collectionBody.innerHTML = progressHtml +
        '<div class="home-collection-empty">' +
          '<div class="home-collection-empty-copy">' +
            '<span class="home-collection-icon" aria-hidden="true"><i class="ti ti-cards"></i></span>' +
            '<div>' +
              '<h3>收藏墙还空着</h3>' +
              '<p>还没有翻开任何卡牌。从今日推荐开始，或者抽一张卡；点进玩过的实验会自动出现在这里。</p>' +
            '</div>' +
          '</div>' +
          '<div class="home-collection-actions">' +
            '<button type="button" class="home-ghost-btn" data-action="draw-first"><i class="ti ti-cards" aria-hidden="true"></i>抽第一张</button>' +
            '<button type="button" class="home-ghost-btn" data-action="browse-directory"><i class="ti ti-layout-grid" aria-hidden="true"></i>逛逛目录</button>' +
          '</div>' +
        '</div>' +
        '<div class="home-collection-slots">' + locked.join('') + '</div>';
      return;
    }

    var recent = L.recentPlayed(state.played, 5).map(function(item) {
      return state.demosBySlug[item.slug];
    }).filter(Boolean);
    var slots = recent.map(playedSlotHtml);
    if (count < total) {
      var lockCount = Math.max(1, COLLECTION_SLOTS - recent.length);
      for (var j = 0; j < lockCount; j++) slots.push(lockedSlotHtml());
    }
    els.collectionBody.innerHTML = progressHtml +
      '<div class="home-collection-slots">' + slots.join('') + '</div>';
  }

  // ── 目录区 ──────────────────────────────────────────────

  function highlightText(text, query) {
    return L.splitHighlight(text, query).map(function(part) {
      return part.match ? '<mark>' + esc(part.text) + '</mark>' : esc(part.text);
    }).join('');
  }

  function renderFilterTags() {
    if (!els.filterTags) {
      return;
    }
    var activeEl = document.activeElement;
    var focusCategory = activeEl && els.filterTags.contains(activeEl) && activeEl.getAttribute
      ? activeEl.getAttribute('data-filter-category')
      : null;
    var html = '<button type="button" class="filter-tag' + (state.category === 'all' ? ' active' : '') + '" data-filter-category="all" aria-pressed="' + (state.category === 'all' ? 'true' : 'false') + '">' +
      '<i class="ti ti-apps" aria-hidden="true"></i>全部<span class="filter-count">' + state.demos.length + '</span></button>';
    html += state.categories.map(function(cat) {
      var active = state.category === cat.id;
      var count = Array.isArray(cat.demos) ? cat.demos.length : 0;
      return '<button type="button" class="filter-tag' + (active ? ' active' : '') + '" data-filter-category="' + esc(cat.id) + '" aria-pressed="' + (active ? 'true' : 'false') + '">' +
        '<i class="ti ' + esc(cat.icon || 'ti-apps') + '" aria-hidden="true"></i>' + esc(cat.name) +
        '<span class="filter-count">' + count + '</span></button>';
    }).join('');
    els.filterTags.innerHTML = html;
    if (focusCategory) {
      var tags = els.filterTags.querySelectorAll('[data-filter-category]');
      for (var i = 0; i < tags.length; i++) {
        if (tags[i].getAttribute('data-filter-category') === focusCategory) {
          tags[i].focus({ preventScroll: true });
          break;
        }
      }
    }
  }

  function directoryCardHtml(demo, query) {
    var played = !!state.playedSet[demo.slug];
    var cover = L.getDemoCover(demo.slug);
    var coverHtml = cover
      ? '<div class="home-dir-cover">' +
          '<img src="' + esc(cover.src) + '" alt="" loading="lazy" decoding="async"' +
            (cover.catalogPosition ? ' style="--cover-pos:' + esc(cover.catalogPosition) + '"' : '') + '>' +
        '</div>'
      : '';
    return '' +
      '<a class="home-dir-card rarity-' + esc(demo.rarity) + (played ? ' is-played' : '') + (cover ? ' has-cover' : '') + '"' +
        ' href="' + esc(demo.href) + '"' +
        ' data-dir-slug="' + esc(demo.slug) + '"' +
        ' data-demo-slug="' + esc(demo.slug) + '"' +
        ' data-category="' + esc(demo.categoryId) + '"' +
        ' data-rarity="' + esc(demo.rarity) + '">' +
        coverHtml +
        '<div class="home-dir-body">' +
          '<div class="home-dir-top">' +
            '<span class="home-rarity rarity-' + esc(demo.rarity) + '"><i class="ti ' + rarityIcon(demo.rarity) + '" aria-hidden="true"></i>' + esc(demo.rarity) + '</span>' +
            (played ? '<span class="home-dir-played"><i class="ti ti-check" aria-hidden="true"></i>已玩</span>' : '') +
          '</div>' +
          '<span class="home-dir-icon" aria-hidden="true"><i class="ti ' + esc(demo.icon || 'ti-sparkles') + '"></i></span>' +
          '<h4 class="home-dir-title">' + highlightText(demo.title, query) + '</h4>' +
          '<p class="home-dir-desc">' + highlightText(demo.desc, query) + '</p>' +
          '<div class="home-dir-meta">' +
            '<span><i class="ti ' + esc(demo.categoryIcon || 'ti-apps') + '" aria-hidden="true"></i>' + esc(demo.categoryName) + '</span>' +
            '<span class="home-dir-go" aria-hidden="true"><i class="ti ti-arrow-up-right"></i></span>' +
          '</div>' +
        '</div>' +
      '</a>';
  }

  function updateDirectoryStats(visible) {
    if (els.visibleCount) els.visibleCount.textContent = String(visible);
    if (els.totalCount) els.totalCount.textContent = String(state.demos.length);
    if (els.searchClear) els.searchClear.hidden = !state.query;
  }

  function renderDirectory() {
    if (!els.cards) {
      return;
    }
    var filtered = L.filterDemos(state.demos, {
      categoryId: state.category,
      query: state.query
    });
    var sorted;
    if (state.sortMode === 'random') {
      if (!state.randomRanks) {
        state.randomRanks = L.createShuffleRanks(state.demos, Math.random);
      }
      sorted = L.sortDemosByRanks(filtered, state.randomRanks);
    } else {
      sorted = L.sortDemos(filtered, state.sortMode);
    }
    var groups = L.groupDemosByCategory(sorted, state.categories);
    var visible = filtered.length;

    updateDirectoryStats(visible);

    if (visible === 0) {
      if (els.noResults) {
        var categoryText = state.category !== 'all' ? '在「' + categoryName(state.category) + '」分类中' : '';
        var queryText = state.query ? '与「' + state.query + '」匹配' : '';
        if (els.noResultsText) {
          els.noResultsText.textContent = '没有找到' + categoryText + queryText + '的实验。换个关键词，或者清除筛选看看全部 ' + state.demos.length + ' 张卡。';
        }
        els.noResults.hidden = false;
      }
      els.cards.innerHTML = '';
      return;
    }

    if (els.noResults) {
      els.noResults.hidden = true;
    }
    els.cards.innerHTML = groups.map(function(group) {
      var fullCount = categoryTotal(group.id);
      var countLabel = group.demos.length === fullCount
        ? group.demos.length + ' 张'
        : group.demos.length + ' / ' + fullCount + ' 张';
      return '' +
        '<section class="home-cat-section" data-category="' + esc(group.id) + '">' +
          '<div class="home-cat-head">' +
            '<h3><i class="ti ' + esc(group.icon || 'ti-apps') + '" aria-hidden="true"></i>' + esc(group.name) + '</h3>' +
            '<span class="home-cat-count">' + countLabel + '</span>' +
            '<span class="home-cat-note">' + esc(taglineFor(group.id)) + '</span>' +
          '</div>' +
          '<div class="home-card-grid">' +
            group.demos.map(function(demo) { return directoryCardHtml(demo, state.query); }).join('') +
          '</div>' +
        '</section>';
    }).join('');
  }

  function updatePlayedMarkers() {
    if (!els.cards) {
      return;
    }
    els.cards.querySelectorAll('.home-dir-card').forEach(function(card) {
      var slug = card.getAttribute('data-dir-slug');
      var played = !!state.playedSet[slug];
      card.classList.toggle('is-played', played);
      var top = card.querySelector('.home-dir-top');
      var flag = card.querySelector('.home-dir-played');
      if (played && !flag && top) {
        flag = document.createElement('span');
        flag.className = 'home-dir-played';
        flag.innerHTML = '<i class="ti ti-check" aria-hidden="true"></i>已玩';
        top.appendChild(flag);
      } else if (!played && flag) {
        flag.remove();
      }
    });
  }

  function setCategory(categoryId, options) {
    var opts = options || {};
    if (categoryId !== 'all' && !state.categories.some(function(cat) { return cat.id === categoryId; })) {
      return;
    }
    state.category = categoryId;
    if (opts.clearQuery) {
      state.query = '';
      if (els.search) els.search.value = '';
    }
    renderFilterTags();
    renderThemes();
    renderDirectory();
    if (opts.focusSearch && els.search) {
      els.search.focus();
    }
  }

  function clearAllFilters() {
    state.query = '';
    if (els.search) els.search.value = '';
    state.category = 'all';
    renderFilterTags();
    renderThemes();
    renderDirectory();
    if (els.search) els.search.focus();
  }

  function scrollToDirectory() {
    if (!els.directory) return;
    els.directory.scrollIntoView({
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      block: 'start'
    });
  }

  function syncSortButtons() {
    if (!els.sort) return;
    els.sort.querySelectorAll('.home-sort-btn').forEach(function(btn) {
      var active = btn.getAttribute('data-sort') === state.sortMode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function ensureDateSortButton() {
    // 当前 demos.json 没有发布日期字段，因此默认不显示「最新」；未来数据补上后自动出现。
    if (!L.hasDateData(state.demos) || !els.sort) {
      return;
    }
    if (els.sort.querySelector('[data-sort="latest"]')) {
      return;
    }
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'home-sort-btn';
    btn.setAttribute('data-sort', 'latest');
    btn.setAttribute('aria-pressed', 'false');
    btn.textContent = '最新';
    var randomBtn = els.sort.querySelector('[data-sort="random"]');
    els.sort.insertBefore(btn, randomBtn || null);
  }

  // ── 导航修正 ────────────────────────────────────────────

  function polishHeader() {
    var header = document.querySelector('.site-header');
    if (header) {
      header.classList.add('home-header');
    }
    document.querySelectorAll('.site-header nav a').forEach(function(link) {
      var text = (link.textContent || '').trim();
      var href = link.getAttribute('href') || '';
      if (text === '源码' || /github\.com/i.test(href)) {
        link.setAttribute('href', REPO_URL);
        link.setAttribute('target', '_blank');
        link.setAttribute('rel', 'noopener noreferrer');
      }
    });
  }

  // ── 初始化与事件 ────────────────────────────────────────

  function parseInlineData() {
    var node = $('demos-data');
    if (!node) {
      throw new Error('缺少首页数据块');
    }
    var raw = (node.textContent || '').trim();
    if (!raw) {
      throw new Error('首页数据为空');
    }
    var data = JSON.parse(raw);
    if (!data || !Array.isArray(data.categories) || data.categories.length === 0) {
      throw new Error('首页数据格式不正确');
    }
    return data;
  }

  function showError(message) {
    if (els.main) els.main.setAttribute('data-home-state', 'error');
    state.ready = false;
    state.busy = false;
    var safe = esc(message || '数据加载失败，请刷新重试');
    if (els.deck) {
      els.deck.innerHTML = '<div class="home-error-panel" role="alert">' +
        '<i class="ti ti-alert-triangle" aria-hidden="true"></i>' +
        '<h2>实验卡片没能加载出来</h2>' +
        '<p>' + safe + '</p>' +
        '<a class="home-ghost-btn" href="">刷新重试</a>' +
      '</div>';
    }
    if (els.drawBtn) els.drawBtn.disabled = true;
    if (els.suits) els.suits.innerHTML = '<div class="home-inline-loading">主题暂时不可用</div>';
    if (els.collectionBody) els.collectionBody.innerHTML = '<div class="home-inline-loading">收藏进度暂时不可用</div>';
    if (els.cards) els.cards.innerHTML = '<div class="home-inline-loading">目录暂时不可用</div>';
    if (els.filterTags) els.filterTags.innerHTML = '';
  }

  function bootstrapData() {
    var data;
    try {
      data = parseInlineData();
    } catch (error) {
      showError(error && error.message ? error.message : '数据加载失败，请刷新重试');
      return false;
    }
    state.data = data;
    state.categories = data.categories;
    state.demos = L.flattenDemos(data);
    if (state.demos.length === 0) {
      showError('实验数据为空，请刷新重试');
      return false;
    }
    var bySlug = {};
    state.demos.forEach(function(demo) { bySlug[demo.slug] = demo; });
    state.demosBySlug = bySlug;

    loadPlayed();

    var stats = L.countStats(state.demos, state.categories);
    document.querySelectorAll('[data-demo-total]').forEach(function(node) {
      node.textContent = String(stats.total);
    });
    document.querySelectorAll('[data-category-total]').forEach(function(node) {
      node.textContent = String(stats.categoryCount);
    });
    if (els.totalCount) els.totalCount.textContent = String(stats.total);

    state.featuredSlugs = L.FEATURED_SLUGS.slice();
    state.central = L.pickFeaturedCenter(state.demos, new Date(), state.featuredSlugs) ||
      L.pickDailyRecommendation(state.demos, new Date());
    state.deckMode = 'featured';
    return true;
  }

  /**
   * 后台尝试用 /leaderboard 历史总榜前 5 更新精选卡组。
   * 首屏已用静态五张立即渲染；只有凑满 5 个有效 slug 才覆盖静态兜底，
   * 此请求 8 秒超时，失败/超时/不足 5 个时静默保留静态五张。
   */
  function refreshFeaturedFromLeaderboard() {
    if (typeof window.fetch !== 'function') {
      return;
    }
    var controller = typeof window.AbortController === 'function' ? new window.AbortController() : null;
    var timer = 0;
    if (controller) {
      timer = window.setTimeout(function() { controller.abort(); }, 8000);
    }
    window.fetch('https://numfeel-api.996.ninja/leaderboard', controller ? { signal: controller.signal } : undefined)
      .then(function(response) {
        if (!response || !response.ok) {
          throw new Error('bad status');
        }
        return response.json();
      })
      .then(function(body) {
        if (timer) window.clearTimeout(timer);
        if (!body || body.status !== 200 || !body.data || !Array.isArray(body.data.allTime)) {
          return;
        }
        var nextSlugs = [];
        var seen = {};
        body.data.allTime.forEach(function(entry) {
          if (nextSlugs.length >= L.FEATURED_SLUGS.length || !entry || !entry.path) {
            return;
          }
          var slug = L.slugFromHref(entry.path);
          if (slug && !seen[slug] && state.demosBySlug[slug]) {
            seen[slug] = true;
            nextSlugs.push(slug);
          }
        });
        if (nextSlugs.length < L.FEATURED_SLUGS.length) {
          return;
        }
        if (nextSlugs.join(',') === state.featuredSlugs.join(',')) {
          return;
        }
        state.featuredSlugs = nextSlugs;
        if (state.deckMode === 'featured' && state.central && !isFeaturedSlug(state.central.slug)) {
          state.central = L.pickFeaturedCenter(state.demos, new Date(), state.featuredSlugs) || state.central;
        }
        if (state.deckMode === 'featured' && !state.busy) {
          renderDeck();
        }
      })
      .catch(function() {
        if (timer) window.clearTimeout(timer);
        // 静默保留静态精选五张，不影响首屏
      });
  }

  function isEditableTarget(target) {
    if (!target || !target.tagName) {
      return false;
    }
    var tag = target.tagName.toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') {
      return true;
    }
    return !!target.isContentEditable;
  }

  function bindEvents() {
    if (els.drawBtn) {
      els.drawBtn.addEventListener('click', drawRandom);
    }
    if (els.featuredBack) {
      els.featuredBack.addEventListener('click', returnToFeatured);
    }

    if (els.deck) {
      els.deck.addEventListener('pointerdown', onDeckPointerDown);
      els.deck.addEventListener('pointermove', onDeckPointerMove, { passive: false });
      els.deck.addEventListener('pointerup', onDeckPointerUp);
      els.deck.addEventListener('pointercancel', onDeckPointerUp);
      els.deck.addEventListener('lostpointercapture', onDeckLostPointerCapture);
      // 指针离开 deck 后在窗口外松手 / 窗口失焦时兜底清理，避免残留 swipe.down 脏状态
      window.addEventListener('pointerup', onDeckPointerUp);
      window.addEventListener('pointercancel', onDeckPointerUp);
      window.addEventListener('blur', onDeckPointerAbort);
      els.deck.addEventListener('dragstart', function(event) {
        event.preventDefault();
      });
      els.deck.addEventListener('click', function(event) {
        var peek = event.target.closest ? event.target.closest('.home-peek') : null;
        if (!peek) return;
        switchCentral(peek.getAttribute('data-peek-slug'));
      });
    }

    if (els.suits) {
      els.suits.addEventListener('click', function(event) {
        var suit = event.target.closest ? event.target.closest('.home-suit') : null;
        if (!suit) return;
        var cat = suit.getAttribute('data-suit-category');
        setCategory(cat, { clearQuery: true });
        scrollToDirectory();
      });
    }

    if (els.collectionJump) {
      els.collectionJump.addEventListener('click', scrollToDirectory);
    }

    if (els.main) {
      els.main.addEventListener('click', function(event) {
        var actionEl = event.target.closest ? event.target.closest('[data-action]') : null;
        if (!actionEl) return;
        var action = actionEl.getAttribute('data-action');
        if (action === 'draw-first') {
          if (els.hero) {
            els.hero.scrollIntoView({
              behavior: prefersReducedMotion() ? 'auto' : 'smooth',
              block: 'start'
            });
          }
          drawRandom();
        } else if (action === 'browse-directory') {
          scrollToDirectory();
        }
      });
    }

    if (els.filterTags) {
      els.filterTags.addEventListener('click', function(event) {
        var tag = event.target.closest ? event.target.closest('[data-filter-category]') : null;
        if (!tag) return;
        setCategory(tag.getAttribute('data-filter-category'));
      });
    }

    if (els.sort) {
      els.sort.addEventListener('click', function(event) {
        var btn = event.target.closest ? event.target.closest('.home-sort-btn') : null;
        if (!btn) return;
        var mode = btn.getAttribute('data-sort');
        if (!mode) return;
        if (mode === 'random') {
          state.randomRanks = L.createShuffleRanks(state.demos, Math.random);
        }
        state.sortMode = mode;
        syncSortButtons();
        renderDirectory();
      });
    }

    if (els.search) {
      els.search.addEventListener('input', function() {
        state.query = els.search.value.trim();
        renderDirectory();
      });
    }

    if (els.searchClear) {
      els.searchClear.addEventListener('click', function() {
        state.query = '';
        if (els.search) {
          els.search.value = '';
          els.search.focus();
        }
        renderDirectory();
      });
    }

    if (els.clearFilters) {
      els.clearFilters.addEventListener('click', clearAllFilters);
    }

    // 从首页点进 demo 即标记已玩（含 Cmd/Ctrl 点击新标签打开）
    // 拖动卡牌后的误触 click 会被拦截；右键 contextmenu / auxclick 不标记已玩。
    document.addEventListener('click', function(event) {
      if (swipe.suppressClick) {
        event.preventDefault();
        event.stopPropagation();
        swipe.suppressClick = false;
        if (swipe.suppressTimer) {
          window.clearTimeout(swipe.suppressTimer);
          swipe.suppressTimer = 0;
        }
        return;
      }
      if (typeof event.button === 'number' && event.button !== 0) {
        return;
      }
      var link = event.target.closest ? event.target.closest('a[data-demo-slug]') : null;
      if (!link) return;
      recordPlayed(link.getAttribute('data-demo-slug'));
    }, true);

    document.addEventListener('auxclick', function(event) {
      if (swipe.suppressClick) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      // 仅中键（在新标签打开）算一次进入；右键 auxclick 不标记已玩
      if (event.button !== 1) {
        return;
      }
      var link = event.target.closest ? event.target.closest('a[data-demo-slug]') : null;
      if (!link) return;
      recordPlayed(link.getAttribute('data-demo-slug'));
    }, true);

    document.addEventListener('keydown', function(event) {
      if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') &&
          !event.altKey && !event.ctrlKey && !event.metaKey && !isEditableTarget(event.target)) {
        var direction = event.key === 'ArrowLeft' ? 'prev' : 'next';
        if (switchRelative(direction)) {
          event.preventDefault();
          return;
        }
      }
      if ((event.ctrlKey || event.metaKey) && String(event.key).toLowerCase() === 'k') {
        event.preventDefault();
        if (els.search) {
          els.directory.scrollIntoView({
            behavior: prefersReducedMotion() ? 'auto' : 'smooth',
            block: 'start'
          });
          els.search.focus();
        }
        return;
      }
      if (event.key === 'Escape') {
        if (state.query) {
          event.preventDefault();
          state.query = '';
          if (els.search) {
            els.search.value = '';
            els.search.focus();
          }
          renderDirectory();
        } else if (state.category !== 'all') {
          event.preventDefault();
          setCategory('all');
        }
      }
    });
  }

  function cacheElements() {
    els.main = $('homeMain');
    els.hero = document.querySelector('.home-hero');
    els.heroLabel = $('homeHeroLabel');
    els.deck = $('homeDeck');
    els.drawBtn = $('homeDrawBtn');
    els.featuredBack = $('homeFeaturedBackBtn');
    els.drawStatus = $('homeDrawStatus');
    els.suits = $('homeSuits');
    els.collectionBody = $('homeCollectionBody');
    els.collectionJump = $('homeCollectionJump');
    els.directory = $('categoriesContainer');
    els.visibleCount = $('visibleCount');
    els.totalCount = $('totalCount');
    els.search = $('searchInput');
    els.searchClear = $('searchClear');
    els.sort = $('homeSort');
    els.filterTags = $('filterTags');
    els.noResults = $('noResults');
    els.noResultsText = $('noResultsText');
    els.clearFilters = $('clearFilters');
    els.cards = $('homeCards');
  }

  function init() {
    cacheElements();
    polishHeader();
    if (!bootstrapData()) {
      bindEvents();
      return;
    }
    state.ready = true;
    ensureDateSortButton();
    syncSortButtons();
    renderDeck();
    renderThemes();
    renderCollection();
    renderFilterTags();
    renderDirectory();
    bindEvents();
    setDeckBusy(false);
    if (els.main) els.main.setAttribute('data-home-state', 'ready');
    setStatus('历史总榜精选：' + state.central.title);
    refreshFeaturedFromLeaderboard();
  }

  if (document.readyState === 'complete') {
    init();
  } else {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  }
})();
