'use strict';
const o = { ratio: 0, theme: 0, image: null },
  canvas = $('poster');
o.contain = true;
const fields = ['title', 'sub', 'tag', 'guides', 'zoom', 'x', 'y'];
let request = 0,
  attachedImage = null,
  pendingImage = 0;
const crops = CoverPress.sizes.map(() => ({ zoom: 1, x: 0, y: 0, contain: true }));
function refresh() {
  for (const id of fields) {
    const input = $(id);
    o[id] =
      input.type === 'checkbox'
        ? input.checked
        : input.type === 'range'
          ? Number(input.value) / 100
          : input.value;
  }
  $('size').textContent = CoverPress.sizes[o.ratio].join(' × ');
  $('transform').hidden = $('clear').hidden = !o.image;
  $('help').hidden = !!o.image;
  canvas.classList.toggle('movable', !!o.image && !o.contain);
  $('cropTools').hidden = o.contain;
  Array.from($('modes').children).forEach((b, i) =>
    b.setAttribute('aria-pressed', String(i === Number(!o.contain))),
  );
  crops[o.ratio] = { zoom: o.zoom, x: o.x, y: o.y, contain: o.contain };
  CoverPress.draw(canvas, o);
}
function changeImage(image, file = null) {
  attachedImage = file;
  o.image?.close();
  o.image = image;
  o.contain = true;
  crops.forEach((crop) => Object.assign(crop, { zoom: 1, x: 0, y: 0, contain: true }));
  $('zoom').value = 100;
  $('x').value = $('y').value = 0;
  refresh();
  notify('');
}
async function read(file) {
  const id = ++request;
  if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 30 * 1024 * 1024)
    return notify('请选择 30 MiB 以内的 PNG、JPG 或 WebP。');
  pendingImage = id;
  try {
    const image = await createImageBitmap(file);
    if (id !== request) {
      image.close();
      return;
    }
    changeImage(
      image,
      file instanceof File ? file : new File([file], 'TakeKit-frame.png', { type: file.type }),
    );
  } catch (e) {
    notify('无法读取图片，请换用 PNG、JPG 或 WebP。');
  } finally {
    if (pendingImage === id) pendingImage = 0;
  }
}
for (const id of fields) $(id).oninput = refresh;
choose('modes', (i) => {
  o.contain = i === 0;
  refresh();
});
choose('formats', (i) => {
  o.ratio = i;
  o.contain = crops[i].contain;
  for (const key of ['zoom', 'x', 'y']) $(key).value = Math.round(crops[i][key] * 100);
  refresh();
});
choose('themes', (i) => {
  o.theme = i;
  refresh();
});
$('clear').onclick = () => {
  request++;
  changeImage(null);
};
$('reset').onclick = () => {
  for (const id of ['title', 'tag', 'sub']) $(id).value = $(id).defaultValue;
  $('guides').checked = false;
  $('clear').click();
  $('formats').firstElementChild.click();
  $('themes').firstElementChild.click();
};
$('import').onclick = () => $('file').click();
bindFile('file', read);
acceptDrop((file, files) => {
  if ($('seriesDialog').open || files.some((f) => /\.(csv|tsv|txt|takekit)$/i.test(f.name))) {
    return SeriesUI.drop(files);
  }
  read(file);
});
// All images are drawn before yielding so one ZIP always uses the same edit.
function renderPNG(ratio, settings = { ...o, ...crops[ratio] }) {
  const output = document.createElement('canvas');
  // Use the same CPU rasterization path for PNGs across new and restored frames.
  output.getContext('2d', { willReadFrequently: true });
  CoverPress.draw(output, { ...settings, ratio, guides: false });
  return new Promise((resolve, reject) =>
    output.toBlob((blob) => {
      const name = 'cover-' + output.width + 'x' + output.height + '.png';
      output.width = 1;
      output.height = 1;
      if (!blob) reject(Error('PNG 编码失败，请重试。'));
      else resolve({ name, blob });
    }),
  );
}
$('save').onclick = async () => {
  try {
    const { name, blob } = await renderPNG(o.ratio);
    saveFile(blob, name);
    notify('已请求下载 ' + name);
  } catch (e) {
    notify(e.message);
  }
};
$('batch').onclick = async () => {
  const btn = $('batch');
  btn.disabled = true;
  btn.textContent = '打包中…';
  try {
    const files = await Promise.all(CoverPress.sizes.map((_, i) => renderPNG(i)));
    saveFile(await CoverArchive.zip(files), 'TakeKit-covers.zip');
    notify('已请求下载 5 张封面。每张都保留了各自的裁切，辅助线不会导出。');
  } catch (e) {
    notify('打包失败。' + e.message);
  } finally {
    btn.disabled = false;
    btn.textContent = '下载全部 ZIP ↓';
  }
};
window.addEventListener('paste', (e) => {
  if ($('seriesDialog').open) return;
  const file = Array.from(e.clipboardData?.files || []).find((f) => /^image\//.test(f.type));
  if (file) {
    e.preventDefault();
    read(file);
  }
});
let drag = null;
canvas.addEventListener('pointerdown', (e) => {
  if (o.contain || !o.image || !e.isPrimary || e.button !== 0) return;
  const scale = canvas.clientWidth / canvas.width;
  const { dx, dy } = CoverPress.cropRange(o);
  drag = {
    id: e.pointerId,
    x: e.clientX,
    y: e.clientY,
    dx: dx * scale,
    dy: dy * scale,
    startX: o.x,
    startY: o.y,
  };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!drag || drag.id !== e.pointerId) return;
  if (drag.dx > 0.01)
    $('x').value = Math.round(100 * (drag.startX + (e.clientX - drag.x) / drag.dx));
  if (drag.dy > 0.01)
    $('y').value = Math.round(100 * (drag.startY + (e.clientY - drag.y) / drag.dy));
  refresh();
});
canvas.addEventListener('lostpointercapture', () => (drag = null));
refresh();

function coverSnapshot() {
  return {
    file: attachedImage,
    state: {
      title: $('title').value,
      tag: $('tag').value,
      sub: $('sub').value,
      guides: $('guides').checked,
      theme: o.theme,
      ratio: o.ratio,
      crops: crops.map((c) => ({
        zoom: Math.round(c.zoom * 100),
        x: Math.round(c.x * 100),
        y: Math.round(c.y * 100),
        contain: c.contain,
      })),
    },
  };
}

// Stage every fallible decode before changing the live editor or its bitmap.
async function stageCover({ file, state: s, series }) {
  if (series) await TakeProject.checkImages(series.files);
  let bitmap = null;
  if (file) {
    try {
      bitmap = await createImageBitmap(file);
    } catch {
      throw Error('无法解码工程中的配图。');
    }
  }
  return {
    discard() {
      bitmap?.close();
      bitmap = null;
    },
    apply() {
      ++request;
      changeImage(bitmap, file);
      bitmap = null;
      for (const key of ['title', 'tag', 'sub']) $(key).value = s[key];
      $('guides').checked = s.guides;
      $('themes').children[s.theme].click();
      s.crops.forEach((c, i) => {
        crops[i] = { zoom: c.zoom / 100, x: c.x / 100, y: c.y / 100, contain: c.contain };
      });
      $('formats').children[s.ratio].click();
      if (series) SeriesUI.restore(series);
    },
  };
}

studioConnect(
  async ({ kind, blob }) => {
    if (kind !== 'cover' || $('seriesDialog').open) return;
    if (o.image && !confirm('用新画面替换当前配图？标题和颜色会保留。')) return;
    await read(blob);
    if (o.image) studioSend('notice', { text: '画面已放入封面。选「铺满裁切」可调整取景。' });
  },
  {
    collect() {
      if ($('seriesDialog').open) throw Error('请先返回单张编辑，再保存工程。');
      if (pendingImage || $('batch').disabled) throw Error('请等封面台完成图片处理。');
      return { ...coverSnapshot(), ...SeriesUI.collect() };
    },
    async restore(tool) {
      (await stageCover(tool)).apply();
    },
  },
);
