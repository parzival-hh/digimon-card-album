/**
 * Digimon Holo Card — WebGL Texture VRAM Optimizer & Staggered Upload Scheduler
 *
 * 解决 6 张卡 × 5 层原始 2K（1664×2496）纹理直接 texImage2D 占用约 500MB 未压缩显存、
 * 以及 30 张图同时 onload 挤爆主线程与 GPU 导致首帧切卡卡顿的问题。
 *
 * Exposes:
 *   window.DIGIMON_TEX_OPT = {
 *     version: '1.0.0',
 *     defaultMaxDim: 1280,
 *     prepareUploadSource(img, maxDim),
 *     createUploadScheduler(isPausedFn)
 *   }
 */
(function (global) {
  'use strict';

  var VERSION = '1.0.0';
  var DEFAULT_MAX_DIM = 1280;

  // 单一复用的离屏 Canvas 与 2D 上下文，避免每次上传创建新 Canvas 制造 GC 压力
  var sharedCanvas = null;
  var sharedCtx = null;

  function resolveDocument() {
    if (global && global.document) {
      return global.document;
    }
    if (typeof document !== 'undefined' && document) {
      return document;
    }
    return null;
  }

  function getSharedCanvasAndCtx() {
    if (sharedCanvas && sharedCtx) {
      return { canvas: sharedCanvas, ctx: sharedCtx };
    }
    var doc = resolveDocument();
    if (!doc || typeof doc.createElement !== 'function') {
      return null;
    }
    var canvas = doc.createElement('canvas');
    if (!canvas || typeof canvas.getContext !== 'function') {
      return null;
    }
    var ctx = canvas.getContext('2d');
    if (!ctx) {
      return null;
    }
    sharedCanvas = canvas;
    sharedCtx = ctx;
    return { canvas: sharedCanvas, ctx: sharedCtx };
  }

  /**
   * 将超大图（如 1664×2496）通过单一复用的离屏 Canvas 高质量缩放到最大边 <= maxDim（默认 1280），
   * 返回可直接传给 gl.texImage2D 的 Canvas 或原 Image（若原图已 <= maxDim 或处于无 DOM 环境则直接返回原图）。
   *
   * @param {HTMLImageElement|HTMLCanvasElement|ImageBitmap|Object} img 原始图片源
   * @param {number} [maxDim=1280] 允许的最大边长（像素）
   * @returns {HTMLCanvasElement|*} 可直接用于 gl.texImage2D 的纹理源
   */
  function prepareUploadSource(img, maxDim) {
    if (!img) {
      return img;
    }

    var limit = (typeof maxDim === 'number' && isFinite(maxDim) && maxDim > 0)
      ? Math.floor(maxDim)
      : DEFAULT_MAX_DIM;

    var srcW = (typeof img.naturalWidth === 'number')
      ? img.naturalWidth
      : (typeof img.width === 'number' ? img.width : 0);
    var srcH = (typeof img.naturalHeight === 'number')
      ? img.naturalHeight
      : (typeof img.height === 'number' ? img.height : 0);

    // 尺寸无效或未超过最大边限制：直接返回原图
    if (srcW <= 0 || srcH <= 0 || (srcW <= limit && srcH <= limit)) {
      return img;
    }

    var shared = getSharedCanvasAndCtx();
    if (!shared) {
      // 无 DOM / Canvas 环境兜底：直接返回原图
      return img;
    }

    var targetW;
    var targetH;
    if (srcW >= srcH) {
      targetW = limit;
      targetH = Math.max(1, Math.round(srcH * (limit / srcW)));
    } else {
      targetH = limit;
      targetW = Math.max(1, Math.round(srcW * (limit / srcH)));
    }

    var canvas = shared.canvas;
    var ctx = shared.ctx;

    if (canvas.width !== targetW) {
      canvas.width = targetW;
    }
    if (canvas.height !== targetH) {
      canvas.height = targetH;
    }

    // 清理透明通道，防止复用 Canvas 出现上一张纹理的残影
    ctx.clearRect(0, 0, targetW, targetH);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, targetW, targetH);

    return canvas;
  }

  function resolveRAF() {
    if (global && typeof global.requestAnimationFrame === 'function') {
      return global.requestAnimationFrame.bind(global);
    }
    if (typeof requestAnimationFrame === 'function') {
      return requestAnimationFrame;
    }
    return null;
  }

  function resolveCancelRAF() {
    if (global && typeof global.cancelAnimationFrame === 'function') {
      return global.cancelAnimationFrame.bind(global);
    }
    if (typeof cancelAnimationFrame === 'function') {
      return cancelAnimationFrame;
    }
    return null;
  }

  /**
   * 错峰上传队列调度器：
   * 通过 requestAnimationFrame 每帧最多执行 1 个上传任务，避免多张纹理同时 onload 挤爆主线程与 GPU；
   * 支持传入 isPausedFn() 回调，在卡片飞行/切卡动画期间自动让路跳过，动画结束后立即恢复。
   *
   * @param {Function} [isPausedFn] 返回 true 表示当前帧需要暂停上传让路
   * @returns {{ enqueue: Function, pending: Function, clear: Function }}
   */
  function createUploadScheduler(isPausedFn) {
    var queue = [];
    var scheduled = false;
    var frameHandle = null;
    var usedTimeout = false;

    function cancelScheduled() {
      if (!scheduled) {
        return;
      }
      scheduled = false;
      var handle = frameHandle;
      frameHandle = null;
      if (handle === null || handle === undefined) {
        return;
      }
      if (usedTimeout) {
        if (typeof clearTimeout === 'function') {
          clearTimeout(handle);
        }
      } else {
        var caf = resolveCancelRAF();
        if (caf) {
          caf(handle);
        }
      }
      usedTimeout = false;
    }

    function scheduleNextFrame() {
      if (scheduled || queue.length === 0) {
        return;
      }
      scheduled = true;
      var raf = resolveRAF();
      if (raf) {
        usedTimeout = false;
        frameHandle = raf(tick);
      } else {
        usedTimeout = true;
        frameHandle = setTimeout(tick, 16);
      }
    }

    function tick() {
      scheduled = false;
      frameHandle = null;
      usedTimeout = false;

      if (queue.length === 0) {
        return;
      }

      var paused = false;
      if (typeof isPausedFn === 'function') {
        try {
          paused = Boolean(isPausedFn());
        } catch (err) {
          paused = false;
        }
      }

      if (paused) {
        // 动画飞行期间让路：本帧不上传，下一帧继续检查
        scheduleNextFrame();
        return;
      }

      var task = queue.shift();
      if (typeof task === 'function') {
        try {
          task();
        } catch (err) {
          if (typeof console !== 'undefined' && typeof console.error === 'function') {
            console.error('[DIGIMON_TEX_OPT] texture upload task error:', err);
          }
        }
      }

      if (queue.length > 0) {
        scheduleNextFrame();
      }
    }

    function enqueue(fn, priority) {
      if (typeof fn !== 'function') {
        return;
      }
      if (priority === true) {
        queue.unshift(fn);
      } else {
        queue.push(fn);
      }
      scheduleNextFrame();
    }

    function pending() {
      return queue.length;
    }

    function clear() {
      queue.length = 0;
      cancelScheduled();
    }

    return {
      enqueue: enqueue,
      pending: pending,
      clear: clear
    };
  }

  global.DIGIMON_TEX_OPT = {
    version: VERSION,
    defaultMaxDim: DEFAULT_MAX_DIM,
    prepareUploadSource: prepareUploadSource,
    createUploadScheduler: createUploadScheduler
  };
})(typeof window !== 'undefined' ? window : globalThis);
