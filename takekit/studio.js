'use strict';
// Lazy iframes keep local edits across tabs. Files only travel after a user action.
const buttons = Array.from(document.querySelectorAll('[role=tab]'));
const slugs = ['soundstage', 'cueruler', 'coverpress'];
let slots = [],
  projectLock = false;
const notice = document.querySelector('#notice');
let current = -1,
  timeout;
function info(text) {
  notice.textContent = text;
  clearTimeout(timeout);
  timeout = setTimeout(() => {
    notice.textContent = '';
  }, 3100);
}
function assure(i, group = slots) {
  if (group[i]) return group[i];
  const frame = document.createElement('iframe');
  const slot = (group[i] = { frame, port: null, queue: [], pending: new Map() });
  frame.title = buttons[i].textContent;
  frame.hidden = true;
  if (group === slots) {
    frame.id = 'tool-' + i;
    buttons[i].setAttribute('aria-controls', frame.id);
  }
  frame.src = slugs[i] + '/index.html';
  frame.addEventListener('load', () => {
    slot.port?.close();
    const { port1, port2 } = new MessageChannel();
    slot.port = port1;
    port1.onmessage = ({ data }) => {
      if (data.kind === 'projectResult') {
        slot.pending.get(data.id)?.(data);
        return;
      }
      if (group !== slots) return;
      if (data.kind === 'movieEditor' && i === 0) {
        slot.movieEditor = data.value;
        return;
      }
      if (data.kind === 'busy') {
        slot.busy = data.value;
        return;
      }
      if (data.kind === 'notice') {
        info(data.text);
        return;
      }
      if (projectLock || !(data.blob instanceof Blob)) return;
      const destination =
        data.kind === 'lyrics' &&
        i === 1 &&
        data.blob.type === 'text/plain' &&
        data.blob.size <= 524288
          ? 0
          : data.kind === 'cover' && i < 2 && data.blob.type === 'image/png'
            ? 2
            : data.kind === 'movie' && i === 0 && data.blob.type === 'video/mp4'
              ? 1
              : -1;
      if (destination === -1) return;
      if (!show(destination)) return;
      send(destination, data);
    };
    frame.contentWindow.postMessage(
      'takekit-connect',
      location.protocol === 'file:' ? '*' : location.origin,
      [port2],
    );
    slot.queue.forEach((x) => port1.postMessage(x));
    slot.queue = [];
  });
  document.querySelector('main').append(frame);
  return slot;
}
function send(i, data) {
  post(assure(i), data);
}
function post(slot, data) {
  if (slot.port) slot.port.postMessage(data);
  else slot.queue.push(data);
}
function show(i) {
  if (projectLock) return false;
  if (i !== current && slots[current]?.busy) {
    info('请先结束录制或导出，关闭编辑与预览窗口。');
    return false;
  }
  if (current !== -1 && current !== i) send(current, { kind: 'pause' });
  current = i;
  assure(i);
  slots.forEach(({ frame }, n) => (frame.hidden = n !== i));
  buttons.forEach((b, n) => {
    b.setAttribute('aria-selected', String(n === i));
    b.tabIndex = n === i ? 0 : -1;
  });
  return true;
}
buttons.forEach((button, i) => {
  button.onclick = () => show(i);
  button.onkeydown = (e) => {
    const next = { ArrowLeft: (i + 2) % 3, ArrowRight: (i + 1) % 3, Home: 0, End: 2 }[e.key];
    if (next !== undefined) {
      e.preventDefault();
      if (show(next)) buttons[next].focus();
    }
  };
});
show(0);
