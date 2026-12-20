'use strict';
const $ = (id) => document.getElementById(id);
function notify(text) {
  $('status').textContent = text;
}
function saveFile(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
function choose(group, onChange) {
  const list = Array.from($(group).querySelectorAll('button'));
  list.forEach((btn, i) =>
    btn.addEventListener('click', () => {
      if (btn.disabled) return;
      list.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
      onChange(i);
    }),
  );
}
function acceptDrop(callback) {
  window.addEventListener('dragover', (e) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    document.body.classList.add('dragging');
  });
  window.addEventListener('dragleave', (e) => {
    if (!e.relatedTarget) document.body.classList.remove('dragging');
  });
  window.addEventListener('drop', (e) => {
    e.preventDefault();
    document.body.classList.remove('dragging');
    if (e.dataTransfer.files.length) callback(e.dataTransfer.files[0]);
  });
}
function bindFile(id, callback) {
  $(id).onchange = () => {
    const file = $(id).files[0];
    if (file) callback(file);
    $(id).value = '';
  };
}
