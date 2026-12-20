(function (root) {
  'use strict';
  // Keep only small luminance planes. Always include the exact frame the
  // editor clicked, even when a long clip needs subsampling.
  function sampleFrames(from, to, seed) {
    if (!Number.isInteger(seed) || seed < from || seed >= to || to - from < 2)
      throw Error('跟随至少需要两帧，请检查当前片段。');
    const frames = new Set([seed]);
    const count = Math.min(239, to - from);
    for (let i = 0; i < count; i++)
      frames.add(from + Math.round(i * (to - from - 1) / (count - 1)));
    return [...frames].sort((a, b) => a - b);
  }

  const yieldTask = () => new Promise(resolve => setTimeout(resolve, 0));

  async function read(meta, frames, signal, progress) {
    const { video } = CueMP4.parse(await meta.file.arrayBuffer());
    signal.throwIfAborted();
    MovieLayer.verifySource(video, meta);
    const scale = Math.min(1, 320 / Math.max(meta.width, meta.height));
    const canvas = document.createElement('canvas');
    const width = canvas.width = Math.round(meta.width * scale);
    const height = canvas.height = Math.round(meta.height * scale);
    if (Math.min(width, height) < 24) throw Error('原片过窄，无法跟随。请使用手动关键帧。');
    const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
    const wanted = new Map(frames.map(i => [meta.times[i], i]));
    const planes = new Map();
    const samples = video.items;
    const first = meta.times[frames[0]], last = meta.times[frames.at(-1)];
    // Decode order can differ from display order. Include any required
    // references and start on a sync sample before the first requested GOP.
    let start = samples.findIndex(s => s.ts >= first && s.ts <= last);
    while (start > 0 && !samples[start].key) start--;
    const end = samples.findLastIndex(s => s.ts >= first && s.ts <= last);
    if (start < 0 || end < start) throw Error('无法定位当前句的画面。');
    let failure;
    const decoder = new VideoDecoder({
      error(e) { failure = e; },
      output(frame) {
        try {
          const idx = wanted.get(frame.timestamp);
          if (idx === undefined || signal.aborted || failure) return;
          ctx.drawImage(frame, 0, 0, width, height);
          const bytes = ctx.getImageData(0, 0, width, height).data;
          const plane = new Uint8Array(width * height);
          for (let i = 0; i < plane.length; i++) {
            const j = i * 4;
            plane[i] = (77 * bytes[j] + 150 * bytes[j + 1] + 29 * bytes[j + 2]) >> 8;
          }
          planes.set(idx, plane);
        } catch (e) {
          failure = e;
        } finally {
          frame.close();
        }
      },
    });
    function check() {
      signal.throwIfAborted();
      if (failure) throw failure;
    }
    function close() {
      if (decoder.state !== 'closed') decoder.close();
    }
    signal.addEventListener('abort', close, { once: true });
    try {
      const preferred = { ...video.decoder, hardwareAcceleration: 'prefer-software' };
      const supported = await VideoDecoder.isConfigSupported(preferred);
      check();
      decoder.configure(supported.supported ? preferred : video.decoder);
      for (let i = start; i <= end; i++) {
        check();
        const s = samples[i];
        decoder.decode(new EncodedVideoChunk({
          type: s.key ? 'key' : 'delta', timestamp: s.ts, data: s.data,
        }));
        if ((i - start) % 8 === 7 || decoder.decodeQueueSize > 8) {
          progress((i - start + 1) / (end - start + 1));
          const until = performance.now() + 30000;
          do {
            await yieldTask();
            check();
            if (performance.now() > until) throw Error('解码超时，请尝试更短的素材。');
          } while (decoder.decodeQueueSize > 8);
        }
      }
      await decoder.flush();
      check();
      if (planes.size !== frames.length) throw Error('部分画面未能读取，请更换起点或手动取景。');
      return { planes, width, height };
    } finally {
      signal.removeEventListener('abort', close);
      close();
    }
  }

  // Match against the original patch in *both* directions, without
  // learning from uncertain matches. Reject flat and ambiguous regions.
  function tracker(image, width, height, x, y, radius) {
    const offsets = [], contrast = [];
    const step = Math.max(1, Math.ceil(radius / 8));
    const fits = (x, y) => x >= radius && y >= radius && x + radius < width && y + radius < height;
    if (!fits(x, y)) throw Error('选框过于靠近边缘，请缩小选框或移动中心。');
    let sum = 0;
    for (let j = -radius; j <= radius; j += step) {
      for (let i = -radius; i <= radius; i += step) {
        offsets.push(j * width + i);
        const value = image[(y + j) * width + x + i];
        contrast.push(value);
        sum += value;
      }
    }
    const n = offsets.length, mean = sum / n;
    let energy = 0;
    for (let i = 0; i < n; i++) {
      contrast[i] -= mean;
      energy += contrast[i] * contrast[i];
    }
    if (energy < n * 10 * 10)
      throw Error('框内明暗变化太小。请点选带图案、边缘或明显纹理的位置。');

    function score(plane, cx, cy) {
      if (!fits(cx, cy)) return -1;
      let cross = 0, total = 0, squares = 0;
      const base = cy * width + cx;
      for (let j = 0; j < n; j++) {
        const p = plane[base + offsets[j]];
        cross += p * contrast[j];
        total += p;
        squares += p * p;
      }
      const power = squares - total * total / n;
      if (power < n * 36 || Math.abs(total / n - mean) > 65) return -1;
      return cross / Math.sqrt(energy * power);
    }
    const range = Math.min(26, Math.max(12, radius + 3));
    const matrix = new Float32Array((2 * range + 1) ** 2);
    return (plane, previous) => {
      const ox = Math.round(previous.x), oy = Math.round(previous.y);
      let best = -1, bx = 0, by = 0, k = 0;
      for (let j = -range; j <= range; j++) {
        for (let i = -range; i <= range; i++) {
          const quality = score(plane, ox + i, oy + j);
          matrix[k++] = quality;
          if (quality > best) { best = quality; bx = i; by = j; }
        }
      }
      if (best < 0.64 || Math.abs(bx) === range || Math.abs(by) === range) return null;
      k = 0;
      const separate = Math.max(4, radius * 0.65);
      for (let j = -range; j <= range; j++)
        for (let i = -range; i <= range; i++)
          if (matrix[k++] > best - 0.04 && (i - bx) ** 2 + (j - by) ** 2 > separate ** 2)
            return null;
      const px = ox + bx, py = oy + by;
      function refine(dx, dy) {
        const l = score(plane, px - dx, py - dy), r = score(plane, px + dx, py + dy);
        const d = 2 * (2 * best - l - r);
        return d > 1e-5 && l >= 0 && r >= 0 ? (r - l) / d : 0;
      }
      return { x: px + refine(1, 0), y: py + refine(0, 1) };
    };
  }

  // Greedily insert the largest display-time interpolation error first.
  // Retaining the seed makes it easy to refine the original target.
  function simplify(points, seed, mandatory = [seed]) {
    const keep = [...new Set([0, ...mandatory, points.length - 1])].sort((a, b) => a - b);
    while (keep.length < 24) {
      let error = 1.15, next = null;
      for (let j = 1; j < keep.length; j++) {
        const left = keep[j - 1], right = keep[j];
        const a = points[left], b = points[right];
        for (let i = left + 1; i < right; i++) {
          if (points[i].kind === 'estimated') continue;
          const p = points[i], t = (p.stamp - a.stamp) / (b.stamp - a.stamp);
          const delta = Math.abs(p.pan - (a.pan + (b.pan - a.pan) * t));
          if (delta > error) { error = delta; next = i; }
        }
      }
      if (next === null) break;
      keep.push(next);
      keep.sort((a, b) => a - b);
    }
    return { curve: 'linear', keys: keep.map(i => {
      const { frame, stamp, pan } = points[i];
      return { frame, stamp, pan };
    }) };
  }

  // Gaps are half-open runs of sampled frames. Only a run bounded on both
  // sides can be filled. Never extrapolate across a missing head or tail.
  function gaps(points) {
    const ranges = [];
    let i = 0;
    while (i < points.length) {
      if (points[i].kind !== 'missing') { i++; continue; }
      const from = i;
      while (i < points.length && points[i].kind === 'missing') i++;
      ranges.push({ from, to: i, bounded: from > 0 && i < points.length });
    }
    return ranges;
  }

  function suggestedIndex(gap) {
    const t = gap.bounded ? .5 : gap.from ? .75 : .25;
    return gap.from + Math.round((gap.to - gap.from - 1) * t);
  }

  function proposal(points, at) {
    const missing = gaps(points);
    const mandatory = new Set([0, points.length - 1]);
    const filled = [];
    for (const [i, p] of points.entries()) {
      if (p.kind === 'anchor') mandatory.add(i);
      if (p.kind !== 'estimated') continue;
      if (points[i - 1]?.kind !== 'estimated') {
        filled.push({ from: i, to: i + 1 });
        mandatory.add(i - 1);
      }
      filled.at(-1).to = i + 1;
      if (points[i + 1]?.kind !== 'estimated') mandatory.add(i + 1);
    }
    if (mandatory.size > 24) throw Error('必须保留的点超过 24 个，请减少补点或缩短片段。');
    let path = null;
    if (!missing.length) {
      path = simplify(points, at, [...mandatory]);
      const residual = Math.max(...points.map(p => Math.abs(
        p.pan - MovieReframe.positionAt(path, p.stamp),
      )));
      if (residual > 6) throw Error('这段移动太复杂，24 个点无法表达。请缩短选区后重试。');
    }
    return { points, path, at, missing, filled };
  }

  // A visual estimate is never used as an image template. Keep the evidence
  // from either side untouched. Interpolate the crop itself, in source time.
  function bridge(draft, index) {
    const gap = draft.missing.find(g => g.from <= index && index < g.to);
    if (!gap?.bounded) throw Error('请先在缺口另一侧补选目标。');
    const points = draft.points.slice();
    const a = points[gap.from - 1], b = points[gap.to];
    for (let i = gap.from; i < gap.to; i++) {
      const { frame, stamp } = points[i];
      const t = (stamp - a.stamp) / (b.stamp - a.stamp);
      points[i] = {
        frame, stamp, kind: 'estimated',
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        pan: a.pan + (b.pan - a.pan) * t,
      };
    }
    return proposal(points, index);
  }

  async function prepare({ meta, row, seed, signal, progress }) {
    const frames = sampleFrames(row.from, row.to, seed);
    const buffer = await read(meta, frames, signal, n => progress(n * .45));
    return { ...buffer, frames };
  }

  // A new anchor searches only its own gap. Nothing is committed until
  // both search directions complete, so cancellation preserves the draft.
  async function follow({ meta, layout, seed, point, size, signal, progress,
    buffer, draft, row }) {
    if (!layout?.axis) throw Error('请先选择需要裁切的画幅。');
    const { planes, width, height, frames } = buffer ??
      await prepare({ meta, row, seed, signal, progress });
    signal.throwIfAborted();
    const at = frames.indexOf(seed);
    const points = draft ? draft.points.slice() :
      frames.map(frame => ({ frame, stamp: meta.times[frame], kind: 'missing' }));
    if (points[at]?.kind !== 'missing') throw Error('请选择标有缺口的采样帧。');
    const x = Math.round(point.x * (width - 1)), y = Math.round(point.y * (height - 1));
    const radius = Math.max(3, Math.round(Math.min(width, height) * size / 200));
    const find = tracker(planes.get(seed), width, height, x, y, radius);
    function mark(i, hit, kind) {
      const x = hit.x / (width - 1), y = hit.y / (height - 1);
      const pan = MovieReframe.focus(meta, layout, layout.axis === 'x' ? x : y);
      points[i] = { ...points[i], kind, x, y, pan };
    }
    mark(at, { x, y }, 'anchor');
    let done = 1;
    const total = draft ? draft.missing.reduce((n,g) => n + g.to - g.from, 0) : frames.length;
    for (const step of [1, -1]) {
      let previous = { x, y };
      for (let i = at + step; points[i]?.kind === 'missing'; i += step) {
        signal.throwIfAborted();
        const hit = find(planes.get(frames[i]), previous);
        if (!hit) break;
        mark(i, hit, 'matched');
        previous = hit;
        if (++done % 5 === 0) {
          progress(.45 + .55 * done / total);
          await yieldTask();
        }
      }
    }
    signal.throwIfAborted();
    return proposal(points, at);
  }
  root.MovieFollow = {
    tracker, sampleFrames, simplify, prepare, follow, gaps, suggestedIndex, bridge, proposal,
  };
})(globalThis);
