/**
 * Digimon Holo Card — Digital World Ambient Particle Background Renderer
 * Ultra-lightweight Canvas 2D ambient particles that follow --card-accent-rgb smoothly.
 *
 * Exposes: window.DIGIMON_DIGITAL_BG = { version, init, destroy, isRunning }
 * Auto-initializes when #digitalBgCanvas is present in the DOM.
 */
(function (global) {
  'use strict';

  var VERSION = '1.0.0';
  var DEFAULT_CANVAS_ID = 'digitalBgCanvas';
  var DEFAULT_ACCENT = [56, 189, 248];
  var MAX_DPR = 1.25;
  var FRAME_INTERVAL_MS = 33; // ~30fps throttle for near-zero CPU/GPU overhead
  var CSS_POLL_INTERVAL_MS = 240;

  var CUBE_COUNT = 26;
  var BINARY_COUNT = 18;
  var BOKEH_COUNT = 9;

  var activeController = null;

  function clamp(val, min, max) {
    return val < min ? min : (val > max ? max : val);
  }

  function randRange(min, max) {
    return min + Math.random() * (max - min);
  }

  function parseRgbString(raw) {
    if (typeof raw !== 'string') return null;
    var trimmed = raw.trim();
    if (!trimmed) return null;
    var nums = trimmed.match(/\d+(?:\.\d+)?/g);
    if (!nums || nums.length < 3) return null;
    var r = parseFloat(nums[0]);
    var g = parseFloat(nums[1]);
    var b = parseFloat(nums[2]);
    if (!isFinite(r) || !isFinite(g) || !isFinite(b)) return null;
    return [clamp(r, 0, 255), clamp(g, 0, 255), clamp(b, 0, 255)];
  }

  function readAccentRgb(doc, win) {
    if (!doc || !doc.documentElement) return DEFAULT_ACCENT;
    var root = doc.documentElement;
    var inlineVal = root.style && typeof root.style.getPropertyValue === 'function'
      ? root.style.getPropertyValue('--card-accent-rgb')
      : '';
    var parsed = parseRgbString(inlineVal);
    if (parsed) return parsed;

    if (win && typeof win.getComputedStyle === 'function') {
      try {
        var computedVal = win.getComputedStyle(root).getPropertyValue('--card-accent-rgb');
        parsed = parseRgbString(computedVal);
        if (parsed) return parsed;
      } catch (_err) {
        // Fallback silently in restricted or headless environments
      }
    }
    return DEFAULT_ACCENT;
  }

  function createCube(width, height, randomY) {
    var depth = Math.random(); // 0 = far/subtle, 1 = near/crisp
    var size = 4.5 + depth * 9.5;
    return {
      x: Math.random() * width,
      y: randomY ? Math.random() * height : height + size + randRange(4, 48),
      size: size,
      depth: depth,
      vy: -(9 + depth * 15),
      vx: randRange(-3.2, 3.2),
      swayAmp: randRange(4, 14),
      swayFreq: randRange(0.28, 0.72),
      phase: Math.random() * Math.PI * 2,
      rotation: Math.random() * Math.PI * 2,
      rotSpeed: randRange(-0.55, 0.55),
      pulseFreq: randRange(0.7, 1.8),
      pulsePhase: Math.random() * Math.PI * 2,
      fillAlpha: 0.045 + depth * 0.075,
      borderAlpha: 0.16 + depth * 0.24,
      hollowCore: depth > 0.52 && Math.random() > 0.35
    };
  }

  function createBinary(width, height, randomY) {
    var depth = Math.random();
    return {
      x: Math.random() * width,
      y: randomY ? Math.random() * height : height + randRange(8, 56),
      char: Math.random() > 0.5 ? '1' : '0',
      fontSize: Math.round(10 + depth * 4),
      vy: -(6.5 + depth * 10.5),
      vx: randRange(-2.0, 2.0),
      swayAmp: randRange(3, 10),
      swayFreq: randRange(0.22, 0.58),
      phase: Math.random() * Math.PI * 2,
      alpha: randRange(0.08, 0.18),
      flipTimer: randRange(2.4, 6.2)
    };
  }

  function createBokeh(width, height, randomY) {
    var radius = randRange(26, 72);
    return {
      x: Math.random() * width,
      y: randomY ? Math.random() * height : height + radius + randRange(10, 60),
      radius: radius,
      vy: -randRange(3.2, 7.5),
      vx: randRange(-1.8, 1.8),
      swayAmp: randRange(8, 22),
      swayFreq: randRange(0.14, 0.35),
      phase: Math.random() * Math.PI * 2,
      pulseFreq: randRange(0.35, 0.85),
      pulsePhase: Math.random() * Math.PI * 2,
      alpha: randRange(0.026, 0.062)
    };
  }

  function verticalEdgeFade(y, height) {
    if (height <= 0) return 1;
    var topZone = Math.max(48, height * 0.14);
    var bottomZone = Math.max(36, height * 0.10);
    var topFade = y < topZone ? clamp(y / topZone, 0, 1) : 1;
    var bottomFade = y > height - bottomZone ? clamp((height - y) / bottomZone, 0, 1) : 1;
    return topFade * bottomFade;
  }

  function createController(canvas) {
    var win = global;
    var doc = global.document;
    var ctx = canvas && typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
    if (!ctx) return null;

    var width = 0;
    var height = 0;
    var dpr = 1;
    var destroyed = false;
    var rafId = null;
    var resizeTimer = null;
    var running = false;

    var initialRgb = readAccentRgb(doc, win);
    var curRgb = [initialRgb[0], initialRgb[1], initialRgb[2]];
    var targetRgb = [initialRgb[0], initialRgb[1], initialRgb[2]];
    var lastCssPoll = 0;
    var lastFrameTime = 0;
    var elapsedSec = 0;

    var cubes = [];
    var binaries = [];
    var bokehs = [];

    var motionQuery = (win && typeof win.matchMedia === 'function')
      ? win.matchMedia('(prefers-reduced-motion: reduce)')
      : null;
    var reducedMotion = Boolean(motionQuery && motionQuery.matches);

    var requestFrame = (win && typeof win.requestAnimationFrame === 'function')
      ? function (cb) { return win.requestAnimationFrame(cb); }
      : function (cb) { return setTimeout(function () { cb(Date.now()); }, FRAME_INTERVAL_MS); };

    var cancelFrame = (win && typeof win.cancelAnimationFrame === 'function')
      ? function (id) { win.cancelAnimationFrame(id); }
      : function (id) { clearTimeout(id); };

    function nowMs() {
      if (win && win.performance && typeof win.performance.now === 'function') {
        return win.performance.now();
      }
      return Date.now();
    }

    function isFlightPaused() {
      return Boolean(
        doc &&
        doc.body &&
        doc.body.classList &&
        typeof doc.body.classList.contains === 'function' &&
        doc.body.classList.contains('is-card-flying')
      );
    }

    function isDocumentHidden() {
      return Boolean(doc && doc.hidden);
    }

    function seedParticles(w, h) {
      cubes = [];
      binaries = [];
      bokehs = [];
      for (var i = 0; i < CUBE_COUNT; i++) {
        cubes.push(createCube(w, h, true));
      }
      for (var j = 0; j < BINARY_COUNT; j++) {
        binaries.push(createBinary(w, h, true));
      }
      for (var k = 0; k < BOKEH_COUNT; k++) {
        bokehs.push(createBokeh(w, h, true));
      }
    }

    function resize() {
      if (destroyed) return;
      var rect = typeof canvas.getBoundingClientRect === 'function'
        ? canvas.getBoundingClientRect()
        : null;
      var nextW = Math.max(
        1,
        Math.round((rect && rect.width) || (win && win.innerWidth) || canvas.width || 1280)
      );
      var nextH = Math.max(
        1,
        Math.round((rect && rect.height) || (win && win.innerHeight) || canvas.height || 720)
      );
      var nextDpr = Math.min((win && win.devicePixelRatio) || 1, MAX_DPR);

      var hadSize = width > 0 && height > 0;
      var scaleX = hadSize ? nextW / width : 1;
      var scaleY = hadSize ? nextH / height : 1;

      width = nextW;
      height = nextH;
      dpr = nextDpr;

      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));

      if (typeof ctx.setTransform === 'function') {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }

      if (!hadSize || cubes.length === 0) {
        seedParticles(width, height);
      } else {
        for (var i = 0; i < cubes.length; i++) {
          cubes[i].x *= scaleX;
          cubes[i].y *= scaleY;
        }
        for (var j = 0; j < binaries.length; j++) {
          binaries[j].x *= scaleX;
          binaries[j].y *= scaleY;
        }
        for (var k = 0; k < bokehs.length; k++) {
          bokehs[k].x *= scaleX;
          bokehs[k].y *= scaleY;
        }
      }

      if (reducedMotion) {
        renderFrame(0);
      }
    }

    function updateAccent(now, dt) {
      if (now - lastCssPoll >= CSS_POLL_INTERVAL_MS || lastCssPoll === 0) {
        var latest = readAccentRgb(doc, win);
        targetRgb[0] = latest[0];
        targetRgb[1] = latest[1];
        targetRgb[2] = latest[2];
        lastCssPoll = now;
      }

      if (dt > 0) {
        var blend = 1 - Math.exp(-dt * 3.2);
        curRgb[0] += (targetRgb[0] - curRgb[0]) * blend;
        curRgb[1] += (targetRgb[1] - curRgb[1]) * blend;
        curRgb[2] += (targetRgb[2] - curRgb[2]) * blend;
      } else {
        curRgb[0] = targetRgb[0];
        curRgb[1] = targetRgb[1];
        curRgb[2] = targetRgb[2];
      }
    }

    function updateParticles(dt) {
      if (dt <= 0) return;
      elapsedSec += dt;

      var i, p;
      for (i = 0; i < bokehs.length; i++) {
        p = bokehs[i];
        p.y += p.vy * dt;
        p.x += p.vx * dt;
        if (p.y < -p.radius - 16) {
          bokehs[i] = createBokeh(width, height, false);
        } else if (p.x < -p.radius) {
          p.x = width + p.radius;
        } else if (p.x > width + p.radius) {
          p.x = -p.radius;
        }
      }

      for (i = 0; i < binaries.length; i++) {
        p = binaries[i];
        p.y += p.vy * dt;
        p.x += p.vx * dt;
        p.flipTimer -= dt;
        if (p.flipTimer <= 0) {
          p.char = p.char === '0' ? '1' : '0';
          p.flipTimer = randRange(2.4, 6.2);
        }
        if (p.y < -24) {
          binaries[i] = createBinary(width, height, false);
        } else if (p.x < -20) {
          p.x = width + 20;
        } else if (p.x > width + 20) {
          p.x = -20;
        }
      }

      for (i = 0; i < cubes.length; i++) {
        p = cubes[i];
        p.y += p.vy * dt;
        p.x += p.vx * dt;
        p.rotation += p.rotSpeed * dt;
        if (p.y < -p.size - 24) {
          cubes[i] = createCube(width, height, false);
        } else if (p.x < -p.size - 16) {
          p.x = width + p.size + 16;
        } else if (p.x > width + p.size + 16) {
          p.x = -p.size - 16;
        }
      }
    }

    function renderFrame(dt) {
      updateParticles(dt);

      ctx.clearRect(0, 0, width, height);

      var r = Math.round(curRgb[0]);
      var g = Math.round(curRgb[1]);
      var b = Math.round(curRgb[2]);
      // Soft luminous highlight tint blended gently toward crisp digital ice-white
      var hiR = Math.round(r + (235 - r) * 0.38);
      var hiG = Math.round(g + (248 - g) * 0.38);
      var hiB = Math.round(b + (255 - b) * 0.38);

      var i, p, drawX, fade, pulse, alpha;

      // 1. Soft atmospheric bokeh glow dots
      for (i = 0; i < bokehs.length; i++) {
        p = bokehs[i];
        fade = verticalEdgeFade(p.y, height);
        if (fade <= 0.004) continue;
        pulse = 0.78 + 0.22 * Math.sin(elapsedSec * p.pulseFreq + p.pulsePhase);
        alpha = p.alpha * fade * pulse;
        drawX = p.x + Math.sin(elapsedSec * p.swayFreq + p.phase) * p.swayAmp;

        if (typeof ctx.createRadialGradient === 'function') {
          var grad = ctx.createRadialGradient(drawX, p.y, 0, drawX, p.y, p.radius);
          grad.addColorStop(0, 'rgba(' + hiR + ',' + hiG + ',' + hiB + ',' + alpha.toFixed(4) + ')');
          grad.addColorStop(0.45, 'rgba(' + r + ',' + g + ',' + b + ',' + (alpha * 0.45).toFixed(4) + ')');
          grad.addColorStop(1, 'rgba(' + r + ',' + g + ',' + b + ',0)');
          ctx.fillStyle = grad;
        } else {
          ctx.fillStyle = 'rgba(' + r + ',' + g + ',' + b + ',' + (alpha * 0.5).toFixed(4) + ')';
        }
        ctx.beginPath();
        ctx.arc(drawX, p.y, p.radius, 0, Math.PI * 2);
        ctx.fill();
      }

      // 2. Faint drifting binary micro-glyphs (0 / 1, opacity 0.08~0.18)
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      var lastFontSize = -1;
      for (i = 0; i < binaries.length; i++) {
        p = binaries[i];
        fade = verticalEdgeFade(p.y, height);
        if (fade <= 0.01) continue;
        pulse = 0.85 + 0.15 * Math.sin(elapsedSec * 1.1 + p.phase);
        alpha = clamp(p.alpha * fade * pulse, 0, 0.18);
        drawX = p.x + Math.sin(elapsedSec * p.swayFreq + p.phase) * p.swayAmp;

        if (p.fontSize !== lastFontSize) {
          ctx.font = '500 ' + p.fontSize + 'px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
          lastFontSize = p.fontSize;
        }
        ctx.fillStyle = 'rgba(' + hiR + ',' + hiG + ',' + hiB + ',' + alpha.toFixed(4) + ')';
        ctx.fillText(p.char, drawX, p.y);
      }

      // 3. Rotating translucent digital evolution data cubes (glow rim + soft fill)
      for (i = 0; i < cubes.length; i++) {
        p = cubes[i];
        fade = verticalEdgeFade(p.y, height);
        if (fade <= 0.01) continue;
        pulse = 0.72 + 0.28 * Math.sin(elapsedSec * p.pulseFreq + p.pulsePhase);
        drawX = p.x + Math.sin(elapsedSec * p.swayFreq + p.phase) * p.swayAmp;

        var half = p.size * 0.5;
        var fillA = p.fillAlpha * fade * pulse;
        var borderA = p.borderAlpha * fade * pulse;
        var haloA = borderA * 0.22;

        ctx.save();
        ctx.translate(drawX, p.y);
        ctx.rotate(p.rotation);

        // Zero-shadowBlur soft halo rectangle
        var haloHalf = half * 1.38;
        ctx.fillStyle = 'rgba(' + r + ',' + g + ',' + b + ',' + haloA.toFixed(4) + ')';
        ctx.fillRect(-haloHalf, -haloHalf, haloHalf * 2, haloHalf * 2);

        // Soft translucent cube fill
        ctx.fillStyle = 'rgba(' + r + ',' + g + ',' + b + ',' + fillA.toFixed(4) + ')';
        ctx.fillRect(-half, -half, p.size, p.size);

        // Luminous rotating border
        ctx.lineWidth = 0.85 + p.depth * 0.45;
        ctx.strokeStyle = 'rgba(' + hiR + ',' + hiG + ',' + hiB + ',' + borderA.toFixed(4) + ')';
        ctx.strokeRect(-half, -half, p.size, p.size);

        // Subtle inner wireframe glint on larger foreground cubes
        if (p.hollowCore) {
          var innerHalf = half * 0.48;
          ctx.lineWidth = 0.7;
          ctx.strokeStyle = 'rgba(255,255,255,' + (borderA * 0.45).toFixed(4) + ')';
          ctx.strokeRect(-innerHalf, -innerHalf, innerHalf * 2, innerHalf * 2);
        }

        ctx.restore();
      }
    }

    function stopLoop() {
      running = false;
      if (rafId !== null) {
        cancelFrame(rafId);
        rafId = null;
      }
    }

    function tick(timestamp) {
      if (destroyed || !running) return;
      rafId = requestFrame(tick);

      var now = typeof timestamp === 'number' ? timestamp : nowMs();

      if (isDocumentHidden()) {
        stopLoop();
        return;
      }

      if (isFlightPaused()) {
        // Keep timestamp fresh so particles never jump when flight ends
        lastFrameTime = now;
        return;
      }

      if (lastFrameTime > 0 && now - lastFrameTime < FRAME_INTERVAL_MS) {
        return;
      }

      var dt = lastFrameTime > 0 ? clamp((now - lastFrameTime) / 1000, 0, 0.1) : FRAME_INTERVAL_MS / 1000;
      lastFrameTime = now;

      updateAccent(now, dt);
      renderFrame(dt);
    }

    function startLoop() {
      if (destroyed) return;
      if (reducedMotion) {
        stopLoop();
        updateAccent(nowMs(), 0);
        renderFrame(0);
        return;
      }
      if (isDocumentHidden() || running) return;
      running = true;
      lastFrameTime = 0;
      rafId = requestFrame(tick);
    }

    function onVisibilityChange() {
      if (destroyed) return;
      if (isDocumentHidden()) {
        stopLoop();
      } else if (!reducedMotion) {
        startLoop();
      }
    }

    function onResize() {
      if (destroyed) return;
      if (resizeTimer !== null) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        resizeTimer = null;
        resize();
      }, 120);
    }

    function onMotionChange(e) {
      if (destroyed) return;
      reducedMotion = Boolean(e && e.matches);
      if (reducedMotion) {
        stopLoop();
        updateAccent(nowMs(), 0);
        renderFrame(0);
      } else {
        startLoop();
      }
    }

    if (win && typeof win.addEventListener === 'function') {
      win.addEventListener('resize', onResize, { passive: true });
    }
    if (doc && typeof doc.addEventListener === 'function') {
      doc.addEventListener('visibilitychange', onVisibilityChange);
    }
    if (motionQuery) {
      if (typeof motionQuery.addEventListener === 'function') {
        motionQuery.addEventListener('change', onMotionChange);
      } else if (typeof motionQuery.addListener === 'function') {
        motionQuery.addListener(onMotionChange);
      }
    }

    updateAccent(nowMs(), 0);
    resize();
    if (!reducedMotion) {
      startLoop();
    }

    return {
      canvas: canvas,
      resize: resize,
      pause: stopLoop,
      resume: startLoop,
      renderStaticFrame: function () {
        if (destroyed) return;
        updateAccent(nowMs(), 0);
        renderFrame(0);
      },
      isRunning: function () {
        return running && !destroyed;
      },
      destroy: function () {
        if (destroyed) return;
        destroyed = true;
        stopLoop();
        if (resizeTimer !== null) {
          clearTimeout(resizeTimer);
          resizeTimer = null;
        }
        if (win && typeof win.removeEventListener === 'function') {
          win.removeEventListener('resize', onResize);
        }
        if (doc && typeof doc.removeEventListener === 'function') {
          doc.removeEventListener('visibilitychange', onVisibilityChange);
        }
        if (motionQuery) {
          if (typeof motionQuery.removeEventListener === 'function') {
            motionQuery.removeEventListener('change', onMotionChange);
          } else if (typeof motionQuery.removeListener === 'function') {
            motionQuery.removeListener(onMotionChange);
          }
        }
        if (activeController && activeController.canvas === canvas) {
          activeController = null;
        }
      }
    };
  }

  function init(canvas) {
    var doc = global.document;
    var target = canvas || (doc && typeof doc.getElementById === 'function'
      ? doc.getElementById(DEFAULT_CANVAS_ID)
      : null);
    if (!target) return null;

    if (activeController && activeController.canvas === target) {
      return activeController;
    }
    if (activeController) {
      activeController.destroy();
    }
    activeController = createController(target);
    return activeController;
  }

  function destroy() {
    if (activeController) {
      activeController.destroy();
      activeController = null;
    }
  }

  function isRunning() {
    return Boolean(activeController && activeController.isRunning());
  }

  global.DIGIMON_DIGITAL_BG = {
    version: VERSION,
    init: init,
    destroy: destroy,
    isRunning: isRunning
  };

  // Auto-start cleanly once #digitalBgCanvas is available
  function autoBoot() {
    if (activeController) return;
    init();
  }

  var doc = global.document;
  if (doc) {
    if (doc.readyState === 'loading' && typeof doc.addEventListener === 'function') {
      doc.addEventListener('DOMContentLoaded', autoBoot, { once: true });
    } else {
      autoBoot();
      // Also catch deferred canvas insertion if script ran before body parsed
      if (!activeController && typeof doc.addEventListener === 'function') {
        doc.addEventListener('DOMContentLoaded', autoBoot, { once: true });
      }
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);
