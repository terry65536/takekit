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
function studioConnect(onMessage, project) {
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
    studioPort.onmessage = async ({ data }) => {
      const { kind, id } = data;
      if (kind !== 'collect' && kind !== 'restore') return onMessage(data);
      try {
        const result = await project[kind](data.payload);
        studioSend('projectResult', { id, result });
      } catch (error) {
        studioSend('projectResult', { id, error: error.message || '无法读取工程内容。' });
      }
    };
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
// A new studio frame stays hidden until its media and playhead are usable.
function restorePosition(media, seconds, label) {
  return new Promise((resolve, reject) => {
    function fail() {
      reject(Error(label + '无法解码，请确认文件完整，并使用支持该格式的浏览器。'));
    }
    function ready() {
      if (!Number.isFinite(media.duration) || seconds > media.duration + 0.1) return fail();
      if (seconds === 0) return resolve();
      media.addEventListener('seeked', () => resolve(), { once: true });
      media.currentTime = Math.min(seconds, media.duration);
    }
    media.preload = 'auto';
    media.addEventListener('error', fail, { once: true });
    if (media.error) fail();
    else if (media.readyState >= 2) ready();
    else media.addEventListener('loadeddata', ready, { once: true });
  });
}
