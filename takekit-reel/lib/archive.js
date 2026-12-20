// A small STORE-only ZIP writer. PNG files are already compressed.
(function (root) {
  'use strict';
  const table = Uint32Array.from({ length: 256 }, (_, n) => {
    for (let i = 0; i < 8; i++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0);
    return n >>> 0;
  });
  // Stream large project assets instead of making a second full copy in memory.
  async function checksum(blob, signal) {
    let n = 0xffffffff,
      sinceYield = 0;
    const reader = blob.stream().getReader();
    try {
      for (;;) {
        signal?.throwIfAborted();
        const { done, value } = await reader.read();
        if (done) break;
        for (let i = 0; i < value.length; i++) n = (n >>> 8) ^ table[(n ^ value[i]) & 255];
        if (signal && (sinceYield += value.length) >= 8388608) {
          await new Promise((resolve) => setTimeout(resolve, 0));
          sinceYield = 0;
        }
      }
    } finally {
      reader.releaseLock();
    }
    return (n ^ 0xffffffff) >>> 0;
  }
  function header(signature, size) {
    const data = new Uint8Array(size),
      view = new DataView(data.buffer);
    view.setUint32(0, signature, true);
    return {
      data,
      u16: (p, v) => view.setUint16(p, v, true),
      u32: (p, v) => view.setUint32(p, v, true),
    };
  }
  async function zip(files, { signal } = {}) {
    const chunks = [],
      central = [];
    let at = 0,
      ct = 0;
    for (const { name, blob } of files) {
      const filename = new TextEncoder().encode(name),
        crc = await checksum(blob, signal);
      signal?.throwIfAborted();
      const local = header(0x04034b50, 30);
      local.u16(4, 20);
      local.u16(6, 0x800);
      local.u16(12, 33);
      local.u32(14, crc);
      local.u32(18, blob.size);
      local.u32(22, blob.size);
      local.u16(26, filename.length);
      const item = header(0x02014b50, 46);
      item.u16(4, 20);
      item.data.set(local.data.subarray(4), 6);
      item.u32(42, at);
      chunks.push(local.data, filename, blob);
      central.push(item.data, filename);
      ct += 46 + filename.length;
      at += 30 + filename.length + blob.size;
    }
    const end = header(0x06054b50, 22);
    end.u16(8, files.length);
    end.u16(10, files.length);
    end.u32(12, ct);
    end.u32(16, at);
    return new Blob([...chunks, ...central, end.data], { type: 'application/zip' });
  }
  root.CoverArchive = { zip, checksum };
})(globalThis);
