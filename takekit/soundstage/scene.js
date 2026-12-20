// Independent landscape, portrait and square compositions on a common scale.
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
  const aspects = Object.freeze(['16:9', '9:16', '1:1']);
  // Keep the old resolution preference (1920/1280) as the quality tier.
  function dimensions(aspect = '16:9', tier = 1920) {
    if (!aspects.includes(aspect) || ![1280, 1920].includes(tier))
      throw Error('画幅或分辨率无效。');
    const short = (tier * 9) / 16;
    return { width: aspect === '16:9' ? tier : short, height: aspect === '9:16' ? tier : short };
  }
  function geometry(w, h, showTime = true) {
    const tall = h > w;
    const wide = w > h;
    const W = wide ? 1600 : 900,
      H = tall ? 1600 : 900;
    if (w * H !== h * W || !w || !h) throw Error('画布仅支持 16:9、9:16 或 1:1。');
    return {
      wide,
      tall,
      W,
      H,
      barY: showTime ? (tall ? 1306 : 756) : tall ? 1160 : 680,
      barHeight: wide ? 149 : tall ? 166 : 104,
      edge: wide ? 100 : tall ? 88 : 68,
      timeY: tall ? 1396 : 822,
      orbitY: tall ? 695 : 406,
      radius: tall ? 210 : 128,
      horizon: tall ? 904 : 522,
    };
  }
  // Balanced two-line titles on narrow artwork, preserving grapheme clusters.
  function titleLines(text, measure, width) {
    if (!text || measure(text) <= width) return [text];
    const units =
      typeof Intl.Segmenter === 'function'
        ? Array.from(
            new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text),
            (s) => s.segment,
          )
        : Array.from(text);
    let best = [text],
      score = Infinity;
    for (let i = 1; i < units.length; i++) {
      const a = units.slice(0, i).join('').trimEnd(),
        b = units.slice(i).join('').trimStart();
      if (!a || !b) continue;
      const cutWord = /[a-z0-9]$/i.test(a) && /^[a-z0-9]/i.test(b);
      const badBreak = /^[，。？！；：、）》,.!?]/.test(b) || /[（《]$/.test(a);
      const cost =
        Math.max(measure(a), measure(b)) +
        (cutWord ? width * 0.24 : 0) +
        (badBreak ? width * 0.32 : 0);
      if (cost < score) {
        score = cost;
        best = [a, b];
      }
    }
    return best;
  }
  function centeredTitle(c, layout, title, artist) {
    const { tall } = layout;
    c.save();
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#fffaf1';
    c.shadowColor = '#1b112966';
    c.shadowBlur = 7;
    const font = (size) => '800 ' + size + 'px "Segoe UI","Microsoft YaHei",sans-serif';
    c.font = font(tall ? 86 : 68);
    const rows = titleLines(title, (s) => c.measureText(s).width, 750);
    let size = rows.length === 2 ? (tall ? 66 : 49) : tall ? 86 : 68;
    c.font = font(size);
    while (size > 24 && rows.some((s) => c.measureText(s).width > 750)) c.font = font(--size);
    const center = tall ? 227 : 115;
    rows.forEach((s, i) =>
      c.fillText(s, 450, center + (i - (rows.length - 1) / 2) * size * 1.12, 750),
    );
    if (artist) label(c, artist, 450, tall ? 339 : 199, tall ? 29 : 24, 500, 'center', 746);
    c.restore();
  }
  function compactBackground(c, g, theme) {
    const { tall, horizon: h, orbitY: y, radius: r, H } = g;
    const p = palettes[theme],
      rnd = random(92);
    c.fillStyle = gradient(c, 0, h, [p[0], p[1], p[2], p[3]]);
    c.fillRect(0, 0, 900, H);
    if (theme === 1) {
      for (let i = 0; i < 450; i++) {
        const a = 2 * i,
          base = y * 0.88 + Math.sin(a * 0.009) * r * 0.58 + Math.cos(a * 0.017) * r * 0.21;
        c.fillStyle = gradient(c, base - y * 0.62, base, ['#acfadd00', '#5cfcc61c', '#66ffdf78']);
        c.fillRect(a, base - y * 0.62, 2.5, y * 0.62);
      }
    }
    for (let i = 0; i < 250; i++) {
      const x = rnd() * 900,
        z = rnd() * h * 0.9,
        s = rnd() ** 5 * 2 + 0.45;
      circle(c, x, z, s, '#ffffef91');
      if (s > 2.13) {
        line(c, x - 6, z, x + 6, z, '#fffbe77f');
        line(c, x, z - 6, x, z + 6, '#fffbe77f');
      }
    }
    const glow = c.createRadialGradient(450, y, 12, 450, y, r * 2.25);
    glow.addColorStop(0, p[4] + 'a6');
    glow.addColorStop(1, p[4] + '00');
    circle(c, 450, y, r * 2.25, glow);
    for (const k of [1.18, 1.45, 1.82]) {
      c.beginPath();
      c.arc(450, y, r * k, 0, tau);
      c.strokeStyle = p[4] + '55';
      c.lineWidth = 1.25;
      c.stroke();
    }
    if (theme === 2) {
      circle(c, 450, y, r * 1.12, '#1c1027');
      for (let i = r * 0.46; i < r * 1.1; i += 3.5) {
        c.beginPath();
        c.arc(450, y, i, 0, tau);
        c.lineWidth = 1.25;
        c.strokeStyle = '#dd97ff44';
        c.stroke();
      }
      for (const angle of [-0.9, 2.24]) {
        c.beginPath();
        c.arc(450, y, r * 1.1, angle, angle + 0.45);
        c.arc(450, y, r * 0.45, angle + 0.45, angle, true);
        c.fillStyle = '#e7cdff13';
        c.fill();
      }
      circle(c, 450, y, r * 0.44, p[5]);
      circle(c, 450, y, r * 0.067, p[6]);
    } else {
      circle(c, 450, y, r, gradient(c, y - r, y + r, ['#ffffe5', p[4], p[3]]));
      if (theme === 0)
        for (let i = 0; i < 8; i++) {
          const z = r * (-0.086 + i * 0.105),
            dx = Math.sqrt(r * r - z * z);
          line(c, 450 - dx, y + z, 450 + dx, y + z, p[2], ((2 + i * 1.28) * r) / 170);
        }
    }
    for (let i = 0; i < 28; i++) {
      const a = rnd() * 900,
        z = h - rnd() * r * 1.4;
      line(c, a, z, a + 20 + rnd() * 135, z, p[4] + '65', 0.6 + rnd() * 2.3);
    }
    // Independent mountain silhouettes meet at a low pass behind the boat.
    for (let k = 0; k < 5; k++) {
      const ridge = [];
      c.beginPath();
      c.moveTo(0, h);
      for (let x = 0; x <= 900; x += 3) {
        const d = Math.abs(x - 435 - 55 * Math.sin(k * 3)) / 475;
        const z =
          h -
          r *
            (0.34 -
              k * 0.094 +
              d *
                (1.13 +
                  0.29 * Math.sin(x * 0.014 + k * 2) +
                  0.17 * Math.cos(0.035 * x + k) +
                  0.032 * rnd()) +
              0.047 * Math.sin(x * 0.04 + k));
        c.lineTo(x, z);
        ridge.push(z);
      }
      c.lineTo(900, h);
      c.closePath();
      c.fillStyle = k === 4 ? p[6] : p[1] + ['51', '80', 'ae', 'd9'][k];
      c.fill();
      if (k < 4)
        for (let i = 0; i < 145; i++) {
          const j = Math.floor(rnd() * 300),
            a = j * 3,
            b = ridge[j];
          line(
            c,
            a,
            b,
            a + Math.sign(450 - a) * rnd() * 32,
            Math.min(h, b + rnd() * 24),
            p[4] + '14',
          );
        }
    }
    c.fillStyle = gradient(c, h, H, [p[1], p[6], p[6], p[6]]);
    c.fillRect(0, h, 900, H - h);
    for (let i = 0; i < 1800; i++) {
      const f = rnd() ** 2,
        x = 435 + (rnd() - 0.5) * (r * 1.1 + f * 520),
        z = h + f * (H - h) * 0.56;
      c.globalAlpha = (1 - f) ** 2 * rnd() * 0.8;
      line(c, x, z, x + 4 + rnd() * 54, z, p[i % 2 ? 3 : 4], 0.8 + rnd() * 2.9);
    }
    c.globalAlpha = 1;
    for (let i = 0; i < 420; i++) {
      const x = rnd() * 900,
        z = h + rnd() * (H - h) * 0.38;
      line(c, x, z, x + 5 + rnd() * 65, z, p[6] + '95', 0.45 + rnd() * 2.1);
    }
    const veil = gradient(c, h, H * 0.8, [p[6] + '00', p[6] + 'e8', p[6]]);
    c.fillStyle = veil;
    c.fillRect(0, h, 900, H - h);
    c.save();
    c.translate(346, h + (tall ? 54 : 31));
    const scale = tall ? 1 : 0.74;
    c.scale(scale, scale);
    c.fillStyle = p[6];
    c.beginPath();
    c.moveTo(-27, 0);
    c.lineTo(24, 0);
    c.lineTo(16, 8);
    c.lineTo(-18, 8);
    c.closePath();
    c.fill();
    c.beginPath();
    c.moveTo(-2, -54);
    c.lineTo(-2, -4);
    c.lineTo(-21, -4);
    c.fill();
    c.beginPath();
    c.moveTo(2, -40);
    c.lineTo(17, -4);
    c.lineTo(2, -4);
    c.fill();
    line(c, -37, 10, 38, 10, p[6] + '88', 2);
    c.restore();
  }
  function compactMotion(c, g, theme, t) {
    const { orbitY: y, radius: r, horizon: h } = g,
      p = palettes[theme];
    if (theme === 2) {
      c.save();
      c.translate(450, y);
      c.rotate(t * 1.4);
      circle(c, 0, -r * 0.31, r * 0.044, '#fff8de');
      circle(c, 0, r * 0.31, r * 0.044, p[6]);
      c.restore();
    }
    for (let i = 0; i < 4; i++) {
      const x = ((((320 - i * 34 - t * 15) % 1070) + 1070) % 1070) - 76,
        z = y - r * 0.67 + Math.sin(i * 3.8) * 15 + i * 10;
      const flap = 5 + Math.sin(t * 5 + i) * 2.6;
      c.beginPath();
      c.moveTo(x - 12, z - flap);
      c.quadraticCurveTo(x - 3, z - 4, x, z + 1);
      c.quadraticCurveTo(x + 4, z - 5, x + 12, z - flap);
      c.lineWidth = 2.6;
      c.strokeStyle = p[6];
      c.stroke();
    }
    for (let i = 0; i < 28; i++) {
      const a = 380 + ((i * 109) % 198) + 12 * Math.sin(t * 1.4 + i),
        b = h + 6 + ((i * 47) % (g.tall ? 108 : 58));
      c.globalAlpha = 0.24 + 0.22 * Math.sin(t * 3 + i);
      line(c, a, b, a + 9 + 6 * Math.sin(i + t), b, p[4], 2.2);
    }
    c.globalAlpha = 1;
    for (let i = 0; i < 14; i++)
      circle(
        c,
        (i * 227 + 19 * t) % 900,
        42 + ((i * 167) % (h - 120)),
        1.6 + Math.sin(i + t),
        '#fff8dec7',
      );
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
    let cache = -1,
      lastTitle,
      lastArtist;
    return function draw(
      {
        theme = 0,
        title = '',
        artist = '',
        gain = 1,
        still = false,
        showTime = true,
        lyrics = null,
      },
      bands,
      t = 0,
      duration = 0,
    ) {
      const g = geometry(canvas.width, canvas.height, showTime && !lyrics);
      if (
        cache !== theme ||
        bg.width !== canvas.width ||
        bg.height !== canvas.height ||
        (!g.wide && (lastTitle !== title || lastArtist !== artist))
      ) {
        bg.width = canvas.width;
        bg.height = canvas.height;
        const b = bg.getContext('2d', { alpha: false, willReadFrequently: true });
        b.scale(bg.width / g.W, bg.height / g.H);
        if (g.wide) background(b, theme);
        else {
          compactBackground(b, g, theme);
          centeredTitle(b, g, title, artist);
        }
        lastTitle = title;
        lastArtist = artist;
        cache = theme;
      }
      c.drawImage(bg, 0, 0);
      const motion = still ? 0 : t;
      c.save();
      c.scale(canvas.width / g.W, canvas.height / g.H);
      if (!g.wide) compactMotion(c, g, theme, motion);
      else {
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
      }
      const barWidth = g.W - 2 * g.edge;
      for (let i = 0; i < bands.length; i++) {
        const x = g.edge + (i * barWidth) / bands.length,
          h = 5 + Math.min(1, bands[i] * gain) * g.barHeight;
        c.fillStyle =
          i / bands.length < (duration ? t / duration : 0) ? palettes[theme][4] : '#fffbf2';
        c.beginPath();
        c.roundRect(x, g.barY - h, Math.max(2, (barWidth / bands.length) * 0.58), h, 5);
        c.fill();
      }
      if (lyrics) SingLayer.draw(c, g, lyrics, Math.round(t * 1000));
      else if (showTime) {
        if (g.wide) {
          label(c, timecode(t), 98, 825, 24, 600);
          line(c, 202, 816, 1398, 816, '#fff4', 3);
          const pos = 202 + 1196 * (duration ? t / duration : 0);
          line(c, 202, 816, pos, 816, '#fffbe9', 3);
          circle(c, pos, 816, 6, '#fffbe9');
          label(c, timecode(duration), 1502, 825, 24, 600, 'right');
        } else {
          const a = g.edge,
            b = g.W - a,
            y = g.timeY;
          const pos = a + (b - a) * (duration ? t / duration : 0);
          line(c, a, y, b, y, '#ffffff44', 3);
          line(c, a, y, pos, y, '#fffbe9', 3);
          circle(c, pos, y, 6, '#fffbe9');
          label(c, timecode(t), a, y + 48, 25, 600);
          label(c, timecode(duration), b, y + 48, 25, 600, 'right');
        }
      }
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
  root.Soundstage = { scene, spectrum, timecode, aspects, dimensions, geometry, titleLines };
})(globalThis);
