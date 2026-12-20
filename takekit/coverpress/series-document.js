// A portable cover-only project works both standalone and in Studio.
(function (root) {
  'use strict';
  const dialog = $('seriesDocument'),
    name = $('documentName'),
    details = $('documentDetails'),
    message = $('documentMessage'),
    back = $('documentBack'),
    ok = $('documentConfirm');
  function lock(frozen) {
    back.disabled = ok.disabled = name.disabled = frozen;
  }
  async function review(file, previous, snapshot) {
    $('documentTitle').textContent = file ? '打开系列工程' : '保存系列工程';
    message.className = '';
    message.textContent = file ? '正在校验文件和配图…' : '正在检查清单和配图…';
    ok.hidden = details.hidden = name.parentNode.hidden = true;
    back.textContent = '取消';
    name.readOnly = !!file;
    lock(true);
    dialog.oncancel = (e) => {
      e.preventDefault();
      if (!back.disabled) back.click();
    };
    dialog.showModal();
    let staged, tools;
    function fail(e) {
      lock(false);
      back.textContent = '返回系列封面';
      ok.hidden = true;
      message.className = 'warn';
      message.textContent = (e.message || '无法处理工程。') + ' 当前编辑已保留。';
      back.focus();
    }
    try {
      if (file) {
        const doc = await TakeProject.unpack(file, { coverOnly: true });
        if (!doc.tools[2]?.series) throw Error('此文件不含系列清单。');
        name.value = doc.name;
        tools = doc.tools;
        staged = await stageCover(tools[2]);
      } else {
        tools = [null, null, snapshot()];
        name.value = previous || '我的系列封面';
        TakeProject.prepare(name.value, 2, tools);
        await TakeProject.checkImages(tools[2].series.files);
      }
      const { series, file: base } = tools[2];
      const { count, bytes, missing } = TakeProject.describeSeries(series);
      const total = ((bytes + (base?.size || 0)) / 1048576).toFixed(1);
      $('documentCount').textContent =
        count +
        ' 期　·　' +
        series.ratios.length +
        ' 种导出画幅　·　预览 ' +
        CoverSeries.labels[series.preview];
      $('documentImages').textContent =
        '系列配图 ' + series.files.length + ' 张　·　素材合计 ' + total + ' MiB';
      $('documentBase').textContent = '单张底图　' + (base?.name || '内置插画');
      ok.textContent = file ? '确认打开' : '下载 .takekit';
      message.className = file || missing ? 'warn' : '';
      message.textContent =
        (missing ? '还缺 ' + missing + ' 张配图，可在打开后补齐。' : '') +
        (file
          ? '打开后会替换单张及系列编辑内容。未保存的改动会丢失。'
          : '包含单张编辑、清单和清单引用的配图原件。不会打包音视频和字幕。分享前请核对素材。');
      ok.hidden = details.hidden = name.parentNode.hidden = false;
      lock(false);
      if (file) back.focus();
      else {
        name.focus();
        name.select();
      }
    } catch (e) {
      fail(e);
    }
    return new Promise((resolve) => {
      function finish(value) {
        staged?.discard();
        back.onclick = ok.onclick = dialog.oncancel = null;
        dialog.close();
        resolve(value);
      }
      back.onclick = () => finish(null);
      ok.onclick = async () => {
        const next = name.value.trim();
        if (!next) {
          message.textContent = '请填写工程名称。';
          name.focus();
          return;
        }
        lock(true);
        try {
          if (file) staged.apply();
          else {
            message.textContent = '正在打包工程…';
            const blob = await TakeProject.pack(next, 2, tools);
            saveFile(blob, next.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_') + '.takekit');
          }
          finish(next);
        } catch (e) {
          fail(e);
        }
      };
    });
  }
  root.SeriesDocument = { review };
})(globalThis);
