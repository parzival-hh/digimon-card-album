/**
 * Digimon Holo Card — Cyber-Museum Glowing Leader-Line Skill Callout
 * Renders a glowing diagonal-to-horizontal SVG leader line from the card's
 * lower-right skill edge (82%, 64%) up-right to a translucent tech skill plaque
 * displaying the authentic English card effect text.
 *
 * Exposes: window.DIGIMON_SKILL_CALLOUT = { version, cards, mount, setCard, setExpand, destroy }
 */
(function (global) {
  'use strict';

  var VERSION = '1.0.0';
  var SVG_NS = 'http://www.w3.org/2000/svg';
  var EXPAND_EPSILON = 0.002;

  // Authentic English main effect texts transcribed directly from cards/*/source.png
  var CARD_SKILLS = {
    agumon: {
      code: 'BT14-007',
      label: 'SKILL EFFECT',
      skills: [
        {
          badge: 'Digivolve',
          badgeStyle: 'cond',
          text: '[Koromon]: Cost 0'
        },
        {
          badge: 'Start of Your Main Phase',
          badgeStyle: 'main',
          text: 'If you have a Tamer with [Tai Kamiya] in its name, this Digimon may digivolve into [Greymon] in your hand without paying the cost.'
        }
      ]
    },
    gomamon: {
      code: 'BT14-020',
      label: 'SKILL EFFECT',
      skills: [
        {
          badge: 'Start of Your Main Phase',
          badgeStyle: 'main',
          text: "Trash any 1 digivolution card of 1 of your opponent's Digimon. This Digimon can't be blocked for the turn."
        }
      ]
    },
    gabumon: {
      code: 'BT2-069',
      label: 'INHERITED EFFECT',
      skills: [
        {
          badge: 'On Deletion',
          badgeStyle: 'inherited',
          text: 'Trigger <Draw 2>. (Draw 2 cards from your deck.) Then trash 1 card from your hand.'
        }
      ]
    },
    patamon: {
      code: 'BT1-048',
      label: 'SKILL EFFECT',
      skills: [
        {
          badge: 'On Play',
          badgeStyle: 'main',
          text: 'Reveal 4 cards from the top of your deck. Add all yellow Tamer cards among them to your hand. Place the remaining cards at the bottom of your deck in any order.'
        }
      ]
    },
    biyomon: {
      code: 'BT11-007',
      label: 'SKILL EFFECT',
      skills: [
        {
          badge: 'On Play',
          badgeStyle: 'main',
          text: 'Reveal the top 3 cards of your deck. Add 1 red Digimon card with the [Vaccine] trait and 1 red Tamer card among them to the hand. Return the rest to the bottom of the deck.'
        }
      ]
    },
    gatomon: {
      code: 'BT15-034',
      label: 'SKILL EFFECT',
      skills: [
        {
          badge: 'Start of Your Main Phase',
          badgeStyle: 'main',
          text: 'If you have 3 or more security cards, you may add your top security card to the hand. Then, if you have 2 or fewer, you may place 1 yellow Digimon card with the [Vaccine] trait from your hand as your top or bottom security card.'
        }
      ]
    }
  };

  var hostEl = null;
  var wrapEl = null;
  var titleEl = null;
  var codeEl = null;
  var listEl = null;

  var currentCardId = null;
  var lastExpand = -1;
  var isVisibleClass = false;
  var gradIdSuffix = 0;

  function clamp(val, min, max) {
    return val < min ? min : (val > max ? max : val);
  }

  function smoothstep(edge0, edge1, x) {
    var t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function createSvgEl(doc, tag, attrs) {
    var el = typeof doc.createElementNS === 'function'
      ? doc.createElementNS(SVG_NS, tag)
      : doc.createElement(tag);
    if (attrs) {
      var keys = Object.keys(attrs);
      for (var i = 0; i < keys.length; i++) {
        el.setAttribute(keys[i], String(attrs[keys[i]]));
      }
    }
    return el;
  }

  function appendHighlightedText(doc, parent, text) {
    // Highlight [Bracketed Terms] and <Keyword Triggers> safely via DOM nodes
    var regex = /(\[[^\]]+\]|<[^>]+>)/g;
    var lastIdx = 0;
    var match;
    while ((match = regex.exec(text)) !== null) {
      if (match.index > lastIdx) {
        parent.appendChild(doc.createTextNode(text.slice(lastIdx, match.index)));
      }
      var token = match[0];
      var span = doc.createElement('span');
      span.className = token.charAt(0) === '<'
        ? 'skill-callout-kw is-trigger'
        : 'skill-callout-kw';
      span.textContent = token;
      parent.appendChild(span);
      lastIdx = match.index + token.length;
    }
    if (lastIdx < text.length) {
      parent.appendChild(doc.createTextNode(text.slice(lastIdx)));
    }
  }

  function buildDom(doc) {
    gradIdSuffix += 1;
    var gradId = 'skillCalloutGrad' + gradIdSuffix;

    var wrap = doc.createElement('div');
    wrap.className = 'skill-callout-wrap';
    wrap.setAttribute('aria-hidden', 'true');

    // 1. Pulsing glowing anchor ring at card lower-right edge (82%, 64%)
    var anchor = doc.createElement('div');
    anchor.className = 'skill-callout-anchor';

    var pulse = doc.createElement('span');
    pulse.className = 'skill-callout-anchor-pulse';
    var ring = doc.createElement('span');
    ring.className = 'skill-callout-anchor-ring';
    var core = doc.createElement('span');
    core.className = 'skill-callout-anchor-core';
    anchor.appendChild(pulse);
    anchor.appendChild(ring);
    anchor.appendChild(core);
    wrap.appendChild(anchor);

    // 2. Diagonal-to-horizontal glowing SVG leader line (bottom-left (4,144) -> knee (92,36) -> rail (344,36))
    var svg = createSvgEl(doc, 'svg', {
      class: 'skill-callout-svg',
      viewBox: '0 0 348 148',
      preserveAspectRatio: 'none'
    });

    var defs = createSvgEl(doc, 'defs');
    var grad = createSvgEl(doc, 'linearGradient', {
      id: gradId,
      x1: '0%',
      y1: '100%',
      x2: '100%',
      y2: '0%'
    });
    grad.appendChild(createSvgEl(doc, 'stop', { offset: '0%', 'stop-color': '#f5c451', 'stop-opacity': '0.95' }));
    grad.appendChild(createSvgEl(doc, 'stop', { offset: '34%', 'stop-color': '#7dd3fc', 'stop-opacity': '1' }));
    grad.appendChild(createSvgEl(doc, 'stop', { offset: '82%', 'stop-color': '#38bdf8', 'stop-opacity': '0.88' }));
    grad.appendChild(createSvgEl(doc, 'stop', { offset: '100%', 'stop-color': '#f5c451', 'stop-opacity': '0.28' }));
    defs.appendChild(grad);
    svg.appendChild(defs);

    var pathD = 'M 4 144 L 92 36 L 344 36';
    var glowPath = createSvgEl(doc, 'path', {
      class: 'skill-callout-line-glow',
      d: pathD,
      pathLength: '100',
      stroke: 'url(#' + gradId + ')'
    });
    var mainPath = createSvgEl(doc, 'path', {
      class: 'skill-callout-line-main',
      d: pathD,
      pathLength: '100',
      stroke: 'url(#' + gradId + ')'
    });
    var kneeDot = createSvgEl(doc, 'circle', {
      class: 'skill-callout-knee-dot',
      cx: '92',
      cy: '36',
      r: '2.5'
    });
    var tipDot = createSvgEl(doc, 'circle', {
      class: 'skill-callout-tip-dot',
      cx: '344',
      cy: '36',
      r: '1.8'
    });

    svg.appendChild(glowPath);
    svg.appendChild(mainPath);
    svg.appendChild(kneeDot);
    svg.appendChild(tipDot);
    wrap.appendChild(svg);

    // 3. Translucent dark-blue floating skill plaque
    var card = doc.createElement('div');
    card.className = 'skill-callout-card';

    var head = doc.createElement('div');
    head.className = 'skill-callout-head';

    var title = doc.createElement('span');
    title.className = 'skill-callout-title';
    title.textContent = 'SKILL EFFECT';

    var code = doc.createElement('span');
    code.className = 'skill-callout-code';
    code.textContent = '';

    head.appendChild(title);
    head.appendChild(code);

    var list = doc.createElement('div');
    list.className = 'skill-callout-list';

    card.appendChild(head);
    card.appendChild(list);
    wrap.appendChild(card);

    return {
      wrap: wrap,
      title: title,
      code: code,
      list: list
    };
  }

  function renderCardContent(cardId) {
    if (!wrapEl || !listEl) return;
    var doc = global.document;
    if (!doc) return;

    var key = typeof cardId === 'string' ? cardId.toLowerCase() : '';
    var data = CARD_SKILLS[key];
    if (!data) return;

    titleEl.textContent = data.label || 'SKILL EFFECT';
    codeEl.textContent = data.code || '';

    while (listEl.firstChild) {
      listEl.removeChild(listEl.firstChild);
    }

    for (var i = 0; i < data.skills.length; i++) {
      var sk = data.skills[i];
      var item = doc.createElement('div');
      item.className = 'skill-callout-item';

      var badge = doc.createElement('span');
      var extraCls = sk.badgeStyle === 'cond'
        ? ' is-cond'
        : (sk.badgeStyle === 'inherited' ? ' is-inherited' : '');
      badge.className = 'skill-callout-badge' + extraCls;
      badge.textContent = sk.badge;

      var body = doc.createElement('p');
      body.className = 'skill-callout-body';
      appendHighlightedText(doc, body, sk.text);

      item.appendChild(badge);
      item.appendChild(body);
      listEl.appendChild(item);
    }
  }

  function applyExpandStyles(p) {
    if (!wrapEl || !wrapEl.style) return;

    // Staggered choreography: leader line grows quickly (0.0 -> 0.62), card materializes cleanly (0.28 -> 1.0)
    var lineP = smoothstep(0.0, 0.62, p);
    var cardP = smoothstep(0.28, 1.0, p);

    wrapEl.style.setProperty('--callout-p', p.toFixed(4));
    wrapEl.style.setProperty('--callout-line-p', lineP.toFixed(4));
    wrapEl.style.setProperty('--callout-card-p', cardP.toFixed(4));

    var shouldShow = p > 0.005;
    if (shouldShow !== isVisibleClass && wrapEl.classList) {
      isVisibleClass = shouldShow;
      if (typeof wrapEl.classList.toggle === 'function') {
        wrapEl.classList.toggle('is-visible', shouldShow);
      } else if (shouldShow) {
        wrapEl.classList.add('is-visible');
      } else {
        wrapEl.classList.remove('is-visible');
      }
    }
  }

  function mount(heroSlotEl) {
    var doc = global.document;
    var target = heroSlotEl || (doc && typeof doc.getElementById === 'function'
      ? doc.getElementById('heroSlot')
      : null);
    if (!target || !doc) return null;

    if (hostEl === target && wrapEl) {
      return wrapEl;
    }

    destroy();

    var nodes = buildDom(doc);
    hostEl = target;
    wrapEl = nodes.wrap;
    titleEl = nodes.title;
    codeEl = nodes.code;
    listEl = nodes.list;

    hostEl.appendChild(wrapEl);

    if (currentCardId) {
      renderCardContent(currentCardId);
    } else {
      currentCardId = 'agumon';
      renderCardContent(currentCardId);
    }

    lastExpand = -1;
    setExpand(0);

    return wrapEl;
  }

  function setCard(cardId) {
    var key = typeof cardId === 'string' ? cardId.toLowerCase() : '';
    if (!CARD_SKILLS[key]) return false;
    if (currentCardId === key && listEl && listEl.firstChild) {
      return true;
    }
    currentCardId = key;
    if (wrapEl) {
      renderCardContent(key);
    }
    return true;
  }

  function setExpand(amount) {
    var numeric = typeof amount === 'number' && isFinite(amount) ? amount : 0;
    var clamped = clamp(numeric, 0, 1);

    // Performance guard: skip DOM style writes when delta <= 0.002 (unless snapping cleanly to 0 or 1)
    if (lastExpand >= 0) {
      var delta = Math.abs(clamped - lastExpand);
      var snappingToEdge = (clamped === 0 && lastExpand !== 0) || (clamped === 1 && lastExpand !== 1);
      if (delta <= EXPAND_EPSILON && !snappingToEdge) {
        return;
      }
    }

    lastExpand = clamped;
    if (wrapEl) {
      applyExpandStyles(clamped);
    }
  }

  function destroy() {
    if (wrapEl && wrapEl.parentNode && typeof wrapEl.parentNode.removeChild === 'function') {
      wrapEl.parentNode.removeChild(wrapEl);
    }
    hostEl = null;
    wrapEl = null;
    titleEl = null;
    codeEl = null;
    listEl = null;
    lastExpand = -1;
    isVisibleClass = false;
  }

  global.DIGIMON_SKILL_CALLOUT = {
    version: VERSION,
    cards: CARD_SKILLS,
    mount: mount,
    setCard: setCard,
    setExpand: setExpand,
    destroy: destroy
  };
})(typeof window !== 'undefined' ? window : globalThis);
