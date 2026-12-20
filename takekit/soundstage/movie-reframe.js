(function (root) {
  'use strict';
  // Keep the source's long edge where possible. 16:9 and 9:16 need
  // multiples of 32 so both dimensions are even for 4:2:0 encoding.
  function dimensions(source, aspect) {
    const edge = Math.min(1920, Math.max(source.width, source.height));
    const unit = Math.max(1, Math.floor(edge / 32));
    if (aspect === '1:1') {
      const side = Math.min(1080, Math.floor(edge / 2) * 2);
      return { width: side, height: side };
    }
    if (aspect === '9:16') return { width: 18 * unit, height: 32 * unit };
    if (aspect === '16:9') return { width: 32 * unit, height: 18 * unit };
    throw Error('短片画幅无效。');
  }
  // Pan measures the fraction of the discarded span on the left or top.
  function geometry(source, target, pan = 50) {
    if (!Number.isInteger(pan) || pan < 0 || pan > 100) throw Error('取景位置无效。');
    return windowAt(source, target, pan);
  }
  // Key positions are whole percentages. Keep the interpolated position
  // fractional right up to drawImage, even on small or slow moves.
  function windowAt(source, target, pan) {
    if (!Number.isFinite(pan) || pan < 0 || pan > 100) throw Error('取景位置无效。');
    const { width: w, height: h } = source,
      { width: W, height: H } = target;
    const wide = w * H > W * h,
      match = w * H === W * h;
    const sw = wide ? (h * W) / H : w,
      sh = wide ? h : (w * H) / W;
    const fw = wide ? W : (w * H) / h,
      fh = wide ? (h * W) / w : H;
    return {
      axis: match ? null : wide ? 'x' : 'y',
      crop: [((w - sw) * pan) / 100, ((h - sh) * pan) / 100, sw, sh],
      fit: [(W - fw) / 2, (H - fh) / 2, fw, fh],
    };
  }
  function create(meta, { aspect, mode }) {
    const size = dimensions(meta, aspect),
      { width: W, height: H } = size;
    const base = geometry(meta, size);
    if (!['fit', 'crop'].includes(mode)) throw Error('请选择有效的取景方式。');
    // Blur a small, overscanned copy of the same picture. The full-resolution
    // foreground is never filtered. Reuse two small surfaces for the batch.
    let mini, soft;
    function background(ctx, image) {
      if (!mini) {
        const surface = () => {
          const c = document.createElement('canvas');
          c.width = Math.round((180 * W) / Math.max(W, H));
          c.height = Math.round((180 * H) / Math.max(W, H));
          return c.getContext('2d', { alpha: false, willReadFrequently: true });
        };
        mini = surface();
        soft = surface();
        soft.filter = 'blur(7px)';
      }
      const { width: w, height: h } = mini.canvas;
      mini.drawImage(image, ...base.crop, 0, 0, w, h);
      soft.drawImage(mini.canvas, -18, -18, w + 36, h + 36);
      ctx.drawImage(soft.canvas, 0, 0, W, H);
      ctx.fillStyle = 'rgba(7,12,23,.36)';
      ctx.fillRect(0, 0, W, H);
    }
    function paint(ctx, image, pan = 50) {
      ctx.save();
      try {
        if (!base.axis) ctx.drawImage(image, 0, 0, W, H);
        else if (mode === 'crop') {
          const { crop } = windowAt(meta, size, pan);
          ctx.drawImage(image, ...crop, 0, 0, W, H);
        } else {
          background(ctx, image);
          ctx.drawImage(image, ...base.fit);
        }
      } finally {
        ctx.restore();
      }
    }
    return { ...size, axis: base.axis, paint };
  }
  function focus(meta, size, fraction) {
    const { axis, crop } = geometry(meta, size);
    if (!axis) return 50;
    const visible = axis === 'x' ? crop[2] / meta.width : crop[3] / meta.height;
    return Math.max(0, Math.min(100, Math.round(((fraction - visible / 2) / (1 - visible)) * 100)));
  }
  // Timestamps are the original presentation times in microseconds.
  // Hold the first/last value outside the path, including any padding.
  function positionAt(motion, stamp, fallback = 50) {
    if (!motion) return fallback;
    const { keys, curve } = motion;
    if (stamp <= keys[0].stamp) return keys[0].pan;
    for (let i = 1; i < keys.length; i++) {
      const a = keys[i - 1], b = keys[i];
      if (stamp > b.stamp) continue;
      const t = (stamp - a.stamp) / (b.stamp - a.stamp);
      const fraction = curve === 'smooth' ? t * t * (3 - 2 * t) : t;
      return a.pan + (b.pan - a.pan) * fraction;
    }
    return keys[keys.length - 1].pan;
  }
  function putKey(motion, point) {
    const keys = (motion?.keys ?? []).filter((k) => k.frame !== point.frame);
    if (keys.length >= 24) throw Error('每句最多 24 个关键帧。请先移除一个再添加。');
    keys.push(point);
    keys.sort((a, b) => a.frame - b.frame);
    return { curve: motion?.curve ?? 'smooth', keys };
  }
  root.MovieReframe = { dimensions, geometry, create, focus, windowAt, positionAt, putKey };
})(globalThis);
