/**
 * Digimon Holo Card — Flagship Interaction Engine
 * Four tactile, zero-jank interactive experiences:
 *   1. macOS Dock Gaussian Magnetic Fan Physics on Left Deck (#cardStrip)
 *   2. Linear-style Cursor Spotlight Glass Borders (.glass-spotlight)
 *   3. Smooth Cooldown-Guarded Wheel Card Switching (#cardsStage)
 *   4. Hold-to-Compare Original Card (#btnCompareOrig / Space) & Collapsible Craft Drawer (#dock / C)
 *
 * Exposes: window.DIGIMON_FLAGSHIP_UX = { version: '1.0.0', init, destroy, ... }
 */
(function (global) {
  'use strict';

  var VERSION = '1.0.0';
  var DESKTOP_MIN_WIDTH = 1100;
  var GAUSS_SIGMA = 96;
  var GAUSS_DENOM = 2 * GAUSS_SIGMA * GAUSS_SIGMA;
  var WHEEL_THRESHOLD = 18;
  var WHEEL_COOLDOWN_MS = 380;

  var activeInstance = null;

  function isTextInputTarget(target) {
    if (!target) return false;
    if (target.isContentEditable) return true;
    var tag = target.tagName ? String(target.tagName).toUpperCase() : '';
    if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (tag === 'INPUT') {
      var type = target.type ? String(target.type).toLowerCase() : 'text';
      return type !== 'button' && type !== 'checkbox' && type !== 'radio' && type !== 'range';
    }
    return false;
  }

  function isInsideSelector(node, selector, fallbackIds, fallbackClasses) {
    if (!node) return false;
    if (typeof node.closest === 'function') {
      try {
        return Boolean(node.closest(selector));
      } catch (_err) {
        // Fallback to manual ancestor walk
      }
    }
    var cur = node;
    while (cur) {
      if (cur.id && fallbackIds.indexOf(cur.id) !== -1) return true;
      if (cur.classList && typeof cur.classList.contains === 'function') {
        for (var i = 0; i < fallbackClasses.length; i++) {
          if (cur.classList.contains(fallbackClasses[i])) return true;
        }
      }
      cur = cur.parentNode;
    }
    return false;
  }

  function isElementVisible(el, win) {
    if (!el) return false;
    if (el.classList && typeof el.classList.contains === 'function') {
      if (el.classList.contains('dock-collapsed')) return false;
    }
    if (typeof el.getBoundingClientRect !== 'function') return false;
    var rect = el.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return false;
    if (win && typeof win.getComputedStyle === 'function') {
      try {
        var cs = win.getComputedStyle(el);
        if (cs && (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) <= 0.01)) {
          return false;
        }
      } catch (_err) {
        // Ignore in minimal mock DOM environments
      }
    }
    return true;
  }

  function createInstance(opts) {
    var options = opts && typeof opts === 'object' ? opts : {};
    var win = global;
    var doc = global.document;
    if (!doc) return null;

    var cardsStage = doc.getElementById ? doc.getElementById('cardsStage') : null;
    var cardStrip = doc.getElementById ? doc.getElementById('cardStrip') : null;
    var heroSlot = doc.getElementById ? doc.getElementById('heroSlot') : null;
    var dockEl = doc.getElementById ? doc.getElementById('dock') : null;
    var btnCompareOrig = doc.getElementById ? doc.getElementById('btnCompareOrig') : null;
    var btnDockToggle = doc.getElementById ? doc.getElementById('btnDockToggle') : null;
    var btnOpenDrawer = doc.getElementById ? doc.getElementById('btnOpenDrawer') : null;

    var destroyed = false;
    var cleanups = [];

    var requestFrame = (win && typeof win.requestAnimationFrame === 'function')
      ? function (cb) { return win.requestAnimationFrame(cb); }
      : function (cb) { return setTimeout(cb, 16); };

    var cancelFrame = (win && typeof win.cancelAnimationFrame === 'function')
      ? function (id) { win.cancelAnimationFrame(id); }
      : function (id) { clearTimeout(id); };

    function nowMs() {
      if (win && win.performance && typeof win.performance.now === 'function') {
        return win.performance.now();
      }
      return Date.now();
    }

    function addListener(target, type, handler, listenerOpts) {
      if (!target || typeof target.addEventListener !== 'function') return;
      target.addEventListener(type, handler, listenerOpts);
      cleanups.push(function () {
        if (typeof target.removeEventListener === 'function') {
          target.removeEventListener(type, handler, listenerOpts);
        }
      });
    }

    function isDesktop() {
      return ((win && win.innerWidth) || 0) >= DESKTOP_MIN_WIDTH;
    }

    function isCardFlying() {
      return Boolean(
        doc.body &&
        doc.body.classList &&
        typeof doc.body.classList.contains === 'function' &&
        doc.body.classList.contains('is-card-flying')
      );
    }

    function isPackOpen() {
      if (typeof options.isPackOpen === 'function') {
        return Boolean(options.isPackOpen());
      }
      return Boolean(
        cardsStage &&
        cardsStage.classList &&
        typeof cardsStage.classList.contains === 'function' &&
        cardsStage.classList.contains('visible')
      );
    }

    function hasActiveCard() {
      return Boolean(
        cardsStage &&
        cardsStage.classList &&
        typeof cardsStage.classList.contains === 'function' &&
        cardsStage.classList.contains('has-active')
      );
    }

    function emitToast(text) {
      if (typeof options.onToast === 'function' && text) {
        options.onToast(text);
      }
    }

    // =========================================================================
    // 1. macOS Dock Gaussian Magnetic Fan Physics (Left Fan Deck)
    // =========================================================================
    var fanRafId = null;
    var fanPointerY = 0;
    var fanActive = false;

    function getStripCards() {
      if (!cardStrip || typeof cardStrip.querySelectorAll !== 'function') return [];
      return cardStrip.querySelectorAll('.strip-card');
    }

    function resetDockFan() {
      if (fanRafId !== null) {
        cancelFrame(fanRafId);
        fanRafId = null;
      }
      fanActive = false;
      var cards = getStripCards();
      for (var i = 0; i < cards.length; i++) {
        var st = cards[i] && cards[i].style;
        if (!st || typeof st.setProperty !== 'function') continue;
        st.setProperty('--dock-scale', '1');
        st.setProperty('--dock-x', '0px');
        st.setProperty('--dock-rot', '-24deg');
        st.setProperty('--dock-z', '0px');
      }
      if (cardStrip && cardStrip.classList && typeof cardStrip.classList.remove === 'function') {
        cardStrip.classList.remove('is-fan-hovering');
      }
    }

    function applyDockFan() {
      fanRafId = null;
      if (destroyed || !fanActive) return;
      if (!isDesktop() || !hasActiveCard() || isCardFlying()) {
        resetDockFan();
        return;
      }

      var cards = getStripCards();
      for (var i = 0; i < cards.length; i++) {
        var card = cards[i];
        if (!card || typeof card.getBoundingClientRect !== 'function' || !card.style) continue;
        var rect = card.getBoundingClientRect();
        var centerY = rect.top + rect.height * 0.5;
        var dist = fanPointerY - centerY;
        var w = Math.exp(-(dist * dist) / GAUSS_DENOM);

        card.style.setProperty('--dock-scale', (1 + 0.30 * w).toFixed(3));
        card.style.setProperty('--dock-x', (42 * w).toFixed(1) + 'px');
        card.style.setProperty('--dock-rot', (-24 * (1 - w)).toFixed(1) + 'deg');
        card.style.setProperty('--dock-z', (48 * w).toFixed(1) + 'px');
      }
    }

    if (cardStrip) {
      resetDockFan();

      addListener(cardStrip, 'pointermove', function (e) {
        if (destroyed || !isDesktop() || !hasActiveCard() || isCardFlying()) return;
        fanPointerY = e.clientY;
        if (!fanActive) {
          fanActive = true;
          if (cardStrip.classList && typeof cardStrip.classList.add === 'function') {
            cardStrip.classList.add('is-fan-hovering');
          }
        }
        if (fanRafId === null) {
          fanRafId = requestFrame(applyDockFan);
        }
      }, { passive: true });

      addListener(cardStrip, 'pointerleave', function () {
        resetDockFan();
      }, { passive: true });
    }

    // =========================================================================
    // 2. Linear-style Cursor Spotlight Glass Borders (.glass-spotlight)
    // =========================================================================
    var spotRafId = null;
    var spotX = -999;
    var spotY = -999;

    function getSpotlightPanels() {
      if (typeof doc.querySelectorAll !== 'function') return [];
      return doc.querySelectorAll('.glass-spotlight');
    }

    function applySpotlight() {
      spotRafId = null;
      if (destroyed || doc.hidden || isCardFlying()) return;
      var panels = getSpotlightPanels();
      for (var i = 0; i < panels.length; i++) {
        var el = panels[i];
        if (!isElementVisible(el, win) || !el.style) continue;
        var rect = el.getBoundingClientRect();
        el.style.setProperty('--spot-x', (spotX - rect.left).toFixed(1) + 'px');
        el.style.setProperty('--spot-y', (spotY - rect.top).toFixed(1) + 'px');
      }
    }

    function clearSpotlight() {
      if (spotRafId !== null) {
        cancelFrame(spotRafId);
        spotRafId = null;
      }
      var panels = getSpotlightPanels();
      for (var i = 0; i < panels.length; i++) {
        var el = panels[i];
        if (!el || !el.style || typeof el.style.setProperty !== 'function') continue;
        el.style.setProperty('--spot-x', '-999px');
        el.style.setProperty('--spot-y', '-999px');
      }
    }

    addListener(win, 'pointermove', function (e) {
      if (destroyed || doc.hidden || isCardFlying()) return;
      spotX = e.clientX;
      spotY = e.clientY;
      if (spotRafId === null) {
        spotRafId = requestFrame(applySpotlight);
      }
    }, { passive: true });

    if (doc.documentElement) {
      addListener(doc.documentElement, 'pointerleave', clearSpotlight, { passive: true });
    }

    // =========================================================================
    // 3. Smooth Cooldown-Guarded Wheel Card Switching (#cardsStage)
    // =========================================================================
    var lastWheelAt = 0;

    if (cardsStage) {
      addListener(cardsStage, 'wheel', function (e) {
        if (destroyed || !e) return;
        if (!isPackOpen() || !hasActiveCard() || isCardFlying()) return;
        if (e.ctrlKey || e.metaKey) return;

        // Ignore wheel events originating inside the scrollable right dock panel
        if (isInsideSelector(e.target, '#dock, .dock', ['dock'], ['dock'])) {
          return;
        }

        var dy = typeof e.deltaY === 'number' ? e.deltaY : 0;
        var dx = typeof e.deltaX === 'number' ? e.deltaX : 0;
        if (Math.abs(dy) <= WHEEL_THRESHOLD || Math.abs(dy) < Math.abs(dx)) {
          return;
        }

        if (typeof e.preventDefault === 'function') {
          e.preventDefault();
        }

        var now = nowMs();
        if (now - lastWheelAt < WHEEL_COOLDOWN_MS) {
          return;
        }
        lastWheelAt = now;

        var step = dy > 0 ? 1 : -1;
        if (typeof options.onStepCard === 'function') {
          options.onStepCard(step);
        }
      }, { passive: false });
    }

    // =========================================================================
    // 4A. Hold-to-Compare Original Card (#btnCompareOrig & Spacebar)
    // =========================================================================
    var comparePointerHeld = false;
    var compareKeyHeld = false;
    var isComparing = false;

    function syncCompareState() {
      var next = Boolean(comparePointerHeld || compareKeyHeld);
      if (next === isComparing) return;
      isComparing = next;

      if (heroSlot && heroSlot.classList && typeof heroSlot.classList.toggle === 'function') {
        heroSlot.classList.toggle('is-comparing-orig', next);
      }
      if (doc.body && doc.body.classList && typeof doc.body.classList.toggle === 'function') {
        doc.body.classList.toggle('is-comparing-orig', next);
      }
      if (btnCompareOrig) {
        if (typeof btnCompareOrig.setAttribute === 'function') {
          btnCompareOrig.setAttribute('aria-pressed', next ? 'true' : 'false');
        }
        if (btnCompareOrig.classList && typeof btnCompareOrig.classList.toggle === 'function') {
          btnCompareOrig.classList.toggle('is-active', next);
        }
      }
      if (typeof options.onCompareChange === 'function') {
        options.onCompareChange(next);
      }
    }

    function releaseComparePointer() {
      if (!comparePointerHeld) return;
      comparePointerHeld = false;
      syncCompareState();
    }

    function releaseAllCompare() {
      if (!comparePointerHeld && !compareKeyHeld) return;
      comparePointerHeld = false;
      compareKeyHeld = false;
      syncCompareState();
    }

    if (btnCompareOrig) {
      if (typeof btnCompareOrig.setAttribute === 'function') {
        btnCompareOrig.setAttribute('aria-pressed', 'false');
      }
      addListener(btnCompareOrig, 'pointerdown', function (e) {
        if (destroyed) return;
        if (e && typeof e.button === 'number' && e.button !== 0) return;
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        if (e && e.pointerId !== undefined && typeof btnCompareOrig.setPointerCapture === 'function') {
          try {
            btnCompareOrig.setPointerCapture(e.pointerId);
          } catch (_err) {
            // Safe ignore if pointer capture is unsupported
          }
        }
        comparePointerHeld = true;
        syncCompareState();
      });
      addListener(btnCompareOrig, 'pointerup', releaseComparePointer);
      addListener(btnCompareOrig, 'pointerleave', releaseComparePointer);
      addListener(btnCompareOrig, 'pointercancel', releaseComparePointer);
    }

    addListener(win, 'pointerup', releaseComparePointer, { passive: true });
    addListener(win, 'pointercancel', releaseComparePointer, { passive: true });

    // =========================================================================
    // 4B. Collapsible Craft Drawer (#dock, #btnDockToggle, #btnOpenDrawer, Key C)
    // =========================================================================
    var dockCollapsed = false;

    function updateDrawerAria(collapsed) {
      var expanded = collapsed ? 'false' : 'true';
      if (btnDockToggle && typeof btnDockToggle.setAttribute === 'function') {
        btnDockToggle.setAttribute('aria-expanded', expanded);
      }
      if (btnOpenDrawer && typeof btnOpenDrawer.setAttribute === 'function') {
        btnOpenDrawer.setAttribute('aria-expanded', expanded);
      }
    }

    function setDockCollapsed(nextCollapsed, announce) {
      dockCollapsed = Boolean(nextCollapsed);
      if (dockEl && dockEl.classList && typeof dockEl.classList.toggle === 'function') {
        dockEl.classList.toggle('dock-collapsed', dockCollapsed);
      }
      if (doc.body && doc.body.classList && typeof doc.body.classList.toggle === 'function') {
        doc.body.classList.toggle('dock-is-collapsed', dockCollapsed);
      }
      updateDrawerAria(dockCollapsed);
      if (typeof options.onDrawerChange === 'function') {
        options.onDrawerChange(dockCollapsed);
      }
      if (announce) {
        emitToast(dockCollapsed ? '✦ 已收起工艺面板 · 按 C 随时展开' : '✦ 工艺与光效面板已展开 · 按 C 收起');
      }
    }

    function toggleDockCollapsed(announce) {
      setDockCollapsed(!dockCollapsed, announce);
    }

    // Default collapsed on desktop (>= 1100px) to leave a 100% clean showcase stage
    var shouldDefaultCollapse = options.defaultCollapsed !== undefined
      ? Boolean(options.defaultCollapsed)
      : isDesktop();
    setDockCollapsed(shouldDefaultCollapse, false);

    if (btnDockToggle) {
      addListener(btnDockToggle, 'click', function () {
        if (destroyed) return;
        toggleDockCollapsed(true);
      });
    }
    if (btnOpenDrawer) {
      addListener(btnOpenDrawer, 'click', function () {
        if (destroyed) return;
        toggleDockCollapsed(true);
      });
    }

    // Keyboard bindings: Hold Space (compare original) & Press C (toggle craft drawer)
    addListener(win, 'keydown', function (e) {
      if (destroyed || !e || e.ctrlKey || e.metaKey || e.altKey) return;
      if (isTextInputTarget(e.target)) return;

      var isSpace = e.code === 'Space' || e.key === ' ';
      if (isSpace) {
        if (!isPackOpen() || !hasActiveCard() || isCardFlying()) return;
        if (heroSlot && heroSlot.classList && heroSlot.classList.contains('flipped')) return;
        // Avoid hijacking Space when user explicitly focused another button
        var tag = e.target && e.target.tagName ? String(e.target.tagName).toUpperCase() : '';
        if ((tag === 'BUTTON' || tag === 'A') && e.target !== btnCompareOrig) return;

        if (typeof e.preventDefault === 'function') e.preventDefault();
        if (!e.repeat && !compareKeyHeld) {
          compareKeyHeld = true;
          syncCompareState();
        }
        return;
      }

      if (e.key === 'c' || e.key === 'C') {
        if (!isPackOpen()) return;
        if (typeof e.preventDefault === 'function') e.preventDefault();
        toggleDockCollapsed(true);
      }
    });

    addListener(win, 'keyup', function (e) {
      if (destroyed || !e) return;
      if (e.code === 'Space' || e.key === ' ') {
        if (compareKeyHeld) {
          compareKeyHeld = false;
          syncCompareState();
        }
      }
    });

    addListener(win, 'blur', function () {
      releaseAllCompare();
      resetDockFan();
      clearSpotlight();
    });

    addListener(win, 'resize', function () {
      if (!isDesktop()) {
        resetDockFan();
      }
    }, { passive: true });

    return {
      destroy: function () {
        if (destroyed) return;
        destroyed = true;
        releaseAllCompare();
        resetDockFan();
        clearSpotlight();
        for (var i = 0; i < cleanups.length; i++) {
          cleanups[i]();
        }
        cleanups.length = 0;
        if (activeInstance && activeInstance._destroyRef === this.destroy) {
          activeInstance = null;
        }
      },
      resetDockFan: resetDockFan,
      setDockCollapsed: setDockCollapsed,
      toggleDockCollapsed: toggleDockCollapsed,
      isDockCollapsed: function () { return dockCollapsed; },
      isComparingOrig: function () { return isComparing; }
    };
  }

  function init(opts) {
    if (activeInstance) {
      activeInstance.destroy();
      activeInstance = null;
    }
    var inst = createInstance(opts);
    if (inst) {
      inst._destroyRef = inst.destroy;
      activeInstance = inst;
    }
    return inst;
  }

  function destroy() {
    if (activeInstance) {
      activeInstance.destroy();
      activeInstance = null;
    }
  }

  function isComparingOrig() {
    return Boolean(activeInstance && activeInstance.isComparingOrig());
  }

  function isDockCollapsed() {
    return Boolean(activeInstance && activeInstance.isDockCollapsed());
  }

  function setDockCollapsed(collapsed, announce) {
    if (activeInstance) {
      activeInstance.setDockCollapsed(collapsed, announce);
    }
  }

  global.DIGIMON_FLAGSHIP_UX = {
    version: VERSION,
    init: init,
    destroy: destroy,
    isComparingOrig: isComparingOrig,
    isDockCollapsed: isDockCollapsed,
    setDockCollapsed: setDockCollapsed
  };
})(typeof window !== 'undefined' ? window : globalThis);
