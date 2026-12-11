/**
 * Digimon Holo Card — Classic Digimon Adventure (1999) Evolution Vortex Tunnel Canvas
 * Ultra-lightweight Canvas 2D renderer featuring:
 *   1. Expanding perspective vortex data rings (segmented arcs, digital ticks, dashed tracks)
 *   2. Radial rushing 0/1 binary matrix streams (perspective scaling, center clarity fade)
 *   3. Rotating evolution god-rays (cyan-white gently blended with --card-accent-rgb)
 *   4. Flying wireframe digital data cubes streaking down the tunnel
 *
 * Exposes: window.DIGIMON_DIGITAL_BG = { version, init, destroy, isRunning }
 * Auto-initializes when #digitalBgCanvas is present in the DOM.
 */
(function (global) {
  'use strict';

  var VERSION = '2.0.0';
  var DEFAULT_CANVAS_ID = 'digitalBgCanvas';
  var DEFAULT_ACCENT = [56, 189, 248];

  // Classic Digimon Adventure evolution palette (#0ea5e9 / #38bdf8 / #7dd3fc)
  var EVOLVE_DEEP = [14, 165, 233];
  var EVOLVE_MID = [56, 189, 248];
  var EVOLVE_ICE = [125, 211, 252];
  var EVOLVE_WHITE = [228, 248, 255];

  var MAX_DPR = 1.25;
  var FRAME_INTERVAL_MS = 33; // ~30fps throttle for near-zero CPU/GPU overhead
  var CSS_POLL_INTERVAL_MS = 240;

  var RING_COUNT = 12;
  var STREAM_COUNT = 28;
  var CHARS_PER_STREAM = 6;
  var GOD_RAY_COUNT = 12;
  var BIT_COUNT = 22;

  var TWO_PI = Math.PI * 2;
  var activeController = null;

  function clamp(val, min, max) {
    return val < min ? min : (val > max ? max : val);
  }

  function smoothstep(edge0, edge1, x) {
    var t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function mixChannel(a, b, t) {
    return Math.round(a + (b - a) * t);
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

  // Deterministic bit generator so characters stream cleanly with occasional flips
  function binaryGlyph(streamIdx, slotIdx, flipEpoch) {
    var h = (streamIdx * 73 + slotIdx * 31 + flipEpoch * 17) & 255;
    return ((h ^ (h >> 3)) & 1) === 1 ? '1' : '0';
  }

  function buildRings() {
    var rings = [];
    for (var i = 0; i < RING_COUNT; i++) {
      var segCount = 3 + (i % 2);
      var segs = [];
      for (var s = 0; s < segCount; s++) {
        var baseA = (s / segCount) * TWO_PI + randRange(-0.18, 0.18);
        segs.push({
          start: baseA,
          span: randRange(0.28, 0.62)
        });
      }
      rings.push({
        phase: i / RING_COUNT,
        rotOffset: randRange(0, TWO_PI),
        rotSpeed: (i % 2 === 0 ? 1 : -1) * randRange(0.14, 0.34),
        dashRotSpeed: (i % 2 === 0 ? -1 : 1) * randRange(0.10, 0.24),
        tickCount: i % 3 === 0 ? 16 : 12,
        hasTicks: i % 2 === 0,
        hasDashed: i % 3 !== 2,
        segments: segs,
        tintIdx: i % 3
      });
    }
    return rings;
  }

  function buildStreams() {
    var streams = [];
    for (var i = 0; i < STREAM_COUNT; i++) {
      var baseAngle = (i / STREAM_COUNT) * TWO_PI + randRange(-0.045, 0.045);
      streams.push({
        angle: baseAngle,
        cos: Math.cos(baseAngle),
        sin: Math.sin(baseAngle),
        speed: randRange(0.20, 0.34),
        phaseOffset: Math.random(),
        alphaBoost: randRange(0.75, 1.15),
        flipRate: randRange(1.4, 3.0),
        brightTip: i % 3 === 0
      });
    }
    return streams;
  }

  function buildGodRays() {
    var rays = [];
    for (var i = 0; i < GOD_RAY_COUNT; i++) {
      var isSecondary = i % 2 === 1;
      rays.push({
        angle: (i / GOD_RAY_COUNT) * TWO_PI + randRange(-0.08, 0.08),
        spread: isSecondary ? randRange(0.045, 0.075) : randRange(0.075, 0.115),
        rotSpeed: isSecondary ? -randRange(0.05, 0.11) : randRange(0.08, 0.16),
        pulseFreq: randRange(0.45, 1.05),
        pulsePhase: randRange(0, TWO_PI),
        baseAlpha: isSecondary ? randRange(0.030, 0.055) : randRange(0.045, 0.080),
        accentMix: isSecondary ? 0.34 : 0.18
      });
    }
    return rays;
  }

  function buildDataBits() {
    var bits = [];
    for (var i = 0; i < BIT_COUNT; i++) {
      var angle = (i / BIT_COUNT) * TWO_PI + randRange(-0.22, 0.22);
      bits.push({
        angle: angle,
        cos: Math.cos(angle),
        sin: Math.sin(angle),
        z: Math.random(),
        speed: randRange(0.18, 0.34),
        baseSize: randRange(8.5, 15.5),
        rotation: randRange(0, TWO_PI),
        rotSpeed: randRange(-1.4, 1.4),
        hollow: i % 3 !== 0,
        innerBox: i % 2 === 0,
        accentTint: i % 4 === 0
      });
    }
    return bits;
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
    // Start at a visually balanced phase so even a 1-frame static render looks iconic
    var elapsedSec = 4.2;

    var rings = buildRings();
    var streams = buildStreams();
    var godRays = buildGodRays();
    var dataBits = buildDataBits();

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

    function updateAccent(now, dt) {
      if (now - lastCssPoll >= CSS_POLL_INTERVAL_MS || lastCssPoll === 0) {
        var latest = readAccentRgb(doc, win);
        targetRgb[0] = latest[0];
        targetRgb[1] = latest[1];
        targetRgb[2] = latest[2];
        lastCssPoll = now;
      }

      if (dt > 0) {
        var blend = 1 - Math.exp(-dt * 3.0);
        curRgb[0] += (targetRgb[0] - curRgb[0]) * blend;
        curRgb[1] += (targetRgb[1] - curRgb[1]) * blend;
        curRgb[2] += (targetRgb[2] - curRgb[2]) * blend;
      } else {
        curRgb[0] = targetRgb[0];
        curRgb[1] = targetRgb[1];
        curRgb[2] = targetRgb[2];
      }
    }

    function stepSimulation(dt) {
      if (dt <= 0) return;
      elapsedSec += dt;
      for (var i = 0; i < dataBits.length; i++) {
        var b = dataBits[i];
        b.z += b.speed * dt;
        b.rotation += b.rotSpeed * dt;
        if (b.z >= 1.0) {
          b.z -= 1.0;
          b.angle = (b.angle + randRange(0.35, 1.15)) % TWO_PI;
          b.cos = Math.cos(b.angle);
          b.sin = Math.sin(b.angle);
        }
      }
    }

    function renderFrame(dt) {
      stepSimulation(dt);
      ctx.clearRect(0, 0, width, height);

      var cx = width * 0.5;
      var cy = height * 0.5;
      var maxR = Math.sqrt(cx * cx + cy * cy) * 1.06;
      var minDim = Math.min(width, height);
      var cardGuardInner = minDim * 0.14;
      var cardGuardOuter = minDim * 0.34;

      var accR = curRgb[0];
      var accG = curRgb[1];
      var accB = curRgb[2];

      // Subtle card-accent tinted cyan for rays & core glow
      var rayR = mixChannel(EVOLVE_ICE[0], accR, 0.24);
      var rayG = mixChannel(EVOLVE_ICE[1], accG, 0.24);
      var rayB = mixChannel(EVOLVE_ICE[2], accB, 0.24);

      var softAccR = mixChannel(EVOLVE_MID[0], accR, 0.30);
      var softAccG = mixChannel(EVOLVE_MID[1], accG, 0.30);
      var softAccB = mixChannel(EVOLVE_MID[2], accB, 0.30);

      // ------------------------------------------------------------------
      // Layer 0: Evolution Core Atmospheric Depth Glow (soft behind hero card)
      // ------------------------------------------------------------------
      if (typeof ctx.createRadialGradient === 'function') {
        var coreR = maxR * 0.68;
        var coreGrad = ctx.createRadialGradient(cx, cy, minDim * 0.04, cx, cy, coreR);
        coreGrad.addColorStop(0.0, 'rgba(' + softAccR + ',' + softAccG + ',' + softAccB + ',0.13)');
        coreGrad.addColorStop(0.28, 'rgba(' + EVOLVE_DEEP[0] + ',' + EVOLVE_DEEP[1] + ',' + EVOLVE_DEEP[2] + ',0.09)');
        coreGrad.addColorStop(0.62, 'rgba(' + EVOLVE_DEEP[0] + ',' + EVOLVE_DEEP[1] + ',' + EVOLVE_DEEP[2] + ',0.03)');
        coreGrad.addColorStop(1.0, 'rgba(14,165,233,0)');
        ctx.fillStyle = coreGrad;
        ctx.fillRect(0, 0, width, height);
      }

      // ------------------------------------------------------------------
      // Layer 1: Rotating Evolution God-Rays (12 soft conical beams)
      // ------------------------------------------------------------------
      var i, rObj;
      for (i = 0; i < godRays.length; i++) {
        var ray = godRays[i];
        var angle = ray.angle + elapsedSec * ray.rotSpeed;
        var pulse = 0.72 + 0.28 * Math.sin(elapsedSec * ray.pulseFreq + ray.pulsePhase);
        var beamAlpha = ray.baseAlpha * pulse;
        var halfSpread = ray.spread * 0.5;
        var a1 = angle - halfSpread;
        var a2 = angle + halfSpread;
        var beamLen = maxR * 1.02;

        var bR = mixChannel(EVOLVE_WHITE[0], accR, ray.accentMix);
        var bG = mixChannel(EVOLVE_WHITE[1], accG, ray.accentMix);
        var bB = mixChannel(EVOLVE_WHITE[2], accB, ray.accentMix);

        if (typeof ctx.createLinearGradient === 'function') {
          var gx = cx + Math.cos(angle) * beamLen;
          var gy = cy + Math.sin(angle) * beamLen;
          var beamGrad = ctx.createLinearGradient(cx, cy, gx, gy);
          // Soft near center so central 2.5D card remains crisp & readable
          beamGrad.addColorStop(0.0, 'rgba(' + bR + ',' + bG + ',' + bB + ',' + (beamAlpha * 0.28).toFixed(4) + ')');
          beamGrad.addColorStop(0.24, 'rgba(' + bR + ',' + bG + ',' + bB + ',' + beamAlpha.toFixed(4) + ')');
          beamGrad.addColorStop(0.65, 'rgba(' + rayR + ',' + rayG + ',' + rayB + ',' + (beamAlpha * 0.48).toFixed(4) + ')');
          beamGrad.addColorStop(1.0, 'rgba(' + EVOLVE_DEEP[0] + ',' + EVOLVE_DEEP[1] + ',' + EVOLVE_DEEP[2] + ',0)');
          ctx.fillStyle = beamGrad;
        } else {
          ctx.fillStyle = 'rgba(' + bR + ',' + bG + ',' + bB + ',' + (beamAlpha * 0.6).toFixed(4) + ')';
        }

        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(a1) * beamLen, cy + Math.sin(a1) * beamLen);
        ctx.lineTo(cx + Math.cos(a2) * beamLen, cy + Math.sin(a2) * beamLen);
        ctx.closePath();
        ctx.fill();
      }

      // ------------------------------------------------------------------
      // Layer 2: Expanding Perspective Evolution Vortex Data Rings (12 rings)
      // ------------------------------------------------------------------
      var ringSpeed = 0.125;
      var hasLineDash = typeof ctx.setLineDash === 'function';

      for (i = 0; i < rings.length; i++) {
        rObj = rings[i];
        var z = (rObj.phase + elapsedSec * ringSpeed) % 1.0;
        var radius = maxR * Math.pow(z, 2.35);
        if (radius < 12) continue;

        // Soft fade at center behind card & gentle exit at outer screen boundary
        var centerMask = 0.28 + 0.72 * smoothstep(cardGuardInner, cardGuardOuter, radius);
        var enterFade = smoothstep(0.04, 0.22, z);
        var exitFade = 1.0 - smoothstep(0.84, 1.0, z);
        var ringAlpha = enterFade * exitFade * centerMask;
        if (ringAlpha <= 0.008) continue;

        var ringColor = rObj.tintIdx === 0 ? EVOLVE_DEEP : (rObj.tintIdx === 1 ? EVOLVE_MID : EVOLVE_ICE);
        var rr = ringColor[0];
        var rg = ringColor[1];
        var rb = ringColor[2];
        var lw = 0.8 + z * 1.9;

        // 2a. Zero-shadowBlur soft glow underlay ring
        ctx.strokeStyle = 'rgba(' + rr + ',' + rg + ',' + rb + ',' + (ringAlpha * 0.11).toFixed(4) + ')';
        ctx.lineWidth = lw * 3.4;
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, TWO_PI);
        ctx.stroke();

        // 2b. Crisp primary concentric data ring
        ctx.strokeStyle = 'rgba(' + rr + ',' + rg + ',' + rb + ',' + (ringAlpha * 0.28).toFixed(4) + ')';
        ctx.lineWidth = lw;
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, TWO_PI);
        ctx.stroke();

        // 2c. Secondary glowing dashed track orbiting slightly outside the main ring
        if (rObj.hasDashed && hasLineDash) {
          var dashR = radius * 1.045;
          var dashLen = Math.max(3, radius * 0.045);
          var gapLen = Math.max(5, radius * 0.075);
          var dashRot = rObj.rotOffset + elapsedSec * rObj.dashRotSpeed;
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(dashRot);
          ctx.setLineDash([dashLen, gapLen]);
          ctx.strokeStyle = 'rgba(' + EVOLVE_ICE[0] + ',' + EVOLVE_ICE[1] + ',' + EVOLVE_ICE[2] + ',' + (ringAlpha * 0.20).toFixed(4) + ')';
          ctx.lineWidth = Math.max(0.7, lw * 0.65);
          ctx.beginPath();
          ctx.arc(0, 0, dashR, 0, TWO_PI);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();
        }

        // 2d. Classic rotating segmented highlight arcs
        var arcRot = rObj.rotOffset + elapsedSec * rObj.rotSpeed;
        ctx.strokeStyle = 'rgba(' + EVOLVE_WHITE[0] + ',' + EVOLVE_WHITE[1] + ',' + EVOLVE_WHITE[2] + ',' + (ringAlpha * 0.42).toFixed(4) + ')';
        ctx.lineWidth = lw * 1.45;
        for (var s = 0; s < rObj.segments.length; s++) {
          var seg = rObj.segments[s];
          ctx.beginPath();
          ctx.arc(cx, cy, radius, arcRot + seg.start, arcRot + seg.start + seg.span);
          ctx.stroke();
        }

        // 2e. Digital calibration tick blocks around the ring perimeter
        if (rObj.hasTicks && radius > 34) {
          var tickCount = rObj.tickCount;
          var tickInner = radius - (2.0 + z * 5.0);
          var tickOuter = radius + (2.5 + z * 6.5);
          ctx.strokeStyle = 'rgba(' + EVOLVE_ICE[0] + ',' + EVOLVE_ICE[1] + ',' + EVOLVE_ICE[2] + ',' + (ringAlpha * 0.34).toFixed(4) + ')';
          ctx.lineWidth = 0.8 + z * 1.2;
          ctx.beginPath();
          for (var tk = 0; tk < tickCount; tk++) {
            var ta = arcRot + (tk / tickCount) * TWO_PI;
            var tc = Math.cos(ta);
            var ts = Math.sin(ta);
            ctx.moveTo(cx + tc * tickInner, cy + ts * tickInner);
            ctx.lineTo(cx + tc * tickOuter, cy + ts * tickOuter);
          }
          ctx.stroke();
        }
      }

      // ------------------------------------------------------------------
      // Layer 3: Radial Rushing 0/1 Binary Matrix Streams (28 perspective rays)
      // ------------------------------------------------------------------
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      var lastFontSize = -1;

      for (i = 0; i < streams.length; i++) {
        var st = streams[i];
        var flipEpoch = Math.floor(elapsedSec * st.flipRate);

        for (var c = 0; c < CHARS_PER_STREAM; c++) {
          var u = (st.phaseOffset + c / CHARS_PER_STREAM + elapsedSec * st.speed) % 1.0;
          var dist = maxR * Math.pow(u, 2.15);
          if (dist < minDim * 0.08) continue;

          // Keep central hero card zone gentle, bloom brightly in mid-ring, fade gracefully at edges
          var innerSoft = smoothstep(cardGuardInner * 0.75, cardGuardOuter * 1.05, dist);
          var outerFade = 1.0 - smoothstep(0.76, 1.0, u);
          var charAlpha = (0.06 + 0.30 * innerSoft) * outerFade * st.alphaBoost;
          if (charAlpha <= 0.012) continue;

          var fontSize = Math.round(8 + u * 13);
          if (fontSize !== lastFontSize) {
            ctx.font = '600 ' + fontSize + 'px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
            lastFontSize = fontSize;
          }

          var px = cx + st.cos * dist;
          var py = cy + st.sin * dist;
          var ch = binaryGlyph(i, c, flipEpoch);

          // Leading glyphs glow crisp ice-white; trailing glyphs glow classic Digimon cyan
          var isLead = st.brightTip && (c === 0 || c === 3);
          var cr = isLead ? EVOLVE_WHITE[0] : EVOLVE_ICE[0];
          var cg = isLead ? EVOLVE_WHITE[1] : EVOLVE_ICE[1];
          var cb = isLead ? EVOLVE_WHITE[2] : EVOLVE_ICE[2];

          ctx.fillStyle = 'rgba(' + cr + ',' + cg + ',' + cb + ',' + clamp(charAlpha, 0, 0.44).toFixed(4) + ')';
          ctx.fillText(ch, px, py);
        }
      }

      // ------------------------------------------------------------------
      // Layer 4: Wireframe Digital Data Cubes Streaking Outward (22 bits)
      // ------------------------------------------------------------------
      for (i = 0; i < dataBits.length; i++) {
        var bit = dataBits[i];
        var bz = bit.z;
        var bDist = maxR * Math.pow(bz, 2.20);
        if (bDist < minDim * 0.10) continue;

        var bCenterFade = 0.25 + 0.75 * smoothstep(cardGuardInner, cardGuardOuter, bDist);
        var bEnter = smoothstep(0.05, 0.20, bz);
        var bExit = 1.0 - smoothstep(0.84, 1.0, bz);
        var bAlpha = bEnter * bExit * bCenterFade;
        if (bAlpha <= 0.015) continue;

        var size = 2.6 + bit.baseSize * Math.pow(bz, 1.35);
        var half = size * 0.5;
        var bx = cx + bit.cos * bDist;
        var by = cy + bit.sin * bDist;

        var dr = bit.accentTint ? softAccR : EVOLVE_ICE[0];
        var dg = bit.accentTint ? softAccG : EVOLVE_ICE[1];
        var db = bit.accentTint ? softAccB : EVOLVE_ICE[2];

        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(bit.rotation);

        // Zero-shadowBlur subtle luminous outer frame
        var haloHalf = half * 1.42;
        ctx.fillStyle = 'rgba(' + EVOLVE_MID[0] + ',' + EVOLVE_MID[1] + ',' + EVOLVE_MID[2] + ',' + (bAlpha * 0.09).toFixed(4) + ')';
        ctx.fillRect(-haloHalf, -haloHalf, haloHalf * 2, haloHalf * 2);

        if (!bit.hollow) {
          ctx.fillStyle = 'rgba(' + dr + ',' + dg + ',' + db + ',' + (bAlpha * 0.14).toFixed(4) + ')';
          ctx.fillRect(-half, -half, size, size);
        }

        ctx.lineWidth = 0.85 + bz * 0.75;
        ctx.strokeStyle = 'rgba(' + dr + ',' + dg + ',' + db + ',' + (bAlpha * 0.44).toFixed(4) + ')';
        ctx.strokeRect(-half, -half, size, size);

        if (bit.innerBox && size > 6.5) {
          var innerHalf = half * 0.46;
          ctx.lineWidth = 0.7;
          ctx.strokeStyle = 'rgba(' + EVOLVE_WHITE[0] + ',' + EVOLVE_WHITE[1] + ',' + EVOLVE_WHITE[2] + ',' + (bAlpha * 0.34).toFixed(4) + ')';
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
