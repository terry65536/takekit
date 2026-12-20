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
    if (e.dataTransfer.files.length)
      callback(e.dataTransfer.files[0], Array.from(e.dataTransfer.files));
  });
}
function bindFile(id, callback) {
  $(id).onchange = () => {
    const file = $(id).files[0];
    if (file) callback(file);
    $(id).value = '';
  };
}

// The optional local studio supplies a private port. Standalone use needs no parent.
let studioPort;
function studioSend(kind, fields = {}) {
  studioPort?.postMessage({ kind, ...fields });
}
function studioConnect(onMessage) {
  if (window.parent === window) return;
  function receive(e) {
    const trusted =
      location.protocol === 'file:'
        ? e.origin === 'null' || e.origin === 'file://'
        : e.origin === location.origin;
    if (!trusted || e.source !== window.parent || e.data !== 'takekit-connect' || !e.ports[0])
      return;
    window.removeEventListener('message', receive);
    studioPort = e.ports[0];
    studioPort.onmessage = ({ data }) => onMessage(data);
    document.body.classList.add('joined');
    document.querySelectorAll('[data-studio]').forEach((b) => (b.hidden = false));
  }
  window.addEventListener('message', receive);
}
function offerCover(canvas) {
  canvas.toBlob((blob) => {
    if (blob) studioSend('cover', { blob });
    else notify('画面读取失败，请重试。');
  });
}
