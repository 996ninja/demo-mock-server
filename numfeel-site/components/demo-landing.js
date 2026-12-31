/**
 * demo-landing.js — 详情页首屏增强（渐进增强，不改任何 demo 业务逻辑）。
 *
 * 批量铺开后，部分老页面仍把规则 / 长说明 / 大 Hero 放在主交互之前，
 * 移动端 390px 首屏看不到可操作控件。本脚本只在首屏主交互不在视口内时：
 *   1. 找到主交互控件所在的内容块，把它前移到页面标题 / Hero 之后；
 *   2. 若块内控件仍被块内大段说明压到折叠线以下，把控件所在的小组前移；
 *   3. 给过高的 Hero 加 .nf-compact-hero，压缩高度。
 * 改动只调整既有节点的顺序，不复制节点、不改 id、不碰事件监听。
 */
(function(global) {
  'use strict';

  var CONTROL_SELECTOR = 'button, input, select, textarea, [role="button"], a.btn, .btn';
  var EXCLUDE_SELECTOR = [
    '.site-header',
    '.site-rail',
    '.related-footer',
    '.nf-promo',
    '.share-modal',
    '#shareModal',
    '[data-nf-next-demo]',
    '.nf-next-demo',
    '.geo-qa',
    '.modal-backdrop',
    '.modal',
    '.modal-overlay',
    '.overlay',
    '[role="dialog"]',
    'footer',
    '.footer',
    '.zhihu-link-card',
    '.read-progress',
    '.site-backdrop',
    '.flash-overlay'
  ].join(', ');

  var INTRO_SELECTOR = [
    '.header', '.hero', '.masthead', '.article-header', '.subtitle',
    '.back-link', '.eyebrow', '.kicker', '.hero-sub', '.hero-deck',
    '.breadcrumb', 'header', 'h1'
  ].join(', ');

  function isChrome(el) {
    if (!el || el.nodeType !== 1) return true;
    if (el.matches && el.matches(EXCLUDE_SELECTOR)) return true;
    if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE' || el.tagName === 'LINK' || el.tagName === 'NOSCRIPT') return true;
    return false;
  }

  function isVisible(el) {
    if (!el || !el.getBoundingClientRect) return false;
    var r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    var node = el;
    while (node && node.nodeType === 1) {
      var cs = global.getComputedStyle(node);
      if (!cs || cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false;
      if (cs.position === 'fixed') return false;
      node = node.parentElement;
    }
    return true;
  }

  function contentChildren(parent) {
    var out = [];
    if (!parent) return out;
    var kids = parent.children || [];
    for (var i = 0; i < kids.length; i++) {
      if (!isChrome(kids[i])) out.push(kids[i]);
    }
    return out;
  }

  function findPrimaryControl() {
    var all = document.querySelectorAll(CONTROL_SELECTOR + ', canvas, [onclick]');
    var primary = null;
    var fallback = null;
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      if (!isVisible(el)) continue;
      if (el.closest && el.closest(EXCLUDE_SELECTOR)) continue;
      if (el.disabled) continue;
      if (el.tagName === 'INPUT' && (el.type === 'hidden' || el.type === 'file')) continue;
      if (el.tagName === 'CANVAS') {
        if (!fallback || el.getBoundingClientRect().top < fallback.getBoundingClientRect().top) fallback = el;
        continue;
      }
      if (!el.matches(CONTROL_SELECTOR)) {
        // onclick 卡片 / 可点击 div 只作为兜底
        if (!fallback || el.getBoundingClientRect().top < fallback.getBoundingClientRect().top) fallback = el;
        continue;
      }
      if (el.tagName === 'BUTTON' && !el.id && el.className && /close|share|menu|toggle-nav/i.test(el.className)) continue;
      // 跳过弹窗关闭 / 结果区里默认不展示的按钮
      var cs = global.getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none' || cs.position === 'fixed') continue;
      var er = el.getBoundingClientRect();
      if (er.bottom < 0) continue;
      if (!primary || er.top < primary.getBoundingClientRect().top) {
        primary = el;
      }
    }
    return primary || fallback;
  }

  function isFullyInViewport(el) {
    var r = el.getBoundingClientRect();
    var vw = global.innerWidth || document.documentElement.clientWidth;
    var vh = global.innerHeight || document.documentElement.clientHeight;
    return r.top >= 0 && r.bottom <= vh && r.left >= 0 && r.right <= vw;
  }

  function findRoot(control) {
    if (control && control.closest) {
      // 优先顶层内容容器；避免把文章里的 <main class="story-body"> 当成根
      var holder = control.closest('.site-content > .container, .site-content > main, body > .container, body > main');
      if (holder) return holder;
      holder = control.closest('.container, .wrap, .sheet');
      if (holder) return holder;
    }
    var selectors = ['.site-content > .container', '.site-content > main', 'body > .container', 'body > main', '.container', 'main'];
    for (var i = 0; i < selectors.length; i++) {
      var found = document.querySelector(selectors[i]);
      if (found) return found;
    }
    return document.body;
  }

  function findBlock(control, root) {
    var node = control;
    var block = null;
    while (node && node !== root && node !== document.body && node.parentNode) {
      var parent = node.parentNode;
      if (contentChildren(parent).length > 1) {
        block = node;
      }
      if (parent === root || parent === document.body) {
        break;
      }
      node = parent;
    }
    if (!block) {
      node = control;
      while (node && node.parentNode && node.parentNode !== document.body && node.parentNode !== document.documentElement) {
        if (/^(DIV|SECTION|ARTICLE|MAIN|FORM)$/.test(node.tagName)) {
          block = node;
          break;
        }
        node = node.parentNode;
      }
    }
    return block;
  }

  function isIntroBlock(el) {
    if (!el || isChrome(el)) return false;
    if (el.matches && el.matches(INTRO_SELECTOR)) return true;
    if (el.tagName === 'H1' || el.tagName === 'H2') return true;
    if (el.querySelector && el.querySelector(':scope > h1')) return true;
    return false;
  }

  function isSubstantiveBlock(el) {
    if (!el || isChrome(el)) return false;
    if (isIntroBlock(el)) return false;
    if (el.matches && el.matches('section, article, fieldset')) return true;
    if (el.matches && el.matches('.card, .panel, .section, .box, .module, .block')) return true;
    var r = el.getBoundingClientRect();
    return r.height > 110;
  }

  function findInsertionPoint(block) {
    var parent = block.parentNode;
    if (!parent) return null;
    var kids = Array.prototype.slice.call(parent.children || []);
    var firstSubstantive = null;
    for (var i = 0; i < kids.length; i++) {
      var el = kids[i];
      if (el === block) break;
      if (!isChrome(el) && isSubstantiveBlock(el)) {
        firstSubstantive = el;
        break;
      }
    }
    return firstSubstantive;
  }

  function markCompactIfNeeded(elements) {
    for (var i = 0; i < elements.length; i++) {
      var el = elements[i];
      if (!el || !el.getBoundingClientRect) continue;
      if (el.getBoundingClientRect().height > 190) {
        el.classList.add('nf-compact-hero');
      }
    }
  }

  function compactIntroBefore(block) {
    var parent = block.parentNode;
    if (!parent) return;
    var kids = Array.prototype.slice.call(parent.children || []);
    var list = [];
    for (var i = 0; i < kids.length; i++) {
      var el = kids[i];
      if (el === block) break;
      if (!isChrome(el) && isIntroBlock(el)) list.push(el);
    }
    // 如果标题区本身过高，压缩；多个碎标题 p 合并总高度也压缩第一个容器
    markCompactIfNeeded(list);
  }

  function promoteBlock(block) {
    var firstSubstantive = findInsertionPoint(block);
    if (!firstSubstantive || firstSubstantive === block) return false;
    block.parentNode.insertBefore(block, firstSubstantive);
    return true;
  }

  function moveNodeToTop(node) {
    var parent = node.parentNode;
    if (!parent) return false;
    var content = contentChildren(parent);
    if (content.length < 2) return false;
    if (content[0] === node) return false;
    var first = parent.firstElementChild;
    var ref;
    if (first && first.matches && first.matches('h1,h2,h3,h4,.card-title,.panel-title,.section-title')) {
      ref = first.nextSibling;
    } else {
      ref = parent.firstChild;
    }
    if (ref === node) return false;
    var prev = node.previousElementSibling;
    var next = node.nextElementSibling;
    parent.insertBefore(node, ref);
    // 如果位置没变，视为未移动，继续尝试更内层候选
    if (parent.firstElementChild === node && ref === parent.firstChild) {}
    if (node.previousElementSibling === prev && node.nextElementSibling === next) return false;
    return true;
  }

  function promoteControlPath(block, control) {
    // 沿着控件向上找：在外层内容流里，把包含控件的非首个子块前移
    var chain = [];
    var node = control;
    while (node && node !== block && node !== document.body) {
      chain.push(node);
      node = node.parentNode;
    }
    var vh = global.innerHeight || document.documentElement.clientHeight || 800;
    for (var i = chain.length - 1; i >= 0; i--) {
      var cand = chain[i];
      if (!cand.parentNode) continue;
      if (/^(MAIN|NAV|ASIDE|HEADER|FOOTER|BODY|HTML)$/.test(cand.tagName)) continue;
      var parent = cand.parentNode;
      if (contentChildren(parent).length < 2) continue;
      if (contentChildren(parent)[0] === cand) continue;
      var rect = cand.getBoundingClientRect();
      if (rect.height > vh * 6) continue;
      if (moveNodeToTop(cand)) return true;
    }
    // 兜底：把控件本身移到其父容器（或所属块）顶部
    var parent = control.parentNode;
    if (parent && parent !== block && contentChildren(parent).length >= 2) {
      if (moveNodeToTop(control)) return true;
    }
    return false;
  }

  function compactAllIntroBefore(block) {
    var parent = block.parentNode;
    if (!parent) return;
    var kids = Array.prototype.slice.call(parent.children || []);
    for (var i = 0; i < kids.length; i++) {
      var el = kids[i];
      if (el === block) break;
      if (!isChrome(el) && isIntroBlock(el)) el.classList.add('nf-compact-hero');
    }
  }

  function enhanceOnce() {
    if (!document.body || !document.body.classList.contains('nf-landing')) return false;
    var control = findPrimaryControl();
    if (!control) return false;
    if (isFullyInViewport(control)) return false;

    var root = findRoot(control);
    var block = findBlock(control, root);
    if (!block || block === root || block === document.body) return false;

    // 1) 若主交互块前面还有实质内容块（规则 / 大段说明），把它前移到第一个实质块之前
    compactIntroBefore(block);
    var moved = promoteBlock(block);

    if (isFullyInViewport(control)) {
      if (moved) document.body.dataset.nfLandingMoved = '1';
      return true;
    }

    // 2) 主交互块内控件仍在折叠线下：沿控件路径把包含它的外层小组前移，可多轮
    compactAllIntroBefore(block);
    for (var round = 0; round < 5 && !isFullyInViewport(control); round++) {
      if (!promoteControlPath(block, control)) break;
      document.body.dataset.nfLandingMoved = '1';
    }
    if (isFullyInViewport(control)) return true;

    // 3) 仍不可见：压缩所有前导标题区 + 收紧顶部间距
    compactAllIntroBefore(block);
    document.body.classList.add('nf-tight-top');
    compactAllIntroBefore(block);
    if (!isFullyInViewport(control)) {
      promoteControlPath(block, control);
    }
    return true;
  }

  function contains(parent, child) {
    return !!(parent && child && parent.contains(child));
  }

  function enhance() {
    try {
      // 知乎反链 / 广告等异步节点稍后会插到容器顶部，多跑一次稳定顺序
      enhanceOnce();
      global.setTimeout(function() {
        try { enhanceOnce(); } catch (e) {}
      }, 60);
    } catch (e) {
      // 渐进增强失败不能影响 demo 主流程
    }
  }

  var pendingEnhance = null;
  function scheduleEnhance() {
    if (pendingEnhance) return;
    pendingEnhance = global.setTimeout(function() {
      pendingEnhance = null;
      try { enhanceOnce(); } catch (e) {}
    }, 80);
  }

  function watchLateChrome() {
    if (typeof MutationObserver === 'undefined' || !document.body) return;
    try {
      var observer = new MutationObserver(function(mutations) {
        for (var i = 0; i < mutations.length; i++) {
          var added = mutations[i].addedNodes || [];
          for (var j = 0; j < added.length; j++) {
            var node = added[j];
            if (!node || node.nodeType !== 1) continue;
            if (node.matches && node.matches('.zhihu-link-card, .related-footer, .nf-promo')) {
              scheduleEnhance();
              return;
            }
            if (node.querySelector && node.querySelector('.zhihu-link-card, .related-footer, .nf-promo')) {
              scheduleEnhance();
              return;
            }
          }
        }
      });
      observer.observe(document.body, { childList: true, subtree: true });
    } catch (e) {}
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function() {
      enhance();
      watchLateChrome();
    }, { once: true });
  } else {
    enhance();
    watchLateChrome();
  }
  global.addEventListener('load', function() {
    try { enhanceOnce(); } catch (e) {}
  }, { once: true });

  global.NFLanding = { enhance: enhance };
})(typeof window !== 'undefined' ? window : this);
