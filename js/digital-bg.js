/**
 * Digimon Holo Card — Minimalist Curved "EVOLUTION" Ring Stage Background (Scene-3 Style)
 * Clean, restrained, cinema-grade Canvas 2D backdrop with 85%+ calm negative space:
 *   1. Mid-rear 3D concave curved wraparound band (28%~56% height):
 *      - Upper & lower teal pixel-matrix equalizer bands (#2dd4bf / #38d9c8)
 *      - Spaced uppercase "EVOLUTION" scrolling along the curved perspective wall (#3b82f6 / #60a5fa)
 *      - Retro 5x5 pixel digital rune band counter-scrolling below (#2563eb / #3b82f6)
 *   2. Lower subtle blue DNA double-helix ribbon with pixel base-pair rungs (72%~82% height)
 *   3. Soft cyan-teal floor glow & delicate horizontal light wisps beneath the card (50%, 84%)
 *
 * Exposes: window.DIGIMON_DIGITAL_BG = { version, init, destroy, isRunning }
 * Auto-initializes when #digitalBgCanvas is present in the DOM.
 */
(function (global) {
  'use strict';

  var VERSION = '3.0.0';
  var DEFAULT_CANVAS_ID = 'digitalBgCanvas';
  var MAX_DPR = 1.25;
  var FRAME_INTERVAL_MS = 33; // ~30fps throttle for ultra-low CPU/GPU usage

  var TWO_PI = Math.PI * 2;
  var EVOLUTION_WORD = 'EVOLUTION   ';

  // Retro 5x5 Digicode-inspired geometric pixel glyphs (10 distinct motifs)
  var RUNE_GLYPHS = [
    [
      '01110',
      '10001',
      '11111',
      '10001',
      '10001'
    ],
    [
      '11111',
      '00100',
      '01110',
      '10101',
      '10001'
    ],
    [
      '11111',
      '10000',
      '11110',
      '00001',
      '11111'
    ],
    [
      '01110',
      '10001',
      '10101',
      '10001',
      '01110'
    ],
    [
      '10001',
      '11011',
      '10101',
      '10001',
      '10001'
    ],
    [
      '11110',
      '10001',
      '11110',
      '10010',
      '10001'
    ],
    [
      '00100',
      '01110',
      '10101',
      '00100',
      '01110'
    ],
    [
      '10001',
      '10001',
      '11111',
      '00100',
      '11111'
    ],
    [
      '11111',
      '10001',
      '10001',
      '11111',
      '10001'
    ],
    [
      '01110',
      '10000',
      '10111',
      '10001',
      '01110'
    ]
  ];

  // Delicate horizontal floor light wisps under the card
  var FLOOR_WISPS = [
    { angle: -0.06, len: 1.00, thick: 2.2, alpha: 0.13, phase: 0.0 },
    { angle: 0.04, len: 0.94, thick: 2.0, alpha: 0.12, phase: 1.3 },
    { angle: -0.14, len: 0.78, thick: 1.6, alpha: 0.09, phase: 2.4 },
    { angle: 0.12, len: 0.82, thick: 1.6, alpha: 0.09, phase: 3.7 },
    { angle: -0.22, len: 0.58, thick: 1.3, alpha: 0.07, phase: 4.8 },
    { angle: 0.21, len: 0.62, thick: 1.3, alpha: 0.07, phase: 5.5 },
    { angle: 0.00, len: 0.70, thick: 2.8, alpha: 0.11, phase: 0.8 }
  ];

  var activeController = null;

  function clamp(val, min, max) {
    return val < min ? min : (val > max ? max : val);
  }

  function smoothstep(edge0, edge1, x) {
    var t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  // Deterministic 2D bit hash for clean, non-flickering scrolling pixel equalizer matrices
  function matrixBit(col, row, seed) {
    var n = (col * 374761393 + row * 668265263 + seed * 1442695041) | 0;
    n = (n ^ (n >> 13)) * 1274126177;
    n = n ^ (n >> 16);
    return ((n >>> 0) % 100) / 100;
  }

  // Horizontal edge fade so curved bands dissolve smoothly at left & right borders
  function horizontalFade(u) {
    return 1.0 - smoothstep(0.72, 1.0, Math.abs(u));
  }

  // Concave cylindrical inner-wall curve: lowest at center (u=0), gently curving up at edges (|u|=1)
  function wallOffsetY(u, curveAmp) {
    return -curveAmp * u * u;
  }

  function wallSlopeAngle(u, curveAmp, halfWidth) {
    if (halfWidth <= 0) return 0;
    // dy/dx = (-2 * curveAmp * u) / halfWidth
    return Math.atan((-2 * curveAmp * u) / halfWidth);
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

    var lastFrameTime = 0;
    var elapsedSec = 6.0; // Balanced starting scroll phase for instant iconic framing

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

      width = nextW;
      height = nextH;
      dpr = nextDpr;

      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));

      if (typeof ctx.setTransform === 'function') {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }

      if (reducedMotion) {
        renderFrame(0);
      }
    }

    // ------------------------------------------------------------------
    // Element 1a / 1c: Teal Pixel-Matrix Equalizer Strip along curved wall
    // ------------------------------------------------------------------
    function drawPixelMatrixBand(baseY, curveAmp, rows, scrollCols, seed, baseAlpha) {
      var halfW = width * 0.5;
      var colStep = clamp(Math.round(width / 118), 9, 15);
      var rowStep = clamp(height * 0.0085, 5, 8);
      var dotW = Math.max(4, Math.round(colStep * 0.56));
      var dotH = Math.max(2.2, rowStep * 0.48);

      var totalCols = Math.ceil(width / colStep) + 4;
      var wholeShift = Math.floor(scrollCols);
      var fracPx = (scrollCols - wholeShift) * colStep;

      for (var c = -2; c < totalCols; c++) {
        var x = c * colStep - fracPx;
        var u = (x - halfW) / halfW;
        if (Math.abs(u) > 1.03) continue;

        var fade = horizontalFade(u);
        if (fade <= 0.015) continue;

        var worldCol = c + wholeShift;
        // Group columns into rhythmic digital data blocks with clean breathing gaps
        var blockMask = matrixBit(Math.floor(worldCol / 4), 0, seed + 7);
        if (blockMask < 0.18) continue;

        var yCurve = baseY + wallOffsetY(u, curveAmp);
        var perspScale = 0.88 + 0.22 * (u * u); // subtle inner-cylinder wall stretch near sides
        var wDraw = dotW * perspScale;

        for (var r = 0; r < rows; r++) {
          var v = matrixBit(worldCol, r, seed);
          if (v < 0.34) continue;

          var rowY = yCurve + (r - (rows - 1) * 0.5) * rowStep;
          var bright = v > 0.78;
          var alpha = baseAlpha * fade * (bright ? 1.0 : 0.62);
          ctx.fillStyle = bright
            ? 'rgba(56, 217, 200, ' + alpha.toFixed(4) + ')'
            : 'rgba(45, 212, 191, ' + alpha.toFixed(4) + ')';
          ctx.fillRect(x - wDraw * 0.5, rowY - dotH * 0.5, wDraw, dotH);
        }
      }
    }

    // ------------------------------------------------------------------
    // Element 1b: Curved Spaced Uppercase "EVOLUTION" Banner
    // ------------------------------------------------------------------
    function drawEvolutionTextBand(baseY, curveAmp, scrollPx) {
      var halfW = width * 0.5;
      var fontSize = clamp(Math.round(height * 0.044), 22, 42);
      var charStep = Math.round(fontSize * 0.96);
      var wordLen = EVOLUTION_WORD.length;
      var cyclePx = wordLen * charStep;

      var offset = ((scrollPx % cyclePx) + cyclePx) % cyclePx;
      var firstIdx = -Math.ceil(offset / charStep) - 2;
      var lastIdx = Math.ceil((width + cyclePx) / charStep);

      ctx.font = '600 ' + fontSize + 'px "Inter", "Segoe UI", "Helvetica Neue", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      for (var i = firstIdx; i <= lastIdx; i++) {
        var x = i * charStep - offset;
        if (x < -charStep || x > width + charStep) continue;

        var u = (x - halfW) / halfW;
        var fade = horizontalFade(u);
        if (fade <= 0.015) continue;

        var charIdx = ((i % wordLen) + wordLen) % wordLen;
        var ch = EVOLUTION_WORD.charAt(charIdx);
        if (ch === ' ') continue;

        var y = baseY + wallOffsetY(u, curveAmp);
        var slope = wallSlopeAngle(u, curveAmp, halfW);
        // Inner cylinder perspective: letters slightly taller and tighter horizontally at edges
        var scaleX = 1.0 - 0.16 * u * u;
        var scaleY = 1.0 + 0.12 * u * u;

        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(slope);
        ctx.scale(scaleX, scaleY);

        // Zero-shadowBlur subtle soft glow halo
        ctx.lineWidth = 3.2;
        ctx.strokeStyle = 'rgba(59, 130, 246, ' + (0.14 * fade).toFixed(4) + ')';
        ctx.strokeText(ch, 0, 0);

        // Crisp electric-blue primary fill (#60a5fa / #3b82f6)
        ctx.fillStyle = 'rgba(96, 165, 250, ' + (0.46 * fade).toFixed(4) + ')';
        ctx.fillText(ch, 0, 0);

        ctx.restore();
      }
    }

    // ------------------------------------------------------------------
    // Element 1d: Counter-Scrolling 5x5 Pixel Digital Rune Strip
    // ------------------------------------------------------------------
    function drawPixelRuneBand(baseY, curveAmp, scrollPx) {
      var halfW = width * 0.5;
      var cellSize = clamp(Math.round(height * 0.0068), 3, 6);
      var gap = Math.max(1, Math.round(cellSize * 0.25));
      var pitch = cellSize + gap;
      var glyphW = 5 * pitch;
      var runeStep = Math.round(glyphW * 1.42);
      var glyphCount = RUNE_GLYPHS.length;
      var cyclePx = glyphCount * runeStep;

      var offset = ((scrollPx % cyclePx) + cyclePx) % cyclePx;
      var firstIdx = -Math.ceil(offset / runeStep) - 2;
      var lastIdx = Math.ceil((width + cyclePx) / runeStep);

      for (var i = firstIdx; i <= lastIdx; i++) {
        var x = i * runeStep + offset - cyclePx;
        if (x < -runeStep || x > width + runeStep) continue;

        var u = (x - halfW) / halfW;
        var fade = horizontalFade(u);
        if (fade <= 0.015) continue;

        // Leave a calm visual space every 6 runes (matches scene-3 grouped Digicode rhythm)
        var slot = ((i % 7) + 7) % 7;
        if (slot === 6) continue;

        var glyphIdx = (((i * 3 + 1) % glyphCount) + glyphCount) % glyphCount;
        var bitmap = RUNE_GLYPHS[glyphIdx];

        var y = baseY + wallOffsetY(u, curveAmp);
        var slope = wallSlopeAngle(u, curveAmp, halfW);
        var scaleX = 1.0 - 0.14 * u * u;
        var scaleY = 1.0 + 0.10 * u * u;

        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(slope);
        ctx.scale(scaleX, scaleY);

        var startX = -2.5 * pitch;
        var startY = -2.5 * pitch;

        // Subtle electric cobalt bloom + crisp 5x5 pixel blocks (#2563eb / #3b82f6)
        ctx.fillStyle = 'rgba(37, 99, 235, ' + (0.14 * fade).toFixed(4) + ')';
        for (var ry = 0; ry < 5; ry++) {
          var rowStr = bitmap[ry];
          for (var rx = 0; rx < 5; rx++) {
            if (rowStr.charAt(rx) === '1') {
              ctx.fillRect(startX + rx * pitch - 1, startY + ry * pitch - 1, cellSize + 2, cellSize + 2);
            }
          }
        }

        ctx.fillStyle = 'rgba(59, 130, 246, ' + (0.38 * fade).toFixed(4) + ')';
        for (var ry2 = 0; ry2 < 5; ry2++) {
          var rowStr2 = bitmap[ry2];
          for (var rx2 = 0; rx2 < 5; rx2++) {
            if (rowStr2.charAt(rx2) === '1') {
              ctx.fillRect(startX + rx2 * pitch, startY + ry2 * pitch, cellSize, cellSize);
            }
          }
        }

        ctx.restore();
      }
    }

    // ------------------------------------------------------------------
    // Element 2: Subtle Blue DNA Double-Helix Ribbon with Pixel Rungs (72%~82%)
    // ------------------------------------------------------------------
    function drawDnaHelixRibbon(phase) {
      var halfW = width * 0.5;
      var centerY = height * 0.77;
      var amp = height * 0.044;
      var curveAmp = height * 0.022;
      var cycles = 3.1;

      // 2a. Vertical pixel base-pair ladder rungs between the two strands
      var rungCount = clamp(Math.round(width / 34), 28, 52);
      var barW = clamp(Math.round(width / 150), 5, 10);
      var barH = 2.4;

      for (var i = 0; i <= rungCount; i++) {
        var t = i / rungCount;
        var x = t * width;
        var u = (x - halfW) / halfW;
        var fade = 1.0 - smoothstep(0.68, 1.0, Math.abs(u));
        if (fade <= 0.015) continue;

        var theta = t * cycles * TWO_PI - phase;
        var baseCurveY = centerY + wallOffsetY(u, curveAmp);
        var yA = baseCurveY + Math.sin(theta) * amp;
        var yB = baseCurveY + Math.sin(theta + Math.PI) * amp;
        var span = Math.abs(yB - yA);
        if (span < 6) continue;

        var topY = Math.min(yA, yB);
        var steps = Math.max(2, Math.floor(span / 6.2));
        var depthFactor = 0.55 + 0.45 * Math.abs(Math.sin(theta));
        var rungAlpha = 0.34 * fade * depthFactor;

        for (var s = 1; s < steps; s++) {
          var frac = s / steps;
          var py = topY + frac * span;
          // Blend from deep royal blue (#1d4ed8) toward luminous cyan-blue (#38bdf8) at mid-span
          var isMid = frac > 0.3 && frac < 0.7;
          ctx.fillStyle = isMid
            ? 'rgba(56, 189, 248, ' + (rungAlpha * 0.92).toFixed(4) + ')'
            : 'rgba(29, 78, 216, ' + rungAlpha.toFixed(4) + ')';
          ctx.fillRect(x - barW * 0.5, py - barH * 0.5, barW, barH);
        }
      }

      // 2b. Two smooth intertwined sine strands (#1d4ed8 -> #38bdf8, ~0.45 peak opacity)
      var segments = 88;
      for (var strand = 0; strand < 2; strand++) {
        var phaseOffset = strand === 0 ? 0 : Math.PI;
        var isCyanStrand = strand === 0;

        // Soft glow pass + crisp core pass (zero shadowBlur)
        for (var pass = 0; pass < 2; pass++) {
          var isGlow = pass === 0;
          ctx.beginPath();
          for (var j = 0; j <= segments; j++) {
            var st = j / segments;
            var sx = st * width;
            var su = (sx - halfW) / halfW;
            var sy = centerY + wallOffsetY(su, curveAmp) + Math.sin(st * cycles * TWO_PI - phase + phaseOffset) * amp;
            if (j === 0) ctx.moveTo(sx, sy);
            else ctx.lineTo(sx, sy);
          }

          if (typeof ctx.createLinearGradient === 'function') {
            var grad = ctx.createLinearGradient(0, centerY, width, centerY);
            var peakA = isGlow ? 0.14 : (isCyanStrand ? 0.45 : 0.38);
            var midR = isCyanStrand ? 56 : 29;
            var midG = isCyanStrand ? 189 : 78;
            var midB = isCyanStrand ? 248 : 216;
            grad.addColorStop(0.0, 'rgba(' + midR + ',' + midG + ',' + midB + ',0)');
            grad.addColorStop(0.18, 'rgba(29,78,216,' + (peakA * 0.72).toFixed(4) + ')');
            grad.addColorStop(0.50, 'rgba(' + midR + ',' + midG + ',' + midB + ',' + peakA.toFixed(4) + ')');
            grad.addColorStop(0.82, 'rgba(29,78,216,' + (peakA * 0.72).toFixed(4) + ')');
            grad.addColorStop(1.0, 'rgba(' + midR + ',' + midG + ',' + midB + ',0)');
            ctx.strokeStyle = grad;
          } else {
            ctx.strokeStyle = isCyanStrand ? 'rgba(56, 189, 248, 0.35)' : 'rgba(29, 78, 216, 0.30)';
          }

          ctx.lineWidth = isGlow ? 4.4 : 1.5;
          ctx.stroke();
        }
      }
    }

    // ------------------------------------------------------------------
    // Element 3: Soft Cyan Floor Glow & Delicate Horizontal Wisps (50%, 84%)
    // ------------------------------------------------------------------
    function drawCyanFloorGlow(time) {
      var cx = width * 0.5;
      var cy = height * 0.84;
      var rx = clamp(width * 0.18, 130, 290);
      var ry = clamp(height * 0.042, 22, 46);
      var breath = 0.92 + 0.08 * Math.sin(time * 1.15);

      // 3a. Soft flattened elliptical cyan-teal pedestal glow (rgba(45, 212, 191, 0.22) -> transparent)
      if (typeof ctx.createRadialGradient === 'function') {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(1, ry / rx);

        var grad = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
        grad.addColorStop(0.0, 'rgba(45, 212, 191, ' + (0.22 * breath).toFixed(4) + ')');
        grad.addColorStop(0.35, 'rgba(56, 217, 200, ' + (0.11 * breath).toFixed(4) + ')');
        grad.addColorStop(0.70, 'rgba(45, 212, 191, ' + (0.035 * breath).toFixed(4) + ')');
        grad.addColorStop(1.0, 'rgba(45, 212, 191, 0)');

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, rx, 0, TWO_PI);
        ctx.fill();
        ctx.restore();
      }

      // 3b. Subtle horizontal radiating light wisps echoing scene-3 floor sheen
      var wispSpan = rx * 1.18;
      for (var i = 0; i < FLOOR_WISPS.length; i++) {
        var w = FLOOR_WISPS[i];
        var pulse = 0.78 + 0.22 * Math.sin(time * 0.9 + w.phase);
        var halfLen = wispSpan * w.len;
        var a = w.alpha * pulse;

        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(w.angle);

        if (typeof ctx.createLinearGradient === 'function') {
          var lg = ctx.createLinearGradient(-halfLen, 0, halfLen, 0);
          lg.addColorStop(0.0, 'rgba(45, 212, 191, 0)');
          lg.addColorStop(0.32, 'rgba(45, 212, 191, ' + (a * 0.55).toFixed(4) + ')');
          lg.addColorStop(0.50, 'rgba(153, 246, 228, ' + a.toFixed(4) + ')');
          lg.addColorStop(0.68, 'rgba(45, 212, 191, ' + (a * 0.55).toFixed(4) + ')');
          lg.addColorStop(1.0, 'rgba(45, 212, 191, 0)');
          ctx.fillStyle = lg;
        } else {
          ctx.fillStyle = 'rgba(45, 212, 191, ' + (a * 0.5).toFixed(4) + ')';
        }

        ctx.fillRect(-halfLen, -w.thick * 0.5, halfLen * 2, w.thick);
        ctx.restore();
      }
    }

    function renderFrame(dt) {
      if (dt > 0) {
        elapsedSec += dt;
      }

      ctx.clearRect(0, 0, width, height);

      // Shared concave cylinder perspective curvature for the mid-rear wraparound band (28%~56% H)
      var curveAmp = height * 0.048;

      // Element 1: Mid-rear 3D curved wraparound band
      // 1a. Top teal pixel-matrix strip (~31% H, slow drift right-to-left)
      drawPixelMatrixBand(height * 0.312, curveAmp * 1.05, 4, elapsedSec * 1.65, 11, 0.42);

      // 1b. Main "EVOLUTION" spaced uppercase banner (~38.5% H, smooth horizontal wraparound)
      drawEvolutionTextBand(height * 0.386, curveAmp, elapsedSec * 28.0);

      // 1c. Secondary teal pixel-matrix strip below EVOLUTION (~45.8% H, gentle staggered drift)
      drawPixelMatrixBand(height * 0.456, curveAmp * 0.94, 3, elapsedSec * 1.25 + 17.0, 29, 0.36);

      // 1d. Lower retro 5x5 pixel geometric digital rune band (~52.5% H, counter-scrolling left-to-right)
      drawPixelRuneBand(height * 0.526, curveAmp * 0.86, elapsedSec * 22.0);

      // Element 2: Lower subtle blue DNA double-helix ribbon (~72%~82% H)
      drawDnaHelixRibbon(elapsedSec * 0.55);

      // Element 3: Soft cyan floor glow directly beneath the hero card (50%, 84%)
      drawCyanFloorGlow(elapsedSec);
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
        lastFrameTime = now;
        return;
      }

      if (lastFrameTime > 0 && now - lastFrameTime < FRAME_INTERVAL_MS) {
        return;
      }

      var dt = lastFrameTime > 0 ? clamp((now - lastFrameTime) / 1000, 0, 0.1) : FRAME_INTERVAL_MS / 1000;
      lastFrameTime = now;

      renderFrame(dt);
    }

    function startLoop() {
      if (destroyed) return;
      if (reducedMotion) {
        stopLoop();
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
      if (!activeController && typeof doc.addEventListener === 'function') {
        doc.addEventListener('DOMContentLoaded', autoBoot, { once: true });
      }
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);
