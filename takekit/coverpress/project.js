// Portable .takekit documents are a strict subset of ZIP (CoverArchive STORE).
// Only explicitly named, sequential parts are read. Nothing is extracted to disk.
(function (root) {
  'use strict';
  const MiB = 1048576,
    limits = [128, 256, 30],
    jsonMax = 16 * MiB,
    imageMax = 256 * MiB;
  const labels = ['声景音频', '对照音视频', '封面配图'];
  const role = ['sound', 'reference', 'cover'];
  const extensions = new Map(
    Object.entries({
      'audio/wav': 'wav',
      'audio/x-wav': 'wav',
      'audio/mpeg': 'mp3',
      'audio/ogg': 'ogg',
      'audio/aac': 'aac',
      'audio/flac': 'flac',
      'audio/mp4': 'm4a',
      'video/mp4': 'mp4',
      'video/webm': 'webm',
      'video/quicktime': 'mov',
      'image/png': 'png',
      'image/jpeg': 'jpg',
      'image/webp': 'webp',
    }),
  );
  function check(ok, msg = '工程数据无效或不完整。') {
    if (!ok) throw Error(msg);
  }
  function record(o, keys) {
    const props = keys.split(' ');
    check(
      o &&
        typeof o === 'object' &&
        !Array.isArray(o) &&
        Object.keys(o).length === props.length &&
        props.every((k) => Object.hasOwn(o, k)),
    );
  }
  function str(v, max, lines = false) {
    check(
      typeof v === 'string' && v.length <= max && !v.includes('\0') && (lines || !/[\r\n]/.test(v)),
    );
  }
  function fileName(v) {
    str(v, 512);
    check(v.trim() && !/[\/\\\u0000-\u001f]/.test(v) && !/^\.{1,2}$/.test(v), '素材文件名无效。');
  }
  function int(v, min, max) {
    check(Number.isSafeInteger(v) && v >= min && v <= max);
  }
  function bool(v) {
    check(typeof v === 'boolean');
  }
  function position(v) {
    check(Number.isFinite(v) && v >= 0 && v < 36000000);
  }
  function validateState(i, s, version) {
    if (i === 0) {
      record(
        s,
        'title artist theme gain still position resolution' +
          (version >= 2 ? ' aspect showTime' : '') +
          (version === 4 ? ' lyrics' : ''),
      );
      if (version >= 2) {
        check(['16:9', '9:16', '1:1'].includes(s.aspect), '不支持的声景画幅。');
        bool(s.showTime);
      }
      if (version === 4) {
        record(s.lyrics, 'raw enabled delay mode color');
        check(!!root.SoundLyrics, '请用联动工作台打开歌词工程。');
        root.SoundLyrics.compile(s.lyrics);
      }
      str(s.title, 42);
      str(s.artist, 64);
      int(s.gain, 10, 240);
      bool(s.still);
      position(s.position);
      check(['1920', '1280'].includes(s.resolution));
    } else if (i === 1) {
      record(s, 'filename cues rate position theme size y search only page');
      fileName(s.filename);
      check(
        Array.isArray(s.cues) && s.cues.length > 0 && s.cues.length <= 100000,
        '工程需包含 1 至 100000 条字幕。',
      );
      for (const c of s.cues) {
        record(c, 'start end text');
        // End <= start and overlaps may be the very issues the user is fixing.
        int(c.start, 0, 9999 * 3600000 - 1);
        int(c.end, 0, 9999 * 3600000 - 1);
        str(c.text, jsonMax, true);
        check(CueRuler.cleanText(c.text) === c.text);
      }
      int(s.rate, 4, 30);
      position(s.position);
      check(typeof s.size === 'number');
      int(s.size * 4, 12, 36);
      int(s.y, 7, 93);
      str(s.search, 4096);
      bool(s.only);
      int(s.page, 0, 99999);
    } else {
      record(s, 'title sub tag guides theme ratio crops');
      str(s.title, 64, true);
      str(s.sub, 48);
      str(s.tag, 40);
      bool(s.guides);
      int(s.ratio, 0, 4);
      check(Array.isArray(s.crops) && s.crops.length === 5);
      for (const c of s.crops) {
        record(c, 'zoom x y contain');
        int(c.zoom, 100, 300);
        int(c.x, -100, 100);
        int(c.y, -100, 100);
        bool(c.contain);
      }
    }
    int(s.theme, 0, 2);
  }
  function assetName(i, asset) {
    record(asset, 'name type');
    fileName(asset.name);
    str(asset.type, 96);
    const mime = asset.type;
    const audio = /^audio\/[a-z0-9+.-]+$/.test(mime),
      video = /^video\/[a-z0-9+.-]+$/.test(mime);
    const noType = mime === '' || mime === 'application/octet-stream';
    const allowed = [
      audio || (noType && /\.(wav|mp3|opus|ogg|flac|aac|m4a)$/i.test(asset.name)),
      audio ||
        video ||
        (noType && /\.(wav|mp3|opus|ogg|flac|aac|m4a|mp4|webm|m4v|mov)$/i.test(asset.name)),
      /^image\/(png|jpeg|webp)$/.test(mime),
    ];
    check(allowed[i], labels[i] + '的文件类型不受支持。');
    return role[i] + '.' + (extensions.get(mime) || 'bin');
  }
  function imagePart(i, asset) {
    const ext = assetName(2, asset).split('.')[1];
    return 'series-' + String(i + 1).padStart(2, '0') + '.' + ext;
  }
  // An unfinished series can lack pictures or have no selected outputs.
  // The table is the only source of truth for which originals may be embedded.
  function validateSeries(s) {
    record(s, 'text format preview ratios images');
    str(s.text, 262144, true);
    check(!s.text.includes('\r') && ['auto', 'lines', 'csv', 'tsv'].includes(s.format));
    int(s.preview, 0, 4);
    check(Array.isArray(s.ratios) && s.ratios.length <= 5);
    s.ratios.forEach((r, i) => {
      int(r, 0, 4);
      check(!i || r > s.ratios[i - 1], '系列导出画幅无效。');
    });
    const rows = CoverSeries.parse(s.text, s.format);
    check(Array.isArray(s.images) && s.images.length <= 30);
    const needed = new Set(rows.filter((r) => r.image).map((r) => CoverSeries.fileKey(r.image)));
    for (const a of s.images) {
      assetName(2, a);
      check(needed.delete(CoverSeries.fileKey(a.name)), '系列配图重复或未被清单引用。');
    }
    return { count: rows.length, missing: needed.size };
  }
  function describeSeries(series) {
    check(Array.isArray(series.files) && series.files.length <= 30);
    CoverSeries.addFiles(new Map(), series.files);
    const { text, format, preview, ratios, files } = series;
    const data = {
      text,
      format,
      preview,
      ratios,
      images: files.map(({ name, type }) => ({ name, type })),
    };
    const summary = validateSeries(data);
    const bytes = files.reduce((n, f) => n + f.size, 0);
    check(bytes <= imageMax, '系列配图合计超过 256 MiB，请分批保存。');
    return { ...summary, data, bytes };
  }
  async function checkImages(files) {
    for (const f of files) {
      try {
        const bitmap = await createImageBitmap(f);
        bitmap.close();
      } catch {
        throw Error('无法解码系列配图「' + f.name + '」，请检查原图。');
      }
    }
  }
  // Validate structure here. Soundstage checks every row against decoded
  // presentation timestamps and the rebuilt lyric timeline before committing.
  function validateKeys(path, row) {
    check(['linear', 'smooth'].includes(path.curve));
    check(Array.isArray(path.keys) && path.keys.length > 0 && path.keys.length <= 24);
    let next = row.from, stamp = 0;
    for (const k of path.keys) {
      record(k, 'frame stamp pan');
      int(k.frame, next, row.to - 1);
      int(k.stamp, stamp, 300001000);
      int(k.pan, 0, 100);
      next = k.frame + 1;
      stamp = k.stamp + 1;
    }
  }
  function validateBatch(b, m, version) {
    const reframe = version >= 8;
    let hasMotion = false, hasEstimates = false;
    record(b, 'pad burn covers ratio theme focus cursor stamp rows' + (reframe ? ' output' : '') + (version >= 11 ? ' baselines' : ''));
    if (reframe) {
      const o = b.output;
      record(o, 'aspect mode position showCover');
      const original = version >= 9 && o.aspect === 'source';
      check((original || ['9:16', '1:1', '16:9'].includes(o.aspect)) &&
        ['fit', 'crop'].includes(o.mode));
      if (original) check(o.showCover === b.covers);
      check([0, 18, 50, 84].includes(o.position));
      bool(o.showCover);
      check(!o.showCover || b.covers);
    }
    check([0, 2, 5].includes(b.pad));
    bool(b.burn);
    bool(b.covers);
    int(b.ratio, 0, 4);
    int(b.theme, -1, 2);
    int(b.focus, m.first + 1, m.last + 1);
    int(b.stamp, 0, 300001000);
    check(Array.isArray(b.rows) && b.rows.length && b.rows.length <= m.last - m.first + 1);
    let last = m.first,
      end = m.trim?.from ?? 0,
      found = false;
    for (const row of b.rows) {
      record(row, 'number from to selected frame stamp copy' +
        (reframe ? ' pan' : '') + (version >= 9 ? ' motion' : ''));
      if (reframe) int(row.pan, 0, 100);
      int(row.number, last + 1, m.last + 1);
      int(row.from, end, m.frames - 1);
      int(row.to, row.from + 1, m.trim?.to ?? m.frames);
      if (version >= 9 && row.motion !== null) {
        hasMotion = true;
        const path = row.motion;
        const flagged = version >= 10 && Object.hasOwn(path, 'estimates');
        record(path, flagged ? 'curve keys estimates' : 'curve keys');
        if (flagged) {
          hasEstimates = true;
          const spans = path.estimates;
          check(Array.isArray(spans) && spans.length >= 1 && spans.length <= 23);
          let first = row.from + 1, earliest = 1;
          for (const e of spans) {
            record(e, 'from to startUs endUs reviewedFor');
            int(e.from, first, row.to - 2);
            int(e.to, e.from + 1, row.to - 1);
            int(e.startUs, earliest, 300001000);
            int(e.endUs, e.startUs + 1, 300001000);
            check([null, '9:16', '16:9', '1:1'].includes(e.reviewedFor));
            first = e.to + 1;
            earliest = e.endUs + 1;
          }
        }
        validateKeys(path, row);
      }
      bool(row.selected);
      if (row.frame === null) check(row.stamp === null);
      else {
        int(row.frame, row.from, row.to - 1);
        int(row.stamp, 0, 300001000);
      }
      if (row.copy !== null) {
        record(row.copy, 'title sub');
        str(row.copy.title, 64);
        str(row.copy.sub, 48);
      }
      if (b.focus === row.number) {
        found = true;
        int(b.cursor, row.from, row.to - 1);
        if (b.covers && (!reframe || b.output.showCover) && row.frame !== null)
          check(b.cursor === row.frame && b.stamp === row.stamp);
      }
      last = row.number;
      end = row.to;
    }
    if (version >= 11) {
      const refs=b.baselines, rows=new Map(b.rows.map(r=>[r.number,r]));
      check(Array.isArray(refs) && refs.length>=1 && refs.length<=b.rows.length);
      let line=0;
      for(const ref of refs){
        record(ref,'line aspect anchor curve keys');
        int(ref.line,line+1,m.last+1);
        line=ref.line;
        const row=rows.get(line);
        check(row?.motion?.estimates && ['9:16','1:1','16:9'].includes(ref.aspect));
        int(ref.anchor,row.from+1,row.to);
        check(row.motion.estimates.some(e=>e.from<ref.anchor && ref.anchor<=e.to));
        validateKeys(ref,row);
      }
    }
    check(found && (version < 9 || hasMotion) && (version < 10 || hasEstimates));
  }
  // Movie drafts contain just the original video and editable settings.
  function validateMovie(doc) {
    const [tool, cues, cover] = doc.tools;
    check(doc.active === 0 && cues === null && cover === null && doc.series === null);
    record(tool, 'state asset');
    record(tool.asset, 'name type');
    fileName(tool.asset.name);
    check(/\.(mp4|m4v)$/i.test(tool.asset.name) && tool.asset.type === 'video/mp4');
    record(tool.state, doc.version >= 7 ? 'lyrics movie batch' : 'lyrics movie');
    const { lyrics, movie: m } = tool.state;
    record(lyrics, 'raw enabled delay mode color');
    check(lyrics.enabled === true && !!root.SoundLyrics);
    const track = root.SoundLyrics.compile(lyrics);
    record(
      m,
      'first last zero bilingual effect position aspect offset y size plate frame stamp frames width height' +
        (doc.version >= 6 ? ' trim' : ''),
    );
    int(m.first, 0, track.entries.length - 1);
    int(m.last, m.first, track.entries.length - 1);
    bool(m.zero);
    bool(m.bilingual);
    bool(m.plate);
    check(
      ['step', 'sweep', 'line'].includes(m.effect) &&
        ['top', 'middle', 'bottom'].includes(m.position),
    );
    check(['16:9', '9:16', '1:1'].includes(m.aspect));
    int(m.offset, -300000, 300000);
    int(m.y, 10, 90);
    int(m.size, 65, 140);
    check(m.size % 5 === 0);
    int(m.frames, 1, 40000);
    if (doc.version === 6 || (doc.version >= 7 && m.trim !== null)) {
      record(m.trim, 'from to');
      int(m.trim.from, 0, m.frames - 1);
      int(m.trim.to, m.trim.from + 1, m.frames);
    }
    int(m.frame, 0, m.frames - 1);
    int(m.stamp, 0, 300001000);
    int(m.width, 16, 1920);
    int(m.height, 16, 1920);
    check(!(m.width % 2 || m.height % 2) && m.width * m.height <= 2073600);
    if (doc.version >= 7) validateBatch(tool.state.batch, m, doc.version);
  }
  function validate(doc) {
    check(
      [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].includes(doc?.version),
      '工程版本不受支持，请使用对应版本的 TakeKit。',
    );
    const modern = doc.version >= 3;
    record(doc, 'version name active tools' + (modern ? ' series' : ''));
    str(doc.name, 64);
    check(doc.name.trim(), '请填写工程名称。');
    int(doc.active, 0, 2);
    check(
      Array.isArray(doc.tools) &&
        doc.tools.length === 3 &&
        doc.tools[doc.active] &&
        (doc.version === 3 ? doc.tools[2] : doc.tools[0]),
    );
    if (doc.version >= 5) return validateMovie(doc);
    if (modern && doc.series !== null) {
      check(!!doc.tools[2]);
      validateSeries(doc.series);
    }
    for (let i = 0; i < 3; i++) {
      const tool = doc.tools[i];
      if (tool === null) continue;
      record(tool, 'state asset');
      validateState(i, tool.state, doc.version);
      if (tool.asset !== null) assetName(i, tool.asset);
      else check(i !== 0 && (i !== 1 || tool.state.position === 0));
    }
  }
  function sizeCheck(i, size) {
    int(size, 1, 0xffffffff);
    check(size <= limits[i] * MiB, labels[i] + '超过 ' + limits[i] + ' MiB，请先缩小素材。');
  }
  function prepare(name, active, tools) {
    const series = tools[2]?.series;
    const version = Object.hasOwn(tools[0]?.state ?? {}, 'movie')
      ? Object.hasOwn(tools[0].state, 'batch')
        ? Object.hasOwn(tools[0].state.batch ?? {}, 'output')
          ? Array.isArray(tools[0].state.batch.rows) &&
            tools[0].state.batch.rows.some((row) => row?.motion)
            ? (Object.hasOwn(tools[0].state.batch,'baselines') ? 11 :
              tools[0].state.batch.rows.some(row => row?.motion?.estimates) ? 10 : 9)
            : 8
          : 7
        : Object.hasOwn(tools[0].state.movie ?? {}, 'trim')
          ? 6
          : 5
      : Object.hasOwn(tools[0]?.state ?? {}, 'lyrics')
        ? 4
        : series || !tools[0]
          ? 3
          : Object.hasOwn(tools[0].state ?? {}, 'aspect')
            ? 2
            : 1;
    const doc = {
      version,
      name,
      active,
      tools: tools.map(
        (t, i) =>
          t && {
            state:
              i === 0 && version >= 3 && version < 5
                ? { aspect: '16:9', showTime: true, ...t.state }
                : t.state,
            asset: t.file
              ? { name: t.file.name, type: version >= 5 ? 'video/mp4' : t.file.type }
              : null,
          },
      ),
    };
    if (version >= 3) doc.series = series ? describeSeries(series).data : null;
    validate(doc);
    const blob = new Blob([JSON.stringify(doc)], { type: 'application/json' });
    check(blob.size <= jsonMax, '工程文字数据超过 16 MiB，请拆分后保存。');
    const parts = [{ name: 'project.json', blob }];
    tools.forEach((t, i) => {
      if (!t?.file) return;
      sizeCheck(version >= 5 ? 1 : i, t.file.size);
      parts.push({
        name: version >= 5 ? 'movie.mp4' : assetName(i, doc.tools[i].asset),
        blob: t.file,
      });
    });
    series?.files.forEach((blob, i) =>
      parts.push({ name: imagePart(i, doc.series.images[i]), blob }),
    );
    return parts;
  }
  async function pack(name, active, tools) {
    return CoverArchive.zip(prepare(name, active, tools));
  }
  const decoder = new TextDecoder('utf-8', { fatal: true });
  async function unpack(file, { coverOnly = false, movieOnly = false } = {}) {
    const invalid = '工程包损坏或格式不匹配，请重新选择原始 .takekit 文件。';
    const expect = (ok) => check(ok, invalid);
    expect(
      file.size >= 22 &&
        file.size <= limits.reduce((a, b) => a + b) * MiB + jsonMax + imageMax + 8192,
    );
    async function view(pos, length) {
      expect(pos >= 0 && pos + length <= file.size);
      const data = new DataView(await file.slice(pos, pos + length).arrayBuffer());
      return { u16: (p) => data.getUint16(p, true), u32: (p) => data.getUint32(p, true) };
    }
    async function readName(start, len) {
      expect(len > 0 && len <= 32);
      return decoder.decode(await file.slice(start, start + len).arrayBuffer());
    }
    const end = await view(file.size - 22, 22);
    const count = end.u16(10),
      offset = end.u32(16);
    expect(
      end.u32(0) === 0x06054b50 &&
        end.u32(4) === 0 &&
        end.u16(8) === count &&
        count >= 1 &&
        count <= 34 &&
        offset + end.u32(12) === file.size - 22 &&
        end.u16(20) === 0,
    );
    let local = 0,
      central = offset,
      used = 0;
    async function part(name, i) {
      expect(used++ < count);
      const h = await view(local, 30),
        d = await view(central, 46);
      const n = h.u16(26),
        size = h.u32(18),
        crc = h.u32(14);
      expect(h.u32(0) === 0x04034b50 && d.u32(0) === 0x02014b50 && d.u32(42) === local);
      expect(
        h.u16(6) === 0x800 &&
          h.u16(8) === 0 &&
          h.u16(28) === 0 &&
          d.u16(8) === 0x800 &&
          d.u16(10) === 0 &&
          d.u32(30) === 0 &&
          d.u16(34) === 0,
      );
      expect(
        d.u32(16) === crc &&
          d.u16(28) === n &&
          size === h.u32(22) &&
          size === d.u32(20) &&
          size === d.u32(24) &&
          local + 30 + n + size <= offset,
      );
      if (i === -1) expect(size > 0 && size <= jsonMax);
      else sizeCheck(i, size);
      expect(
        (await readName(local + 30, n)) === name && (await readName(central + 46, n)) === name,
      );
      local += 30 + n;
      central += 46 + n;
      const blob = file.slice(local, local + size);
      local += size;
      check((await CoverArchive.checksum(blob)) === crc, '工程校验失败，' + name + ' 已损坏。');
      return blob;
    }
    const json = await part('project.json', -1);
    let doc;
    try {
      doc = JSON.parse(decoder.decode(await json.arrayBuffer()));
    } catch {
      throw Error(invalid);
    }
    if (movieOnly && ![5, 6, 7, 8, 9, 10, 11].includes(doc?.version))
      throw Error('此处仅打开歌词视频工程。其他工程请用工作台 studio.html 打开。');
    if (coverOnly && (doc?.tools?.[0] || doc?.tools?.[1]))
      throw Error('这是联动工程，请通过 studio.html 顶部的「打开工程」载入。');
    validate(doc);
    const tools = [];
    for (const [i, t] of doc.tools.entries()) {
      if (!t) {
        tools.push(null);
        continue;
      }
      let file = null;
      if (t.asset) {
        const data =
          doc.version >= 5 ? await part('movie.mp4', 1) : await part(assetName(i, t.asset), i);
        file = new File([data], t.asset.name, { type: t.asset.type });
      }
      tools.push({ state: t.state, file });
    }
    if (doc.series) {
      const { images, ...settings } = doc.series;
      const files = [];
      let bytes = 0;
      for (const [i, a] of images.entries()) {
        const data = await part(imagePart(i, a), 2);
        bytes += data.size;
        check(bytes <= imageMax, '系列配图合计超过 256 MiB。');
        files.push(new File([data], a.name, { type: a.type }));
      }
      tools[2].series = { ...settings, files };
      describeSeries(tools[2].series);
    }
    expect(used === count && local === offset && central === file.size - 22);
    return { name: doc.name, active: doc.active, tools };
  }
  root.TakeProject = { pack, unpack, prepare, describeSeries, checkImages };
})(globalThis);
