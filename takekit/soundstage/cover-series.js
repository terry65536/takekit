// Shared validation for pasted titles, spreadsheet cells and local series tables.
(function (root) {
  'use strict';
  const maxRows = 30,
    byteLimit = 256 * 1024 * 1024;
  const labels = ['16:9', '4:3', '3:4', '9:16', '1:1'];
  const columns = ['title', 'tag', 'sub', 'theme', 'image'];
  const headings = new Map([
    ['主标题', 'title'],
    ['标题', 'title'],
    ['上标', 'tag'],
    ['副标题', 'sub'],
    ['配色', 'theme'],
    ['配图', 'image'],
    ...columns.map((key) => [key, key]),
  ]);
  const themes = ['柠黄', '薄荷', '夜紫'];
  const sample = [
    '主标题,上标,副标题,配色,配图',
    '音乐变成\\n一幅画,TAKEKIT / 01,落日与频谱,柠黄,',
    '字幕总是\\n慢半拍,TAKEKIT / 02,校准片头与片尾,薄荷,',
    '一帧画面\\n五张封面,TAKEKIT / 03,每个尺寸单独取景,夜紫,',
    '关掉网页\\n接着做,TAKEKIT / 04,工程随身带,夜紫,',
    '一篇文稿\\n敲出字幕,TAKEKIT / 05,跟着声音打点,柠黄,',
    '一首歌\\n三种画幅,TAKEKIT / 06,横屏、竖屏与方形,薄荷,',
  ].join('\n');
  function problem(line, message) {
    throw Error('第 ' + line + ' 行，' + message);
  }
  // Keep physical line numbers even when a quoted field contains a newline.
  function table(raw, sep) {
    const rows = [];
    let at = 1,
      start = 1,
      cell = '',
      fields = [],
      quoted = false,
      afterQuote = false;
    function finish() {
      fields.push(cell.trim());
      cell = '';
      afterQuote = false;
      if (fields.length > 5) problem(start, '最多五列。如果标题有英文逗号，请用双引号包住该字段。');
    }
    for (let i = 0; i <= raw.length; i++) {
      const ch = raw[i];
      if (quoted) {
        if (ch === undefined) problem(start, '双引号没有闭合。');
        if (ch === '"') {
          if (raw[i + 1] === '"') {
            cell += '"';
            i++;
          } else {
            quoted = false;
            afterQuote = true;
          }
        } else {
          if (ch === '\n') at++;
          cell += ch;
        }
      } else if (ch === sep) {
        finish();
      } else if (ch === '\n' || ch === undefined) {
        finish();
        if (fields.length > 1 || fields[0]) rows.push({ line: start, fields });
        fields = [];
        start = ++at;
      } else if (afterQuote) {
        if (!/\s/.test(ch)) problem(at, '引号后有多余文字。');
      } else if (ch === '"') {
        if (cell.trim()) problem(at, '字段里的双引号请写成两个双引号。');
        quoted = true;
        cell = '';
      } else cell += ch;
    }
    return rows;
  }
  function fileKey(s) {
    return s.normalize('NFC').toLowerCase();
  }
  function checkFile(name) {
    return (
      name.length <= 255 && !/[/\\:\u0000-\u001f]/.test(name) && /\.(png|jpe?g|webp)$/i.test(name)
    );
  }
  function parse(input, kind = 'auto') {
    if (input.length > 262144) throw Error('清单过大，请拆分后导入。');
    if (/[\0\uFFFD]/.test(input)) throw Error('清单包含无效字符，请另存为 UTF-8。');
    const raw = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    if (!raw.trim()) throw Error('请粘贴标题，或点击「填入示例」。');
    if (kind === 'auto') {
      const first = raw.trimStart().split('\n', 1)[0];
      kind = first.includes('\t')
        ? 'tsv'
        : /^(?:"?(主标题|标题|上标|副标题|配色|配图|title|tag|sub|theme|image)"?)\s*,/i.test(first)
          ? 'csv'
          : 'lines';
    }
    if (!['csv', 'tsv', 'lines'].includes(kind)) throw Error('请选择清单格式。');
    const records =
      kind === 'lines'
        ? raw
            .split('\n')
            .map((s, i) => ({ line: i + 1, fields: [s.trim()] }))
            .filter((r) => r.fields[0])
        : table(raw, kind === 'tsv' ? '\t' : ',');
    if (!records.length) throw Error('请至少输入一个标题。');
    let keys = columns;
    const first = records[0];
    const named = first.fields.map((f) => headings.get(f.toLowerCase()));
    const hasHeader =
      kind !== 'lines' && (named.includes('title') || named.filter(Boolean).length >= 2);
    if (hasHeader) {
      if (named.includes(undefined))
        problem(first.line, '表头只支持主标题、上标、副标题、配色、配图。');
      if (new Set(named).size !== named.length) problem(first.line, '表头包含重复列。');
      if (!named.includes('title')) problem(first.line, '表头缺少主标题。');
      keys = named;
      records.shift();
    }
    if (!records.length) throw Error('表头之后至少需要一条文案。');
    if (records.length > maxRows) throw Error('一次最多制作 ' + maxRows + ' 期，请拆分清单。');
    return records.map(({ line, fields }) => {
      if (hasHeader && fields.length !== keys.length)
        problem(line, '表头有 ' + keys.length + ' 列，这里有 ' + fields.length + ' 列。');
      const item = { line };
      fields.forEach((value, i) => {
        item[keys[i]] = value;
      });
      item.title = (item.title ?? '').replace(/\\n/g, '\n').trim();
      if (!item.title) problem(line, '缺少主标题。');
      for (const [key, label, max] of [
        ['title', '主标题', 64],
        ['tag', '上标', 40],
        ['sub', '副标题', 48],
      ]) {
        if (item[key]?.length > max) problem(line, label + '超过 ' + max + ' 个字符。');
        if (key !== 'title' && item[key]?.includes('\n')) problem(line, label + '不能换行。');
      }
      if (item.theme) {
        const n = themes.indexOf(item.theme);
        if (n < 0) problem(line, '配色请填柠黄、薄荷或夜紫，也可以留空。');
        item.theme = n;
      } else delete item.theme;
      if (item.image && !checkFile(item.image))
        problem(line, '配图只填写 PNG、JPG 或 WebP 文件名，不要填路径。');
      return item;
    });
  }
  function addFiles(previous, files) {
    const next = new Map(previous);
    for (const f of files) {
      const key = fileKey(f.name);
      if (
        !checkFile(f.name) ||
        !/^image\/(png|jpeg|webp)$/.test(f.type) ||
        f.size > 30 * 1024 * 1024 ||
        !f.size
      )
        throw Error('请选择不超过 30 MiB 的 PNG、JPG 或 WebP。请检查 ' + f.name);
      if (next.has(key)) throw Error('配图重名，请先移除旧图或更名后再选。' + f.name);
      next.set(key, f);
    }
    if (next.size > maxRows) throw Error('最多同时选择 ' + maxRows + ' 张配图。');
    return next;
  }
  function missing(rows, pool) {
    return rows.filter((r) => r.image && !pool.has(fileKey(r.image)));
  }
  function snapshot(text, format, preview, ratios, pool) {
    const files = [];
    const used = new Set();
    for (const row of parse(text, format)) {
      if (!row.image) continue;
      const key = fileKey(row.image);
      if (pool.has(key) && !used.has(key)) {
        used.add(key);
        files.push(pool.get(key));
      }
    }
    return { text, format, preview, ratios, files };
  }
  function folder(r, index) {
    const clean = Array.from(
      r.title
        .normalize('NFC')
        .replace(/[\s.<>:"/\\|?*\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]+/g, '-'),
    )
      .slice(0, 40)
      .join('')
      .replace(/^-+|-+$/g, '');
    return String(index + 1).padStart(2, '0') + '-' + (clean || 'cover');
  }
  function options(base, crops, row, ratio, image) {
    return {
      ...base,
      ...crops[ratio],
      ratio,
      image,
      guides: false,
      title: row.title,
      tag: row.tag ?? base.tag,
      sub: row.sub ?? base.sub,
      theme: row.theme ?? base.theme,
    };
  }
  function checkPlan(rows, ratios) {
    if (!rows.length || rows.length > maxRows) throw Error('请检查清单数量。');
    if (!ratios.length) throw Error('至少选择一种导出画幅。');
    if (
      new Set(ratios).size !== ratios.length ||
      ratios.some((i) => !Number.isInteger(i) || !labels[i])
    )
      throw Error('画幅选择无效。');
    return rows.length * ratios.length;
  }
  root.CoverSeries = {
    maxRows,
    parse,
    addFiles,
    missing,
    snapshot,
    fileKey,
    folder,
    options,
    checkPlan,
    labels,
    sample,
    themes,
    byteLimit,
  };
})(globalThis);
