'use strict';
const o = { ratio: 0, theme: 0, image: null },
  canvas = $('poster');
const fields = ['title', 'sub', 'tag', 'guides', 'zoom', 'x', 'y'];
let request = 0;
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
  CoverPress.draw(canvas, o);
}
function changeImage(image) {
  o.image?.close();
  o.image = image;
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
choose('formats', (i) => {
  o.ratio = i;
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
$('save').onclick = () => {
  const out = document.createElement('canvas');
  CoverPress.draw(out, { ...o, guides: false });
  out.toBlob((b) => {
    if (b) saveFile(b, 'cover-' + out.width + 'x' + out.height + '.png');
    else notify('无法导出，请重试。');
  });
};
refresh();
