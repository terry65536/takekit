"""Recover local .takekit series, fail safely, and compare actual PNG downloads."""
from binascii import crc32
from io import BytesIO
import json
from pathlib import Path
import struct
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
DEMO = ROOT / 'examples/Night-Ferry-series.takekit'
ART = ROOT / 'examples/series'


def broken_image(target):
    # A valid CRC with unreadable pixels exercises the staged decode path.
    data = bytearray(DEMO.read_bytes())
    with ZipFile(DEMO) as z:
        info = z.getinfo('series-02.png')
        central = z.start_dir
    pos = info.header_offset
    start = pos + 30 + sum(struct.unpack_from('<HH', data, pos + 26))
    junk = bytes(info.file_size)
    data[start:start + info.file_size] = junk
    struct.pack_into('<I', data, pos + 14, crc32(junk))
    directory = data.index(b'series-02.png', central) - 46
    struct.pack_into('<I', data, directory + 16, crc32(junk))
    target.write_bytes(data)


def exercise(browser, tmp):
    issues = []

    def fresh(path='coverpress/index.html'):
        t = browser.new_page(accept_downloads=True, viewport={'width': 1440, 'height': 960})
        t.on('pageerror', lambda err: issues.append(str(err)))
        t.on('request', lambda r: issues.append(r.url) if r.url.startswith(('http:', 'https:')) else None)
        t.set_default_timeout(25000)
        t.goto((ROOT / path).as_uri())
        return t

    def save(button):
        with t.expect_download(timeout=100000) as d:
            button.click()
        return d.value.path().read_bytes()

    def select(q, path):
        q('#seriesProjectFile').set_input_files(path)
        expect(q('#documentBack')).to_be_enabled(timeout=30000)

    def ready(q, count):
        expect(q('#seriesPack')).to_contain_text(f'打包 {count} 张', timeout=30000)
        expect(q('#seriesPack')).to_be_enabled()

    t = fresh()
    q = t.locator
    q('#title').fill('留住原图')
    q('#file').set_input_files(ART / 'aurora.png')
    q('#modes button').last.click()
    q('#zoom').fill('165')
    q('#y').fill('-34')
    base = save(q('#save'))
    q('#seriesOpen').click()
    q('#seriesInput').fill('小岛\n晨曦')
    ready(q, 10)
    select(q, DEMO)
    for width in (320, 360, 768, 1280):
        t.set_viewport_size(dict(width=width, height=880))
        for selector in ['#seriesDialog', '#seriesDocument']:
            assert q(selector).evaluate('el=>el.scrollWidth<=el.clientWidth+1')
    q('#documentBack').click()
    bad = tmp / 'invalid.takekit'
    broken_image(bad)
    select(q, bad)
    expect(q('#documentMessage')).to_contain_text('无法解码')
    expect(q('#documentConfirm')).to_be_hidden()
    q('#documentBack').click()
    select(q, ROOT / 'examples/Night-Ferry.takekit')
    expect(q('#documentMessage')).to_contain_text('studio.html')
    q('#documentBack').click()
    expect(q('#seriesInput')).to_have_value('小岛\n晨曦')
    q('#seriesClose').click()
    assert save(q('#save')) == base

    # Crops, an inherited base image, a missing file, and unused local art.
    q('#seriesOpen').click()
    q('#seriesFormat').select_option('csv')
    table = '主标题,配图\n小岛,\n晨曦,sunset.png\n等月亮,vinyl.png'
    q('#seriesInput').fill(table)
    q('#seriesImages').set_input_files([ART / 'aurora.png', ART / 'sunset.png'])
    expect(q('#seriesEmpty')).to_contain_text('vinyl.png')
    q('#seriesVideo').click()
    q('#seriesView').select_option('3')
    q('#seriesSave').click()
    expect(q('#documentMessage')).to_contain_text('还缺 1 张')
    draft = tmp / 'draft.takekit'
    draft.write_bytes(save(q('#documentConfirm')))
    with ZipFile(draft) as z:
        assert z.testzip() is None
        assert z.namelist() == ['project.json', 'cover.png', 'series-01.png']
        assert z.read('series-01.png') == (ART / 'sunset.png').read_bytes()
        assert z.read('cover.png') == (ART / 'aurora.png').read_bytes()
    q('#seriesImages').set_input_files(ART / 'vinyl.png')
    ready(q, 9)
    before = save(q('#seriesPack'))
    t.close()

    t = fresh()
    q = t.locator
    q('#seriesOpen').click()
    select(q, draft)
    q('#documentConfirm').click()
    expect(q('#seriesInput')).to_have_value(table)
    expect(q('#seriesView')).to_have_value('3')
    expect(q('#seriesEmpty')).to_contain_text('vinyl.png')
    expect(q('#seriesPack')).to_be_disabled()
    q('#seriesImages').set_input_files(ART / 'vinyl.png')
    ready(q, 9)
    assert before == save(q('#seriesPack'))
    q('#seriesClose').click()
    assert save(q('#save')) == base
    t.close()

    t = fresh('studio.html')
    outer = t.locator
    tabs = outer('[role=tab]')
    tabs.last.click()
    q = t.frame_locator('#tool-2').locator
    q('#seriesOpen').click()
    select(q, DEMO)
    q('#documentConfirm').click()
    ready(q, 18)
    q('#seriesClose').click()
    outer('#saveProject').click()
    expect(outer('#includeSeries')).to_be_checked()
    outer('#includeSeries').uncheck()
    expect(outer('#seriesHint')).to_contain_text('排除')
    with ZipFile(BytesIO(save(outer('#confirmProject')))) as z:
        manifest = json.loads(z.read('project.json'))
        assert 'series' not in manifest and manifest['version'] == 1
        assert not any(x.startswith('series-') for x in z.namelist())
    outer('#saveProject').click()
    expect(outer('#includeSeries')).to_be_checked()
    project = tmp / 'studio.takekit'
    project.write_bytes(save(outer('#confirmProject')))
    with ZipFile(project) as z:
        manifest = json.loads(z.read('project.json'))
        assert manifest['version'] == 3 and manifest['series']['preview'] == 3
        assert len(manifest['series']['images']) == 3
    t.close()

    t = fresh('studio.html')
    outer = t.locator
    q = t.frame_locator('#tool-2').locator
    for path in (project, DEMO):
        outer('#projectFile').set_input_files(path)
        expect(outer('#seriesDescription')).to_contain_text('6 期', timeout=25000)
        outer('#confirmProject').click()
        expect(outer('#projectDialog')).to_be_hidden(timeout=50000)
        expect(q('#seriesOpen')).to_contain_text('6 期')
        q('#seriesOpen').click()
        ready(q, 18)
        expect(q('#seriesView')).to_have_value('3')
        q('#seriesClose').click()
    q('#title').fill('仍在编辑')
    outer('#projectFile').set_input_files(bad)
    outer('#confirmProject').click()
    expect(outer('#summary')).to_contain_text('已保留', timeout=30000)
    outer('#cancelProject').click()
    expect(q('#title')).to_have_value('仍在编辑')
    q('#seriesOpen').click()
    q('#seriesInput').fill('主标题,配色\n标题,错色')
    expect(q('#seriesEmpty')).to_contain_text('配色请填')
    q('#seriesClose').click()
    outer('#saveProject').click()
    expect(outer('#seriesHint')).to_contain_text('不会保存系列封面')
    outer('#cancelProject').click()
    t.close()
    assert not issues, issues
    print('Series projects OK: 4 widths, staged failures, exclusion, missing art, crops, '
          'byte-identical PNGs, Studio and standalone, local-only.')


if __name__ == '__main__':
    with TemporaryDirectory() as tmp, sync_playwright() as p:
        browser = p.chromium.launch(channel='chrome', headless=True, args=['--mute-audio'])
        try:
            exercise(browser, Path(tmp))
        finally:
            browser.close()
