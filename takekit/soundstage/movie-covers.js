(function (root) {
  'use strict';
  const S = CoverSeries,
    P = CoverPress;
  const framing = P.sizes.map(() => ({ zoom: 1, x: 0, y: 0, contain: true }));
  const segments =
    typeof Intl.Segmenter === 'function'
      ? new Intl.Segmenter('zh', { granularity: 'grapheme' })
      : null;
  const count = (n) => Math.ceil(n / S.maxRows);
  function short(s, limit) {
    if (s.length <= limit) return s;
    let out = '';
    for (const { segment } of segments?.segment(s) ?? Array.from(s, (segment) => ({ segment }))) {
      if (out.length + segment.length >= limit) break;
      out += segment;
    }
    return out.trimEnd() + '…';
  }
  function headline(text) {
    const title =
      text
        .replace(/\\n/g, ' ')
        .replace(/[。！？!?]+$/u, '')
        .trim() ||
      text.replace(/\\n/g, ' ').trim() ||
      '…';
    // Keep short Chinese phrases balanced. Leave mixed scripts to CoverPress.
    if (/^[\p{Script=Han}，、]{6,12}$/u.test(title)) {
      const glyphs = Array.from(title);
      const pause = glyphs.findIndex((ch) => ch === '，' || ch === '、');
      if (pause >= 2 && pause <= glyphs.length - 3)
        return glyphs.slice(0, pause).join('') + '\n' + glyphs.slice(pause + 1).join('');
      if (pause === -1) {
        let mid = Math.floor(glyphs.length / 2);
        // Keep common Chinese complements attached to the preceding verb.
        if (glyphs[mid + 1] === '了' && mid > 2) mid--;
        glyphs.splice(mid, 0, '\n');
      }
      return glyphs.join('');
    }
    return short(title, 64);
  }
  function design(row, { ratio, theme, frames, copy }) {
    if (
      !Number.isInteger(ratio) ||
      !P.sizes[ratio] ||
      !Number.isInteger(theme) ||
      theme < -1 ||
      theme >= S.themes.length
    )
      throw Error('请选择封面画幅和配色。');
    const index = frames.get(row.number) ?? row.center;
    if (!Number.isInteger(index) || index < row.from || index >= row.to)
      throw Error('封面帧已超出片段范围，请重新取景。');
    const [first, ...rest] = row.cue.text
      .replace(/[\0\uFFFD]/g, ' ')
      .split(/\r?\n/)
      .map((s) => s.trim());
    const custom = copy?.get(row.number);
    const title = custom?.title
      .replace(/[\0\uFFFD]/g, ' ')
      .replace(/\\n/g, '\n')
      .trim();
    const sub = custom ? custom.sub.replace(/[\0\uFFFD\r\n]/g, ' ') : rest.join(' ');
    return {
      index,
      ratio,
      art: {
        title: title ? short(title, 64) : headline(first),
        tag: 'TRACK   /   ' + String(row.number).padStart(2, '0'),
        sub: short(sub.trim(), 48),
        theme: theme === -1 ? (row.number - 1) % S.themes.length : theme,
        image: row.id + '.jpg',
      },
    };
  }
  function draw(canvas, { art, ratio }, image) {
    P.draw(canvas, S.options({}, framing, art, ratio, image));
  }
  function seriesData(items, files) {
    const ratio = items[0].ratio;
    const table = ['主标题,上标,副标题,配色,配图'];
    for (const { art: a } of items) {
      table.push(
        [a.title.replace(/\n/g, '\\n'), a.tag, a.sub, S.themes[a.theme], a.image]
          .map((s) => '"' + s.replace(/"/g, '""') + '"')
          .join(','),
      );
    }
    const series = {
      text: table.join('\n'),
      format: 'csv',
      preview: ratio,
      ratios: [ratio],
      files,
    };
    const state = {
      title: '系列封面',
      sub: '',
      tag: '',
      theme: items[0].art.theme,
      guides: false,
      ratio,
      crops: framing.map((c) => ({ ...c, zoom: 100 })),
    };
    return [null, null, { state, series, file: null }];
  }
  // Snapshot before the lyric layer is composited. Only JPEG blobs survive the
  // decoder callbacks. The exact same JPEG is used for the PNG and the project.
  function still(source) {
    const c = document.createElement('canvas');
    const scale = Math.min(1, 1600 / Math.max(source.width, source.height));
    c.width = Math.max(1, Math.round(source.width * scale));
    c.height = Math.max(1, Math.round(source.height * scale));
    const ctx = c.getContext('2d', { alpha: false, willReadFrequently: true });
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, c.width, c.height);
    const snapshot = new Promise((resolve) => c.toBlob(resolve, 'image/jpeg', 0.94));
    c.width = c.height = 1;
    return snapshot;
  }
  function prepare(meta, rows, settings) {
    const plans = rows.map((row) => design(row, settings));
    const byTime = new Map(plans.map((p) => [meta.times[p.index] / 1000, p]));
    function capture(ctx, ms) {
      const p = byTime.get(ms);
      if (!p) return;
      p.still = still(ctx.canvas);
      byTime.delete(ms);
    }
    async function finish(signal, progress) {
      signal.throwIfAborted();
      if (byTime.size) throw Error('缺少所选封面帧，已停止打包。');
      const files = [],
        info = [];
      const canvas = document.createElement('canvas');
      canvas.getContext('2d', { willReadFrequently: true });
      let bytes = 0;
      try {
        for (let offset = 0; offset < plans.length; offset += S.maxRows) {
          const group = plans.slice(offset, offset + S.maxRows);
          const number = String(1 + offset / S.maxRows).padStart(2, '0');
          const project =
            plans.length > S.maxRows ? 'covers-' + number + '.takekit' : 'covers.takekit';
          const images = [];
          for (const p of group) {
            signal.throwIfAborted();
            progress(info.length + 1, plans.length, 0);
            const jpeg = await p.still;
            if (!jpeg || jpeg.type !== 'image/jpeg') throw Error('封面取帧失败，请重试。');
            const file = new File([jpeg], p.art.image, { type: jpeg.type });
            images.push(file);
            const image = await createImageBitmap(file);
            try {
              signal.throwIfAborted();
              draw(canvas, p, image);
            } finally {
              image.close();
            }
            const png = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
            if (!png) throw Error('封面绘制失败，请重试。');
            if ((bytes += png.size) > S.byteLimit)
              throw Error('封面合计超过 256 MiB，请减少勾选的句子后重试。');
            const name = 'covers/' + rows[info.length].id + '.png';
            files.push({ name, blob: png });
            info.push({
              png: name,
              project,
              row: images.length,
              frame: p.index + 1,
              sourceUs: meta.times[p.index],
              width: canvas.width,
              height: canvas.height,
              theme: S.themes[p.art.theme],
            });
          }
          signal.throwIfAborted();
          const parts = TakeProject.prepare('系列封面 ' + number, 2, seriesData(group, images));
          files.push({ name: project, blob: await CoverArchive.zip(parts, { signal }) });
        }
        return { files, info };
      } finally {
        canvas.width = canvas.height = 1;
      }
    }
    return { capture, finish };
  }
  root.MovieCovers = { design, prepare, draw, count, seriesData };
})(globalThis);
