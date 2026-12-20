'use strict';
const o = { ratio: 0, theme: 0, image: null },
  canvas = $('poster');
o.contain = true;
const fields = ['title', 'sub', 'tag', 'guides', 'zoom', 'x', 'y'];
let request = 0;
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
function changeImage(image) {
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
  try {
    const image = await createImageBitmap(file);
    if (id !== request) {
      image.close();
      return;
    }
    changeImage(image);
  } catch (e) {
    notify('无法读取图片，请换用 PNG、JPG 或 WebP。');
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
acceptDrop(read);
// All images are drawn before yielding so one ZIP always uses the same edit.
function renderPNG(ratio) {
  const output = document.createElement('canvas');
  CoverPress.draw(output, { ...o, ...crops[ratio], ratio, guides: false });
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

studioConnect(async ({ kind, blob }) => {
  if (kind !== 'cover') return;
  if (o.image && !confirm('用新画面替换当前配图？标题和颜色会保留。')) return;
  await read(blob);
  if (o.image) studioSend('notice', { text: '画面已放入封面。选「铺满裁切」可调整取景。' });
});
