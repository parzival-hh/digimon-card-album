/**
 * Digimon Holo Card — Pure Web Audio API Tactile Pack & Card SFX Engine
 * Zero external audio assets; procedurally synthesized foil tear, cardstock
 * slides, low-end playmat thump, and crystalline holographic chimes.
 *
 * Exposes: window.DIGIMON_SFX
 */
(function (global) {
  'use strict';

  var VERSION = '1.0.0';
  var STORAGE_KEY = 'digimon_sfx_muted';
  var MASTER_GAIN_LEVEL = 0.72;
  var EPS = 0.0001;
  var TEAR_THROTTLE_MS = 45;
  var HOVER_THROTTLE_MS = 55;

  var ctx = null;
  var masterGain = null;
  var compressor = null;
  var whiteNoiseBuffer = null;
  var foilCrackleBuffer = null;

  var muted = readStoredMute();
  var lastTearTime = -1e9;
  var lastHoverTime = -1e9;

  // ---------------------------------------------------------------------------
  // Internal Utilities
  // ---------------------------------------------------------------------------

  function nowMs() {
    if (typeof performance !== 'undefined' && performance && typeof performance.now === 'function') {
      return performance.now();
    }
    return Date.now();
  }

  function clamp(value, min, max) {
    if (typeof value !== 'number' || !isFinite(value)) {
      return min;
    }
    if (value < min) return min;
    if (value > max) return max;
    return value;
  }

  function randRange(min, max) {
    return min + Math.random() * (max - min);
  }

  function readStoredMute() {
    try {
      if (global && global.localStorage && typeof global.localStorage.getItem === 'function') {
        var raw = global.localStorage.getItem(STORAGE_KEY);
        return raw === 'true' || raw === '1';
      }
    } catch (_) {
      // Ignore storage errors (private mode / sandboxed iframe)
    }
    return false;
  }

  function writeStoredMute(flag) {
    try {
      if (global && global.localStorage && typeof global.localStorage.setItem === 'function') {
        global.localStorage.setItem(STORAGE_KEY, flag ? 'true' : 'false');
      }
    } catch (_) {
      // Ignore storage errors
    }
  }

  function getAudioContextCtor() {
    if (!global) return null;
    return global.AudioContext || global.webkitAudioContext || null;
  }

  function setParam(param, value, time) {
    if (!param) return;
    if (typeof param.setValueAtTime === 'function') {
      param.setValueAtTime(value, time);
    } else if ('value' in param) {
      param.value = value;
    }
  }

  function linearRamp(param, value, time) {
    if (!param) return;
    if (typeof param.linearRampToValueAtTime === 'function') {
      param.linearRampToValueAtTime(value, time);
    } else {
      setParam(param, value, time);
    }
  }

  function expRamp(param, value, time) {
    if (!param) return;
    var safeVal = value > EPS ? value : EPS;
    if (typeof param.exponentialRampToValueAtTime === 'function') {
      param.exponentialRampToValueAtTime(safeVal, time);
    } else {
      linearRamp(param, safeVal, time);
    }
  }

  function applyMasterGain(immediate) {
    if (!ctx || !masterGain || !masterGain.gain) return;
    var target = muted ? 0 : MASTER_GAIN_LEVEL;
    var t = ctx.currentTime || 0;
    try {
      if (typeof masterGain.gain.cancelScheduledValues === 'function') {
        masterGain.gain.cancelScheduledValues(t);
      }
      if (!immediate && typeof masterGain.gain.setTargetAtTime === 'function') {
        masterGain.gain.setTargetAtTime(target, t, 0.015);
      } else {
        setParam(masterGain.gain, target, t);
      }
    } catch (_) {
      try {
        masterGain.gain.value = target;
      } catch (__) {
        // Ignore
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Pre-generated Reusable Noise Buffers (Allocated Once per AudioContext)
  // ---------------------------------------------------------------------------

  function buildNoiseBuffers(audioCtx) {
    var sr = audioCtx.sampleRate || 44100;

    // 1) Smooth 1.8s white noise buffer for air whooshes & cardstock friction
    var whiteLen = Math.max(1, Math.floor(sr * 1.8));
    var wBuf = audioCtx.createBuffer(1, whiteLen, sr);
    if (wBuf && typeof wBuf.getChannelData === 'function') {
      var wData = wBuf.getChannelData(0);
      if (wData && wData.length) {
        for (var i = 0; i < wData.length; i++) {
          wData[i] = Math.random() * 2 - 1;
        }
      }
    }
    whiteNoiseBuffer = wBuf;

    // 2) Crisp 1.5s metallic foil crinkle buffer (differentiated noise + micro-fracture spikes)
    var foilLen = Math.max(1, Math.floor(sr * 1.5));
    var fBuf = audioCtx.createBuffer(1, foilLen, sr);
    if (fBuf && typeof fBuf.getChannelData === 'function') {
      var fData = fBuf.getChannelData(0);
      if (fData && fData.length) {
        var prev = 0;
        var crackEnv = 0;
        var decayCoeff = Math.exp(-1 / Math.max(1, sr * 0.0014));
        for (var j = 0; j < fData.length; j++) {
          var n = Math.random() * 2 - 1;
          // High-pass differentiation accentuates bright metallic shimmer
          var hp = n - 0.68 * prev;
          prev = n;

          // Sparse high-energy micro-fracture impulses simulate foil fiber snapping
          if (Math.random() < 0.0065) {
            crackEnv = Math.min(1.0, crackEnv + randRange(0.45, 0.95));
          } else {
            crackEnv *= decayCoeff;
          }

          var sample = hp * (0.34 + crackEnv * 0.72);
          if (sample > 1) sample = 1;
          else if (sample < -1) sample = -1;
          fData[j] = sample;
        }
      }
    }
    foilCrackleBuffer = fBuf;
  }

  function ensureContext() {
    if (ctx && ctx.state !== 'closed') {
      return ctx;
    }
    var Ctor = getAudioContextCtor();
    if (!Ctor) return null;

    try {
      ctx = new Ctor();
      masterGain = ctx.createGain();

      if (typeof ctx.createDynamicsCompressor === 'function') {
        compressor = ctx.createDynamicsCompressor();
        var t = ctx.currentTime || 0;
        setParam(compressor.threshold, -14, t);
        setParam(compressor.knee, 18, t);
        setParam(compressor.ratio, 4, t);
        setParam(compressor.attack, 0.004, t);
        setParam(compressor.release, 0.16, t);
        masterGain.connect(compressor);
        compressor.connect(ctx.destination);
      } else {
        compressor = null;
        masterGain.connect(ctx.destination);
      }

      applyMasterGain(true);
      buildNoiseBuffers(ctx);
      return ctx;
    } catch (_) {
      ctx = null;
      masterGain = null;
      compressor = null;
      whiteNoiseBuffer = null;
      foilCrackleBuffer = null;
      return null;
    }
  }

  function resumeIfSuspended(audioCtx) {
    if (!audioCtx) return;
    if (audioCtx.state === 'suspended' && typeof audioCtx.resume === 'function') {
      try {
        var p = audioCtx.resume();
        if (p && typeof p.catch === 'function') {
          p.catch(function () {});
        }
      } catch (_) {
        // Ignore autoplay restriction errors
      }
    }
  }

  function preparePlayback() {
    if (muted) return null;
    var audioCtx = ensureContext();
    if (!audioCtx) return null;
    resumeIfSuspended(audioCtx);
    return audioCtx;
  }

  // ---------------------------------------------------------------------------
  // Synthesis Building Blocks (Anti-Click Envelopes & Filtered Sources)
  // ---------------------------------------------------------------------------

  function scheduleEnvelope(gainNode, startTime, attack, peak, decay, hold) {
    var g = gainNode.gain;
    var h = hold || 0;
    var peakSafe = peak > EPS ? peak : EPS;
    var atk = Math.max(0.001, attack);
    var dec = Math.max(0.005, decay);

    setParam(g, EPS, startTime);
    linearRamp(g, peakSafe, startTime + atk);
    if (h > 0) {
      setParam(g, peakSafe, startTime + atk + h);
    }
    var endTime = startTime + atk + h + dec;
    expRamp(g, EPS, endTime);
    setParam(g, 0, endTime + 0.008);
    return endTime + 0.015;
  }

  function createFilter(audioCtx, type, freq, q, startTime) {
    var f = audioCtx.createBiquadFilter();
    f.type = type;
    setParam(f.frequency, freq, startTime);
    if (typeof q === 'number' && f.Q) {
      setParam(f.Q, q, startTime);
    }
    return f;
  }

  function bindAutoDisconnect(sourceNode, nodes) {
    if (!sourceNode) return;
    try {
      sourceNode.onended = function () {
        for (var i = 0; i < nodes.length; i++) {
          try {
            if (nodes[i] && typeof nodes[i].disconnect === 'function') {
              nodes[i].disconnect();
            }
          } catch (_) {
            // Ignore cleanup errors
          }
        }
      };
    } catch (_) {
      // Ignore if mock source doesn't support onended
    }
  }

  function playNoiseBurst(audioCtx, opts) {
    var buf = opts.buffer || whiteNoiseBuffer;
    if (!buf) return;

    var startTime = opts.startTime;
    var attack = opts.attack != null ? opts.attack : 0.004;
    var hold = opts.hold || 0;
    var decay = opts.decay != null ? opts.decay : 0.06;
    var peak = opts.gain != null ? opts.gain : 0.15;

    var src = audioCtx.createBufferSource();
    src.buffer = buf;

    var nodes = [src];
    var head = src;

    if (opts.highpass) {
      var hp = createFilter(audioCtx, 'highpass', opts.highpass, opts.hpQ || 0.707, startTime);
      head.connect(hp);
      head = hp;
      nodes.push(hp);
    }

    if (opts.filterType || opts.freq) {
      var fType = opts.filterType || 'bandpass';
      var fStart = opts.freq || 2000;
      var fQ = opts.q != null ? opts.q : 1.5;
      var filter = createFilter(audioCtx, fType, fStart, fQ, startTime);

      if (opts.freqMid != null && opts.freqEnd != null) {
        var midTime = startTime + (opts.midAt != null ? opts.midAt : (attack + decay) * 0.42);
        var sweepEnd = startTime + (opts.sweepDur != null ? opts.sweepDur : attack + hold + decay);
        expRamp(filter.frequency, opts.freqMid, midTime);
        expRamp(filter.frequency, opts.freqEnd, sweepEnd);
      } else if (opts.freqEnd != null) {
        var endAt = startTime + (opts.sweepDur != null ? opts.sweepDur : attack + hold + decay);
        expRamp(filter.frequency, opts.freqEnd, endAt);
      }

      head.connect(filter);
      head = filter;
      nodes.push(filter);
    }

    var gainNode = audioCtx.createGain();
    head.connect(gainNode);
    gainNode.connect(masterGain);
    nodes.push(gainNode);

    var stopTime = scheduleEnvelope(gainNode, startTime, attack, peak, decay, hold);
    var playDur = Math.max(0.02, stopTime - startTime + 0.02);
    var bufDur = typeof buf.duration === 'number' && buf.duration > 0 ? buf.duration : 1.5;
    var maxOffset = Math.max(0, bufDur - playDur - 0.02);
    var offset = maxOffset > 0 ? Math.random() * maxOffset : 0;

    bindAutoDisconnect(src, nodes);
    src.start(startTime, offset, playDur);
    if (typeof src.stop === 'function') {
      src.stop(stopTime + 0.01);
    }
  }

  function playTone(audioCtx, opts) {
    var startTime = opts.startTime;
    var attack = opts.attack != null ? opts.attack : 0.005;
    var hold = opts.hold || 0;
    var decay = opts.decay != null ? opts.decay : 0.2;
    var peak = opts.gain != null ? opts.gain : 0.1;

    var osc = audioCtx.createOscillator();
    osc.type = opts.type || 'sine';
    setParam(osc.frequency, opts.freq, startTime);

    if (opts.freqMid != null && opts.freqEnd != null) {
      var midTime = startTime + (opts.midAt != null ? opts.midAt : (attack + decay) * 0.4);
      var sweepEnd = startTime + (opts.sweepDur != null ? opts.sweepDur : attack + hold + decay);
      expRamp(osc.frequency, opts.freqMid, midTime);
      expRamp(osc.frequency, opts.freqEnd, sweepEnd);
    } else if (opts.freqEnd != null) {
      var endAt = startTime + (opts.sweepDur != null ? opts.sweepDur : attack + hold + decay);
      expRamp(osc.frequency, opts.freqEnd, endAt);
    }

    var nodes = [osc];
    var head = osc;

    if (opts.lowpass) {
      var lp = createFilter(audioCtx, 'lowpass', opts.lowpass, 0.707, startTime);
      head.connect(lp);
      head = lp;
      nodes.push(lp);
    }

    var gainNode = audioCtx.createGain();
    head.connect(gainNode);
    gainNode.connect(masterGain);
    nodes.push(gainNode);

    var stopTime = scheduleEnvelope(gainNode, startTime, attack, peak, decay, hold);
    bindAutoDisconnect(osc, nodes);
    osc.start(startTime);
    osc.stop(stopTime + 0.01);
  }

  function playCrystalChime(audioCtx, freq, startTime, gain, decay, useTriangleHarmonic) {
    // Pure luminous fundamental
    playTone(audioCtx, {
      type: 'sine',
      freq: freq,
      startTime: startTime,
      attack: 0.005,
      decay: decay,
      gain: gain,
    });

    // Delicate glassy upper partial (detuned slightly for organic shimmer)
    playTone(audioCtx, {
      type: useTriangleHarmonic ? 'triangle' : 'sine',
      freq: freq * 2.003,
      lowpass: 5400,
      startTime: startTime + 0.002,
      attack: 0.004,
      decay: decay * 0.42,
      gain: gain * (useTriangleHarmonic ? 0.17 : 0.2),
    });
  }

  // ---------------------------------------------------------------------------
  // Public SFX Methods
  // ---------------------------------------------------------------------------

  function unlock() {
    var audioCtx = ensureContext();
    if (!audioCtx) return false;
    resumeIfSuspended(audioCtx);
    return true;
  }

  function isMuted() {
    return muted;
  }

  function setMuted(flag) {
    muted = Boolean(flag);
    writeStoredMute(muted);
    applyMasterGain(false);
    return muted;
  }

  function toggleMute() {
    return setMuted(!muted);
  }

  /**
   * Real-time aluminum foil tear grain while dragging the pack tear strip.
   * Built-in ~45ms throttle; ratio in [0, 1] brightens and tightens the foil rip.
   */
  function playTearDrag(ratio) {
    if (muted) return;
    var now = nowMs();
    if (now - lastTearTime < TEAR_THROTTLE_MS) return;
    lastTearTime = now;

    var audioCtx = preparePlayback();
    if (!audioCtx) return;

    try {
      var r = typeof ratio === 'number' && isFinite(ratio) ? clamp(ratio, 0, 1) : 0.5;
      var t = audioCtx.currentTime || 0;

      // Primary foil crackle grain (2200Hz ~ 5200Hz narrow metallic band)
      var baseFreq = clamp(2450 + r * 2250 + randRange(-240, 260), 2200, 5200);
      var hpFreq = 2200 + r * 900;
      playNoiseBurst(audioCtx, {
        buffer: foilCrackleBuffer,
        startTime: t,
        highpass: hpFreq,
        filterType: 'bandpass',
        freq: baseFreq,
        freqEnd: clamp(baseFreq * randRange(1.04, 1.18), 2200, 5200),
        q: 2.3 + r * 1.4,
        attack: 0.0025,
        decay: randRange(0.028, 0.044),
        gain: (0.2 + r * 0.15) * randRange(0.82, 1.16),
      });

      // Staggered micro-crinkle echo for unmistakable "ka-chi ka-chi" foil texture
      var microDelay = randRange(0.013, 0.021);
      var highFreq = clamp(3200 + r * 1800 + randRange(-220, 220), 2400, 5200);
      playNoiseBurst(audioCtx, {
        buffer: whiteNoiseBuffer,
        startTime: t + microDelay,
        highpass: 2400,
        filterType: 'bandpass',
        freq: highFreq,
        q: 3.4 + r * 1.1,
        attack: 0.002,
        decay: randRange(0.018, 0.032),
        gain: (0.1 + r * 0.09) * randRange(0.76, 1.15),
      });

      // Subtle foil film body tension
      playNoiseBurst(audioCtx, {
        buffer: whiteNoiseBuffer,
        startTime: t,
        filterType: 'bandpass',
        freq: 1250 + r * 550,
        q: 1.6,
        attack: 0.003,
        decay: 0.034,
        gain: 0.045 + r * 0.025,
      });
    } catch (_) {
      // Fail silently
    }
  }

  /**
   * Pack completely torn open: crisp foil burst + pressurized air rush +
   * dreamy digital-crystal Major 9th chord arpeggio.
   */
  function playPackOpen() {
    var audioCtx = preparePlayback();
    if (!audioCtx) return;

    try {
      var t = audioCtx.currentTime || 0;

      // 1. Crisp aluminum foil tear burst
      playNoiseBurst(audioCtx, {
        buffer: foilCrackleBuffer,
        startTime: t,
        highpass: 2200,
        filterType: 'bandpass',
        freq: 2650,
        freqEnd: 5200,
        q: 1.85,
        attack: 0.003,
        hold: 0.018,
        decay: 0.145,
        gain: 0.36,
      });

      // Extra high snap crackle right after tear release
      playNoiseBurst(audioCtx, {
        buffer: foilCrackleBuffer,
        startTime: t + 0.02,
        highpass: 2800,
        filterType: 'bandpass',
        freq: 4500,
        q: 2.8,
        attack: 0.002,
        decay: 0.072,
        gain: 0.24,
      });

      // 2. Pressurized air rush out of sealed foil pouch
      playNoiseBurst(audioCtx, {
        buffer: whiteNoiseBuffer,
        startTime: t + 0.012,
        filterType: 'bandpass',
        freq: 360,
        freqMid: 1850,
        freqEnd: 520,
        midAt: 0.075,
        sweepDur: 0.26,
        q: 1.15,
        attack: 0.018,
        decay: 0.24,
        gain: 0.23,
      });

      // Soft seal-pop low breath
      playTone(audioCtx, {
        type: 'sine',
        freq: 132,
        freqEnd: 52,
        sweepDur: 0.105,
        startTime: t + 0.008,
        attack: 0.005,
        decay: 0.115,
        gain: 0.17,
      });

      // 3. Dreamy digital crystal Cmaj9 arpeggio (C5 - E5 - G5 - B5 - D6 - G6)
      var notes = [523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98];
      var arpStart = t + 0.055;
      for (var i = 0; i < notes.length; i++) {
        var noteTime = arpStart + i * 0.044;
        var noteGain = 0.088 - i * 0.0055;
        var noteDecay = 0.68 + i * 0.055;
        playCrystalChime(audioCtx, notes[i], noteTime, noteGain, noteDecay, true);
      }

      // Floating high crystal sparkle tail (C7)
      playTone(audioCtx, {
        type: 'sine',
        freq: 2093.0,
        startTime: arpStart + notes.length * 0.044 + 0.015,
        attack: 0.01,
        decay: 0.88,
        gain: 0.038,
      });
    } catch (_) {
      // Fail silently
    }
  }

  /**
   * Soft, crisp cardstock flick when hovering the stacked card deck.
   * Built-in ~55ms debounce/throttle so rapid hovering stays gentle.
   */
  function playDeckHover() {
    if (muted) return;
    var now = nowMs();
    if (now - lastHoverTime < HOVER_THROTTLE_MS) return;
    lastHoverTime = now;

    var audioCtx = preparePlayback();
    if (!audioCtx) return;

    try {
      var t = audioCtx.currentTime || 0;
      var pitchVar = randRange(0.93, 1.07);

      // Soft cardstock edge riffle
      playNoiseBurst(audioCtx, {
        buffer: whiteNoiseBuffer,
        startTime: t,
        filterType: 'bandpass',
        freq: 2050 * pitchVar,
        freqEnd: 2650 * pitchVar,
        q: 2.3,
        attack: 0.002,
        decay: 0.026,
        gain: 0.105,
      });

      // Delicate tactile paper tap body
      playTone(audioCtx, {
        type: 'sine',
        freq: 470 * pitchVar,
        freqEnd: 225 * pitchVar,
        sweepDur: 0.022,
        startTime: t,
        attack: 0.002,
        decay: 0.024,
        gain: 0.04,
      });
    } catch (_) {
      // Fail silently
    }
  }

  /**
   * Drawing a card out of the deck: tactile cardstock slide friction +
   * agile ascending air-slice swoosh.
   */
  function playCardDraw() {
    var audioCtx = preparePlayback();
    if (!audioCtx) return;

    try {
      var t = audioCtx.currentTime || 0;

      // 1. Mid-high smooth cardstock slide friction off the stack
      playNoiseBurst(audioCtx, {
        buffer: whiteNoiseBuffer,
        startTime: t,
        filterType: 'bandpass',
        freq: 980,
        freqEnd: 2450,
        sweepDur: 0.115,
        q: 1.85,
        attack: 0.008,
        decay: 0.115,
        gain: 0.185,
      });

      // 2. Agile rising whoosh as the card flies out
      playNoiseBurst(audioCtx, {
        buffer: whiteNoiseBuffer,
        startTime: t + 0.028,
        filterType: 'bandpass',
        freq: 540,
        freqMid: 3100,
        freqEnd: 1380,
        midAt: 0.082,
        sweepDur: 0.185,
        q: 1.4,
        attack: 0.024,
        decay: 0.17,
        gain: 0.155,
      });

      // 3. Subtle airy upward shimmer glide for TCG card-lift finesse
      playTone(audioCtx, {
        type: 'triangle',
        freq: 392.0,
        freqEnd: 783.99,
        lowpass: 2100,
        sweepDur: 0.135,
        startTime: t + 0.02,
        attack: 0.015,
        decay: 0.13,
        gain: 0.042,
      });
    } catch (_) {
      // Fail silently
    }
  }

  /**
   * Card landing on the main 2.5D pop-out stage:
   * Grounded soft low thump (90Hz -> 42Hz) + sparkling C6-E6-G6-B6-D7 chimes.
   */
  function playCardLand() {
    var audioCtx = preparePlayback();
    if (!audioCtx) return;

    try {
      var t = audioCtx.currentTime || 0;

      // 1. Grounded soft low-end thump (90Hz -> 42Hz)
      playTone(audioCtx, {
        type: 'sine',
        freq: 90,
        freqEnd: 42,
        sweepDur: 0.088,
        startTime: t,
        attack: 0.004,
        decay: 0.145,
        gain: 0.35,
      });

      // Subtle warm low-mid weight
      playTone(audioCtx, {
        type: 'triangle',
        freq: 135,
        freqEnd: 54,
        lowpass: 190,
        sweepDur: 0.055,
        startTime: t,
        attack: 0.003,
        decay: 0.075,
        gain: 0.095,
      });

      // 2. Crisp playmat tactile contact
      playNoiseBurst(audioCtx, {
        buffer: whiteNoiseBuffer,
        startTime: t,
        filterType: 'bandpass',
        freq: 1480,
        freqEnd: 920,
        q: 1.7,
        attack: 0.002,
        decay: 0.032,
        gain: 0.13,
      });

      // 3. Sparkling holographic chime chord: C6 - E6 - G6 - B6 - D7
      var sparkleNotes = [1046.5, 1318.51, 1567.98, 1975.53, 2349.32];
      var offsets = [0.012, 0.044, 0.078, 0.114, 0.152];
      var gains = [0.076, 0.072, 0.068, 0.062, 0.055];
      var decays = [0.62, 0.68, 0.74, 0.80, 0.88];

      for (var i = 0; i < sparkleNotes.length; i++) {
        playCrystalChime(
          audioCtx,
          sparkleNotes[i],
          t + offsets[i],
          gains[i],
          decays[i],
          false
        );
      }
    } catch (_) {
      // Fail silently
    }
  }

  /**
   * Tucking the card gently back into the deck.
   */
  function playCardReturn() {
    var audioCtx = preparePlayback();
    if (!audioCtx) return;

    try {
      var t = audioCtx.currentTime || 0;

      // 1. Soft reverse air & cardstock slide
      playNoiseBurst(audioCtx, {
        buffer: whiteNoiseBuffer,
        startTime: t,
        filterType: 'bandpass',
        freq: 2150,
        freqEnd: 740,
        sweepDur: 0.14,
        q: 1.6,
        attack: 0.01,
        decay: 0.135,
        gain: 0.145,
      });

      // 2. Gentle downward tonal glide
      playTone(audioCtx, {
        type: 'sine',
        freq: 610,
        freqEnd: 305,
        sweepDur: 0.125,
        startTime: t + 0.008,
        attack: 0.012,
        decay: 0.118,
        gain: 0.044,
      });

      // 3. Soft tuck settle into stack
      playTone(audioCtx, {
        type: 'sine',
        freq: 122,
        freqEnd: 68,
        sweepDur: 0.045,
        startTime: t + 0.095,
        attack: 0.004,
        decay: 0.055,
        gain: 0.085,
      });

      playNoiseBurst(audioCtx, {
        buffer: whiteNoiseBuffer,
        startTime: t + 0.095,
        filterType: 'bandpass',
        freq: 1580,
        q: 2.0,
        attack: 0.003,
        decay: 0.024,
        gain: 0.055,
      });
    } catch (_) {
      // Fail silently
    }
  }

  /**
   * Crisp tactile flip when turning the card to view its back.
   */
  function playCardFlip() {
    var audioCtx = preparePlayback();
    if (!audioCtx) return;

    try {
      var t = audioCtx.currentTime || 0;

      // 1. Quick card rotation air flick
      playNoiseBurst(audioCtx, {
        buffer: whiteNoiseBuffer,
        startTime: t,
        filterType: 'bandpass',
        freq: 1180,
        freqMid: 3350,
        freqEnd: 1480,
        midAt: 0.036,
        sweepDur: 0.092,
        q: 1.8,
        attack: 0.005,
        decay: 0.088,
        gain: 0.165,
      });

      // 2. Mid-turn cardstock snap
      playNoiseBurst(audioCtx, {
        buffer: foilCrackleBuffer,
        startTime: t + 0.022,
        filterType: 'bandpass',
        freq: 2750,
        q: 2.4,
        attack: 0.002,
        decay: 0.032,
        gain: 0.17,
      });

      // 3. Subtle elastic flick tone
      playTone(audioCtx, {
        type: 'triangle',
        freq: 440,
        freqMid: 720,
        freqEnd: 345,
        midAt: 0.025,
        sweepDur: 0.065,
        lowpass: 1850,
        startTime: t + 0.016,
        attack: 0.004,
        decay: 0.062,
        gain: 0.04,
      });
    } catch (_) {
      // Fail silently
    }
  }

  // ---------------------------------------------------------------------------
  // Export Global API
  // ---------------------------------------------------------------------------

  var DIGIMON_SFX = {
    version: VERSION,
    unlock: unlock,
    isMuted: isMuted,
    setMuted: setMuted,
    toggleMute: toggleMute,
    playTearDrag: playTearDrag,
    playPackOpen: playPackOpen,
    playDeckHover: playDeckHover,
    playCardDraw: playCardDraw,
    playCardLand: playCardLand,
    playCardReturn: playCardReturn,
    playCardFlip: playCardFlip,
  };

  if (global) {
    global.DIGIMON_SFX = DIGIMON_SFX;
  }
})(typeof window !== 'undefined' ? window : globalThis);
