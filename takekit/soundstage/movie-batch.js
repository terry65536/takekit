(function (root) {
  'use strict';
  const M = MovieLayer;
  // Assign each gap once, independent of the current checkbox selection. In
  // particular, deselecting one line must never put its words into another.
  function plan(meta, timing, padding = 0) {
    if (![0, 2, 5].includes(padding)) throw Error('请选择有效的留白帧数。');
    const { ranges, cues } = timing,
      left = meta.trim?.from ?? 0,
      right = meta.trim?.to ?? meta.times.length;
    return ranges.map((r, i) => {
      const lo = i ? Math.floor((ranges[i - 1].to + r.from) / 2) : left;
      const hi = ranges[i + 1] ? Math.floor((r.to + ranges[i + 1].from) / 2) : right;
      const from = Math.max(lo, r.from - padding),
        to = Math.min(hi, r.to + padding);
      const duration = M.elapsed(meta, from, to);
      const cue = {
        start: M.elapsed(meta, from, r.from),
        end: M.elapsed(meta, from, r.to),
        text: cues[i].text,
      };
      const id = 'line-' + String(r.number).padStart(3, '0');
      return {
        number: r.number,
        id,
        from,
        to,
        duration,
        cue,
        painted: r.to - r.from,
        center: Math.floor((r.from + r.to - 1) / 2),
        video: 'video/' + id + '.mp4',
        subtitle: 'subtitles/' + id + '.srt',
      };
    });
  }
  function resume(meta, timing, batch) {
    const rows = plan(meta, timing, batch.pad);
    const mismatch = () => {
      throw Error('批量工程与原片帧时间或歌词范围不符，请检查原文件。');
    };
    if (
      !rows.length ||
      rows.length !== batch.rows.length ||
      meta.times[batch.cursor] !== batch.stamp
    )
      mismatch();
    for (const [i, row] of rows.entries()) {
      const saved = batch.rows[i];
      if (
        saved.number !== row.number ||
        saved.motion?.keys.some((k) => k.stamp !== meta.times[k.frame]) ||
        saved.motion?.estimates?.some(e =>
          e.startUs !== meta.times[e.from] || e.endUs !== meta.times[e.to]) ||
        saved.from !== row.from ||
        saved.to !== row.to ||
        (saved.frame !== null && meta.times[saved.frame] !== saved.stamp) ||
        (row.number === batch.focus &&
          batch.covers &&
          (batch.output?.showCover ?? true) &&
          batch.cursor !== (saved.frame ?? row.center))
      )
        mismatch();
    }
    // Validate every saved reference before replacing any open editor.
    if(batch.baselines) MovieBaseline.validate(meta,rows,
      new Map(batch.rows.map(r=>[r.number,r.motion])),batch.baselines);
    return rows;
  }
  function prepare(rows) {
    if (!rows.length) throw Error('请至少选择一句歌词。');
    return rows.map((row) => M.subtitle({ cues: [row.cue], length: row.duration }));
  }
  function collect(meta, rows, results, subtitles, burn, covers, output) {
    if (covers && covers.info.length !== rows.length) throw Error('封面和片段数量不一致。');
    if (rows.length !== results.length || rows.length !== subtitles.length || !rows.length)
      throw Error('片段数量不符，已停止打包。');
    const files = [];
    const clips = rows.map((row, i) => {
      const { number, from, to, video, subtitle, duration, painted, cue } = row;
      const result = results[i];
      if (
        result.painted !== painted ||
        result.frames !== to - from ||
        result.duration !== duration ||
        result.hasAudio !== meta.hasAudio ||
        !result.blob?.size
      )
        throw Error('第 ' + number + ' 句的帧数、时长或音轨与预览不一致，已停止打包。');
      files.push(
        { name: video, blob: result.blob },
        { name: subtitle, blob: new Blob([subtitles[i]], { type: 'text/plain;charset=utf-8' }) },
      );
      return {
        line: number,
        video,
        subtitle,
        firstFrame: from + 1,
        lastFrame: to,
        frames: to - from,
        sourceStartUs: meta.times[from],
        sourceEndUs: meta.times[to] ?? Math.round((meta.boundaries[to] * 1e6) / meta.scale),
        durationMs: duration,
        captionStartMs: cue.start,
        captionEndMs: cue.end,
        captionFrames: painted,
        text: cue.text,
        ...(output?.mode === 'crop' && (row.motion && MovieReframe.geometry(
          meta, MovieReframe.dimensions(meta, output.aspect),
        ).axis
          ? { motion: {
              curve: row.motion.curve,
              keys: row.motion.keys.map((k) => ({
                frame: k.frame - from + 1,
                timeUs: k.stamp - meta.times[from],
                pan: k.pan,
              })),
            } }
          : { pan: row.pan ?? 50 })),
        ...(covers && { cover: covers.info[i] }),
      };
    });
    if (covers) files.push(...covers.files);
    const manifest = {
      version: 1,
      width: meta.width,
      height: meta.height,
      ...(output && {
        ...MovieReframe.dimensions(meta, output.aspect),
        sourceWidth: meta.width,
        sourceHeight: meta.height,
        aspect: output.aspect,
        mode: output.mode,
        lyricPosition: output.position,
      }),
      hasAudio: meta.hasAudio,
      lyricsBurned: burn,
      clips,
    };
    files.push({
      name: 'clips.json',
      blob: new Blob([JSON.stringify(manifest, null, 2) + '\n'], { type: 'application/json' }),
    });
    return files;
  }
  async function exportZip({
    meta,
    rows,
    burn,
    signal,
    progress,
    draw,
    timing,
    covers,
    output,
    resizedLayer,
    reviewPage,
    comparison,
  }) {
    signal.throwIfAborted();
    const subtitles = prepare(rows);
    const job = covers && MovieCovers.prepare(meta, rows, covers);
    const layout = output && MovieReframe.create(meta, output);
    if(comparison && (!reviewPage || !layout?.axis || output.mode!=='crop' || covers ||
        rows.length!==1 || rows[0].motion!==comparison.path))
      throw Error('对照取景与当前镜头不匹配。');
    const twin=comparison && MovieRecheck.twin(layout,comparison.old,comparison.path);
    const results = await CueCompose.renderCuts({
      file: meta.file,
      target: twin ? twin.target : layout && {
        width: layout.width,
        height: layout.height,
        paint(dest, src, part, ms) {
          job?.capture(src, ms);
          const row = rows[part];
          const pan = MovieReframe.positionAt(row.motion, Math.round(ms * 1000), row.pan);
          layout.paint(dest, src.canvas, pan);
        },
      },
      trims: rows,
      signal,
      progress,
      layer(v) {
        M.verifySource(v, meta);
        const paint = burn
          ? layout
            ? resizedLayer(layout, output.position)
            : draw
          : (_, ms) => !!SoundLyrics.active(timing.track, ms);
        return (ctx, ms) => {
          if (!layout) job?.capture(ctx, ms);
          return twin && burn ? twin.caption(ctx, ms, paint) : paint(ctx, ms);
        };
      },
    });
    signal.throwIfAborted();
    const images = await job?.finish(signal, progress);
    signal.throwIfAborted();
    const files = collect(meta, rows, results, subtitles, burn, images, output);
    progress(null);
    if (reviewPage) return reviewPage(files,signal);
    const blob = await CoverArchive.zip(files, { signal });
    signal.throwIfAborted();
    return blob;
  }
  root.MovieBatch = { plan, resume, prepare, collect, exportZip };
})(globalThis);
