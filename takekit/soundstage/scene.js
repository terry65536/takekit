// All coordinates use a 1600 × 900 drawing surface.
(function (root) {
  'use strict';
  const tau = Math.PI * 2;
  function random(seed = 77) {
    return () => (seed = Math.imul(48271, seed) >>> 0) / 4294967296;
  }
  const palettes = [
    ['#241636', '#963e64', '#f97865', '#ffb775', '#fff2ae', '#ff8754', '#1d162e'],
    ['#070f34', '#123969', '#3aa6ae', '#a3edce', '#ddffe9', '#3aefda', '#07142f'],
    ['#221628', '#622970', '#ba5293', '#f59c96', '#ffeac5', '#ffaab4', '#201025'],
  ];
  function gradient(c, top, bottom, colors) {
    const g = c.createLinearGradient(0, top, 0, bottom);
    colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v));
    return g;
  }
  function circle(c, x, y, r, col) {
    c.fillStyle = col;
    c.beginPath();
    c.arc(x, y, r, 0, tau);
    c.fill();
  }
  function line(c, x, y, x2, y2, col, w = 1) {
    c.strokeStyle = col;
    c.lineWidth = w;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x2, y2);
    c.stroke();
  }
  function label(c, s, x, y, size, weight = 600, align = 'left', max = 1400) {
    c.fillStyle = '#fffaf1';
    c.textAlign = align;
    do {
      c.font = weight + ' ' + size + 'px "Segoe UI","Microsoft YaHei",sans-serif';
      size -= 2;
    } while (size > 14 && c.measureText(s).width > max);
    c.fillText(s, x, y, max);
  }
  function background(c, theme) {
    const p = palettes[theme],
      rnd = random();
    c.fillStyle = gradient(c, 0, 590, p.slice(0, 4));
    c.fillRect(0, 0, 1600, 900);
    for (let i = 0; i < 320; i++) {
      const x = rnd() * 1600,
        y = rnd() * 462,
        size = rnd() ** 4 * 2 + 0.44;
      circle(c, x, y, size, '#fffeef9a');
      if (size > 2.2) {
        line(c, x - 6, y, x + 6, y, '#fff8e588');
        line(c, x, y - 6, x, y + 6, '#fff8e588');
      }
    }
    if (theme === 1) {
      for (let i = 0; i < 650; i++) {
        const x = i * 2.5,
          y = 210 + 84 * Math.sin(x * 0.009) + 45 * Math.cos(x * 0.017);
        c.fillStyle = gradient(c, y - 280, y, ['#acfadd00', '#6afcbd0c', '#66ffce33']);
        c.fillRect(x, y - 280, 3, 282);
      }
    }
    const glow = c.createRadialGradient(1080, 405, 100, 1080, 405, 430);
    glow.addColorStop(0, p[4] + '6e');
    glow.addColorStop(1, p[4] + '00');
    circle(c, 1080, 405, 430, glow);
    for (const r of [202, 243, 320]) {
      c.strokeStyle = p[4] + '51';
      c.lineWidth = 1.5;
      c.beginPath();
      c.arc(1080, 405, r, 0, tau);
      c.stroke();
    }
    if (theme === 2) {
      circle(c, 1080, 370, 276, '#171023');
      for (let r = 108; r < 274; r += 4) {
        c.beginPath();
        c.arc(1080, 370, r, 0, tau);
        c.lineWidth = 1.6;
        c.strokeStyle = '#d7a4ed33';
        c.stroke();
      }
      circle(c, 1080, 370, 105, p[5]);
      circle(c, 1080, 370, 16, p[6]);
    } else {
      circle(c, 1080, 405, 169, gradient(c, 236, 568, ['#fffbe1', p[4], p[3]]));
      if (theme === 0)
        for (let i = 0; i < 8; i++) {
          const y = 395 + i * 18,
            w = Math.sqrt(169 ** 2 - (405 - y) ** 2);
          line(c, 1080 - w, y, 1080 + w, y, p[2], 2 + i * 1.25);
        }
    }
    for (let i = 0; i < 32; i++) {
      const x = rnd() * 1600,
        y = 318 + rnd() * 214,
        w = rnd() * 210 + 10;
      line(c, x, y, x + w, y, p[4] + '50', 1 + rnd() * 3);
    }
    // Offset silhouettes leave the horizon visible between the two headlands.
    for (let k = 0; k < 5; k++) {
      const base = 529 + k * 24,
        xs = [];
      c.beginPath();
      c.moveTo(0, 720);
      for (let x = 0; x <= 1600; x += 4) {
        const d = Math.abs(x - 1030) / 1050;
        const noise =
          67 * Math.sin(x * 0.009 + k * 2) +
          39 * Math.cos(x * 0.018 + k) +
          15 * Math.sin(x * 0.045 + k * 3) +
          6 * rnd();
        const y =
          base -
          d ** 0.9 * (187 + noise + Math.max(0, x - 1190) * 0.43) +
          12 * Math.sin(0.02 * x + 2 * k);
        c.lineTo(x, y);
        xs.push(y);
      }
      c.lineTo(1600, 720);
      c.closePath();
      c.fillStyle = k === 4 ? p[6] : p[1] + ['55', '87', 'bc', 'ed'][k];
      c.fill();
      if (k < 4)
        for (let i = 0; i < 400; i++) {
          const x = Math.floor(rnd() * 400);
          line(c, x * 4, xs[x] + 4, x * 4 - rnd() * 44, xs[x] + 16 + rnd() * 35, p[4] + '12', 1);
        }
    }
    c.fillStyle = gradient(c, 574, 883, [p[1], p[6], p[6]]);
    c.fillRect(0, 574, 1600, 330);
    for (let i = 0; i < 1700; i++) {
      const t = rnd() ** 2,
        x = (rnd() - 0.5) * (135 + t * 625) + 1060,
        y = 574 + t * 242;
      c.globalAlpha = (1 - t) * rnd() * 0.74;
      line(c, x, y, x + 5 + rnd() * 56, y, p[i % 2 ? 3 : 4], 1 + rnd() * 3);
    }
    c.globalAlpha = 1;
    for (let i = 0; i < 410; i++) {
      const x = rnd() * 1600,
        y = 574 + rnd() * 172;
      line(c, x, y, x + rnd() * 110, y, p[6] + '7a', 0.8 + rnd() * 2);
    }
    c.fillStyle = gradient(c, 440, 880, [p[6] + '00', p[6] + '5c', p[6]]);
    c.fillRect(0, 440, 1600, 460);
    // A tiny sailing boat gives the landscape a sense of scale.
    c.fillStyle = p[6];
    c.beginPath();
    c.moveTo(921, 605);
    c.lineTo(957, 605);
    c.lineTo(950, 611);
    c.lineTo(927, 611);
    c.fill();
    c.beginPath();
    c.moveTo(939, 564);
    c.lineTo(939, 602);
    c.lineTo(924, 602);
    c.fill();
    c.beginPath();
    c.moveTo(942, 575);
    c.lineTo(942, 602);
    c.lineTo(953, 602);
    c.fill();
  }
  function timecode(t) {
    if (!Number.isFinite(t)) return '--:--';
    return [Math.floor(t / 60), Math.floor(t % 60)]
      .map((v) => String(v).padStart(2, '0'))
      .join(':');
  }
  function scene(canvas) {
    const c = canvas.getContext('2d', { alpha: false, willReadFrequently: true }),
      bg = document.createElement('canvas');
    let cache = -1;
    return function draw(
      { theme = 0, title = '', artist = '', gain = 1, still = false },
      bands,
      t = 0,
      duration = 0,
    ) {
      if (cache !== theme || bg.width !== canvas.width) {
        bg.width = canvas.width;
        bg.height = canvas.height;
        const b = bg.getContext('2d', { alpha: false, willReadFrequently: true });
        b.scale(bg.width / 1600, bg.height / 900);
        background(b, theme);
        cache = theme;
      }
      c.drawImage(bg, 0, 0);
      const motion = still ? 0 : t;
      c.save();
      c.scale(canvas.width / 1600, canvas.height / 900);
      if (theme === 2) {
        c.save();
        c.translate(1080, 370);
        c.rotate(motion * 1.4);
        circle(c, 0, -76, 10, '#fff8de');
        circle(c, 0, 76, 10, '#201025');
        c.restore();
      }
      for (let i = 0; i < 20; i++) {
        const x = 60 + ((i * 191 + motion * 18) % 1530),
          y = 130 + ((i * 173) % 472);
        circle(c, x, y, 1.5 + Math.sin(i + motion), '#fff9ddaf');
      }
      for (let i = 0; i < 5; i++) {
        const x = ((810 - motion * 11 - i * 36 + 16200) % 1800) - 84,
          y = 290 + Math.sin(i * 4) * 18 + i * 11,
          w = 12 - i;
        c.strokeStyle = palettes[theme][6];
        c.lineWidth = 2.7;
        c.beginPath();
        c.moveTo(x - w, y - 5);
        c.quadraticCurveTo(x - 3, y - 5, x, y + 1);
        c.quadraticCurveTo(x + 3, y - 6, x + w, y - 4);
        c.stroke();
      }
      label(c, title, 94, 234, 92, 800, 'left', 800);
      label(c, artist, 100, 299, 34, 500, 'left', 770);
      for (let i = 0; i < bands.length; i++) {
        const x = 100 + (i * 1400) / bands.length,
          h = 5 + Math.min(1, bands[i] * gain) * 149;
        c.fillStyle =
          i / bands.length < (duration ? t / duration : 0) ? palettes[theme][4] : '#fffbf2';
        c.beginPath();
        c.roundRect(x, 756 - h, Math.max(2, (1400 / bands.length) * 0.58), h, 5);
        c.fill();
      }
      label(c, timecode(t), 98, 825, 24, 600);
      line(c, 202, 816, 1398, 816, '#fff4', 3);
      const pos = 202 + 1196 * (duration ? t / duration : 0);
      line(c, 202, 816, pos, 816, '#fffbe9', 3);
      circle(c, pos, 816, 6, '#fffbe9');
      label(c, timecode(duration), 1502, 825, 24, 600, 'right');
      c.restore();
    };
  }
  // Nonlinear frequency spacing gives bass notes room without repeating bins.
  function spectrum(bytes, rate, fft, n = 112) {
    const end = Math.min(bytes.length, Math.max(n, Math.round((15500 * fft) / rate)));
    const bound = (i) => Math.floor(i + (end - n) * Math.pow(i / n, 2.5));
    return Array.from({ length: n }, (_, i) => {
      let v = 0;
      for (let j = bound(i); j < bound(i + 1); j++) v = Math.max(v, bytes[j] || 0);
      return (v / 255) ** 1.3;
    });
  }
  root.Soundstage = { scene, spectrum, timecode };
})(globalThis);
