(function (root) {
  'use strict';
  const sizes = [
    [1920, 1080],
    [1600, 1200],
    [1080, 1440],
    [1080, 1920],
    [1080, 1080],
  ];
  const themes = [
    {
      bg: '#ffd752',
      ink: '#1c1b21',
      accent: '#ff543c',
      paper: '#fff9e9',
      dot: '#d5a936',
      shadow: '#cc9027',
    },
    {
      bg: '#a5f0d8',
      ink: '#112d33',
      accent: '#3c66ee',
      paper: '#f3ffeb',
      dot: '#68bfad',
      shadow: '#61a999',
    },
    {
      bg: '#292143',
      ink: '#fff7e8',
      accent: '#ff775a',
      paper: '#ffe591',
      dot: '#59487c',
      shadow: '#160f30',
    },
  ];
  const segmenter =
    typeof Intl.Segmenter === 'function'
      ? new Intl.Segmenter('zh', { granularity: 'grapheme' })
      : null;
  function lines(text, max, measure) {
    const result = [];
    for (const part of text.trim().split(/\n/)) {
      let row = '';
      for (const ch of segmenter
        ? Array.from(segmenter.segment(part), (x) => x.segment)
        : Array.from(part)) {
        if (row && measure(row + ch) > max) {
          if (row.trim()) result.push(row.trim());
          row = '';
        }
        row += ch;
      }
      if (row.trim()) result.push(row.trim());
    }
    return result;
  }
  // Fit each size independently, preserving deliberate line breaks.
  function fit(text, w, h, measure, max) {
    let best = { rows: [], size: 0 },
      score = -1;
    for (let size = max; size >= 4; size -= 2) {
      const rows = lines(text, w, (s) => measure(s, size));
      if (rows.length * size * 1.12 > h) continue;
      // Prefer a slightly smaller headline to leaving one character alone.
      const widths = rows.map((s) => measure(s, size));
      const balance = Math.min(...widths) / Math.max(1, ...widths);
      const value = size * (balance < 0.36 ? 0.6 : 1);
      if (value > score) {
        score = value;
        best = { rows, size };
      }
      if (size <= score) break;
    }
    return best;
  }
  function round(c, x, y, w, h, r, fill, stroke, width = 5) {
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    if (fill) {
      c.fillStyle = fill;
      c.fill();
    }
    if (stroke) {
      c.strokeStyle = stroke;
      c.lineWidth = width;
      c.stroke();
    }
  }
  function dot(c, x, y, r, fill, stroke, b = 4) {
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    if (fill) {
      c.fillStyle = fill;
      c.fill();
    }
    if (stroke) {
      c.strokeStyle = stroke;
      c.lineWidth = b;
      c.stroke();
    }
  }
  function shape(c, pts, fill, stroke, width = 5) {
    c.beginPath();
    for (const [x, y] of pts) c.lineTo(x, y);
    c.closePath();
    c.fillStyle = fill;
    c.fill();
    if (stroke) {
      c.strokeStyle = stroke;
      c.lineWidth = width;
      c.stroke();
    }
  }
  function sparkle(c, x, y, r, col) {
    c.save();
    c.translate(x, y);
    c.beginPath();
    c.moveTo(0, -r);
    for (let i = 0; i < 4; i++) {
      c.quadraticCurveTo(0, 0, r, 0);
      c.rotate(Math.PI / 2);
    }
    c.fillStyle = col;
    c.fill();
    c.restore();
  }
  function cassette(c, t) {
    const black = '#1b1a22',
      white = '#fff9e8';
    c.save();
    c.rotate(-0.205);
    c.translate(-320, -210);
    c.lineJoin = 'round';
    round(c, 10, 22, 640, 420, 39, black, black, 10);
    round(c, 0, 0, 640, 420, 39, white, black, 10);
    for (let i = 0; i < 4; i++) {
      const x = i % 2 ? 610 : 30,
        y = i < 2 ? 30 : 390;
      dot(c, x, y, 10, white, black, 3);
      round(c, x - 6, y - 2, 12, 4, 1, black);
      round(c, x - 2, y - 6, 4, 12, 1, black);
    }
    round(c, 52, 38, 536, 268, 20, t.accent, black, 7);
    round(c, 52, 38, 536, 86, [20, 20, 0, 0], white, black, 6);
    round(c, 72, 52, 56, 56, 10, black);
    c.fillStyle = white;
    c.font = '900 43px Arial';
    c.fillText('A', 84, 95);
    c.fillStyle = black;
    c.font = '900 italic 39px Arial';
    c.fillText('STEREO', 146, 97);
    for (let i = 0; i < 16; i++) round(c, 372 + i * 12, 64, 4 + (i % 3) * 1.5, 35, 0, black);
    for (let i = 0; i < 3; i++) round(c, 55, 189 + i * 17, 530, 9, 0, white);
    round(c, 119, 151, 402, 125, 62, black, white, 5);
    round(c, 256, 184, 128, 60, 9, '#92b5b1');
    for (let i = 0; i < 9; i++) round(c, 271 + i * 12, 185, 3, i % 4 ? 13 : 26, 0, black);
    for (const x of [188, 452]) {
      dot(c, x, 214, 49, white, black);
      dot(c, x, 214, 33, black);
      for (let j = 0; j < 6; j++) {
        c.save();
        c.translate(x, 214);
        c.rotate((j * Math.PI) / 3);
        round(c, -6, -35, 12, 16, 2, white);
        c.restore();
      }
    }
    shape(
      c,
      [
        [106, 419],
        [143, 333],
        [497, 333],
        [534, 419],
      ],
      '#ded9cb',
      black,
      6,
    );
    for (const x of [187, 453]) dot(c, x, 382, 14, black);
    for (const x of [242, 398]) round(c, x - 12, 374, 24, 20, 5, black);
    dot(c, 320, 362, 9, white, black, 3);
    c.restore();
  }
  function imageRect(i, w, h, zoom, x, y) {
    const scale = Math.max(w / i.width, h / i.height) * zoom;
    const dw = i.width * scale,
      dh = i.height * scale;
    return { left: ((w - dw) * (1 - x)) / 2, top: ((h - dh) * (1 - y)) / 2, w: dw, h: dh };
  }
  function geometry(ratio) {
    const [W, H] = sizes[ratio],
      u = Math.min(W, H) / 1080,
      w = W / u,
      h = H / u;
    const square = W === H,
      portrait = W <= H;
    const aw = square ? w * 0.61 : portrait ? w * 0.77 : w * 0.406,
      ah = square ? h * 0.363 : portrait ? h * 0.328 : h * 0.593;
    return { u, w, h, aw, ah, portrait, square };
  }
  function cropRange(o) {
    const { u, aw, ah } = geometry(o.ratio),
      iw = aw * 0.94 - 26,
      ih = ah * 0.91 - 26;
    const r = imageRect(o.image, iw, ih, o.zoom, 0, 0);
    return { dx: ((r.w - iw) * u) / 2, dy: ((r.h - ih) * u) / 2 };
  }
  function draw(canvas, o) {
    const [W, H] = sizes[o.ratio],
      t = themes[o.theme];
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
    }
    const c = canvas.getContext('2d');
    c.save();
    c.fillStyle = t.bg;
    c.fillRect(0, 0, W, H);
    const { u, w, h, aw, ah, portrait, square } = geometry(o.ratio);
    c.scale(u, u);
    const x = w * 0.06,
      cy = square ? h * 0.288 : portrait ? h * 0.302 : h * 0.505;
    const cx = portrait ? w * 0.5 : w * 0.759,
      artY = portrait ? h * 0.735 : h * 0.49;

    const r = Math.min(aw * 0.54, ah * 0.62);
    for (let dx = -r * 1.25; dx <= r * 1.25; dx += 18) {
      for (let dy = -r * 1.25; dy <= r * 1.25; dy += 18) {
        const f = 1 - Math.hypot(dx, dy) / r / 1.25;
        if (f > 0) dot(c, cx + dx, artY + dy, 1 + f * 6, t.dot);
      }
    }
    dot(c, cx, artY, r, t.accent);
    if (o.image) {
      c.save();
      c.translate(cx, artY);
      let width = aw * 0.94,
        height = ah * 0.91;
      if (o.contain) {
        const scale = Math.min((width - 26) / o.image.width, (height - 26) / o.image.height);
        width = Math.max(94, o.image.width * scale + 26);
        height = Math.max(94, o.image.height * scale + 26);
      }
      round(c, -width / 2 + 13, -height / 2 + 17, width, height, 30, '#171720');
      round(c, -width / 2, -height / 2, width, height, 30, t.paper, '#171720', 8);
      c.translate(-width / 2 + 13, -height / 2 + 13);
      const iw = width - 26,
        ih = height - 26;
      round(c, 0, 0, iw, ih, 17, t.paper);
      c.clip();
      const fit = Math.min(iw / o.image.width, ih / o.image.height);
      const a = o.contain
        ? {
            w: o.image.width * fit,
            h: o.image.height * fit,
            left: (iw - o.image.width * fit) / 2,
            top: (ih - o.image.height * fit) / 2,
          }
        : imageRect(o.image, iw, ih, o.zoom, o.x, o.y);
      c.drawImage(o.image, a.left, a.top, a.w, a.h);
      c.restore();
    } else {
      c.save();
      c.translate(cx, artY);
      const factor = Math.min(aw / 706, ah / 512);
      c.scale(factor, factor);
      cassette(c, t);
      c.restore();
    }
    sparkle(c, cx - aw * 0.412, artY - ah * 0.485, 58, t.ink);
    sparkle(c, cx - aw * 0.325, artY - ah * 0.565, 23, t.ink);
    sparkle(c, cx + aw * 0.43, artY + ah * 0.404, 53, t.ink);
    const boxW = portrait ? w * 0.885 : w * 0.485,
      boxH = square ? h * 0.27 : portrait ? h * 0.304 : h * 0.48;
    const font = (s) => '1000 ' + s + 'px "Microsoft YaHei","PingFang SC",sans-serif';
    const { rows, size } = fit(
      o.title,
      boxW,
      boxH,
      (s, n) => {
        c.font = font(n);
        return c.measureText(s).width;
      },
      portrait ? 218 : 244,
    );
    const first = cy - rows.length * size * 0.56;
    const align = portrait ? 'center' : 'left',
      origin = portrait ? w / 2 : x;
    c.textBaseline = 'middle';
    c.textAlign = align;
    c.font = font(size);
    c.lineJoin = 'round';
    rows.forEach((s, i) => {
      const y = first + (0.56 + 1.12 * i) * size;
      c.fillStyle = t.ink;
      c.strokeStyle = t.ink;
      c.lineWidth = size * 0.027;
      c.strokeText(s, origin, y, boxW);
      c.fillText(s, origin, y, boxW);
    });
    if (o.tag.trim()) {
      c.font = '800 44px "Segoe UI","Microsoft YaHei",sans-serif';
      const width = Math.min(boxW, c.measureText(o.tag).width + 68);
      const bx = portrait ? (w - width) / 2 : x,
        by = first - (square ? 99 : portrait ? 111 : 133);
      round(c, bx, by, width, 78, 13, t.ink);
      c.fillStyle = t.bg;
      c.textAlign = 'center';
      c.fillText(o.tag, bx + width / 2, by + 37, width - 54);
    }
    if (o.sub.trim()) {
      const sy = cy + rows.length * size * 0.56 + (portrait ? 51 : 66);
      c.textAlign = align;
      c.fillStyle = t.ink;
      c.font = '700 43px "Microsoft YaHei",sans-serif';
      c.fillText(o.sub, origin, sy, boxW);
    }
    if (o.guides) {
      c.strokeStyle = '#fff';
      c.lineWidth = 3;
      c.setLineDash([15, 10]);
      c.strokeRect(0.045 * w, 0.045 * h, w * 0.91, h * 0.91);
      c.setLineDash([]);
      round(c, w - 242, h - 110, 201, 72, 10, '#13131add');
      c.fillStyle = '#fff';
      c.textAlign = 'center';
      c.font = 'bold 41px Consolas';
      c.fillText('01:04', w - 141, h - 75);
    }
    c.restore();
  }
  root.CoverPress = { themes, sizes, lines, fit, imageRect, cropRange, draw };
})(globalThis);
