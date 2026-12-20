"""Check one-pass VFR frame selection, cancellation and lossless project interchange."""
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
import json
import struct
from playwright.sync_api import sync_playwright, expect
from movie_lyrics import times
from movie_trim import sample

ROOT = Path(__file__).resolve().parents[1]


def run(page, tmp):
    page.set_default_timeout(30000)
    q = page.locator
    source = tmp/'variable.mp4'
    sample(source, False)
    stamps = times(source, 'v')
    page.goto((ROOT/'soundstage/index.html').as_uri())
    expect(q('#clock')).to_contain_text('01:04')
    q('#lyricOpen').click()
    q('#lyricText').fill('[00:00.1]SECRET\n[00:00.72]\n[00:01.02]渡口\n'
                         '[00:01.02]River\n[00:01.82]\n[00:02.1]到家\n[00:02.78]')
    q('#karaOpen').click()
    q('#karaMovie').click()
    q('#mixFile').set_input_files(source)
    q('#mixBatch').click()
    expect(q('#batchArt')).to_be_visible()
    expect(q('#batchDesign')).to_be_hidden()
    q('#batchCover').check()
    q('#batchRows input').first.uncheck()
    expect(q('#batchTotal')).to_contain_text('8 个文件')
    q('#batchAspect').select_option('3')
    q('#batchTheme').select_option('1')
    q('#line-002').click()
    for width in [320, 390, 800, 820, 1080, 1440]:
        page.set_viewport_size({'width': width, 'height': 960})
        assert q('#batchBox').evaluate('d=>d.clientWidth===d.scrollWidth')
    expect(q('#batchSub')).to_have_value('River')
    q('#batchHeadline').fill('重置')
    q('#batchOriginal').click()
    expect(q('#batchHeadline')).to_have_value('渡口')
    q('#batchHeadline').fill('渡船\\n入梦')
    q('#batchSub').fill('')
    q('#batchPad').select_option('5')
    q('#batchSeek').press('Home')
    q('#batchPad').select_option('0')
    slider = q('#batchSeek')
    center = (int(slider.get_attribute('min'))+int(slider.get_attribute('max')))//2
    expect(slider).to_have_value(str(center))
    slider.press('End')
    q('#batchReset').click()
    expect(slider).to_have_value(str(center))
    slider.press('Home')
    chosen = int(slider.input_value())
    q('#batchSearch').fill('到家')
    q('#line-003').click()
    q('#batchSearch').fill('')
    q('#batchCover').uncheck()
    expect(q('#batchTotal')).to_contain_text('5 个文件')
    q('#batchCover').check()
    q('#line-002').click()
    expect(slider).to_have_value(str(chosen))
    expect(q('#batchHeadline')).to_have_value('渡船\\n入梦')
    expect(q('#batchSub')).to_have_value('')
    page.wait_for_function("document.getElementById('batchArt').height===1920")
    downloads = []
    page.on('download', lambda d: downloads.append(d))
    page.evaluate("""()=>{
        window.decodes=0;
        window.VideoDecoder=new Proxy(VideoDecoder,{construct(ctor,args){
            window.decodes++; return new ctor(...args)
        }});
        const el=document.getElementById('batchStatus');
        const obs=new MutationObserver(()=>{
            if(el.textContent.includes('正在生成封面')){
                obs.disconnect(); document.getElementById('batchClose').click();
            }
        });
        obs.observe(el,{childList:true});
    }""")
    q('#batchSave').click()
    expect(q('#batchStatus')).to_contain_text('已取消')
    assert not downloads
    expect(q('#batchHeadline')).to_have_value('渡船\\n入梦')
    with page.expect_download() as result:
        q('#batchSave').click()
        expect(q('#batchStatus')).to_contain_text('已请求下载')
    assert page.evaluate('window.decodes') == 2 and len(downloads) == 1
    with ZipFile(result.value.path()) as z:
        assert not z.testzip() and len(z.namelist()) == 8
        meta = json.loads(z.read('clips.json'))
        assert meta['lyricsBurned'] and not meta['hasAudio'] and 'SECRET' not in str(meta)
        assert [c['line'] for c in meta['clips']] == [2, 3]
        one, two = meta['clips']
        assert one['cover']['frame'] == chosen+1
        assert one['cover']['sourceUs'] == stamps[chosen]
        assert one['cover']['theme'] == '薄荷' and two['cover']['row'] == 2
        assert '渡口' in z.read(one['subtitle']).decode() and '入梦' not in str(meta)
        covers = [z.read(c['cover']['png']) for c in (one, two)]
        assert all(struct.unpack('>II', png[16:24]) == (1080, 1920) for png in covers)
        project = tmp/'picked.takekit'
        project.write_bytes(z.read(one['cover']['project']))
    with ZipFile(project) as z:
        assert z.namelist() == ['project.json', 'series-01.jpg', 'series-02.jpg']
        doc = json.loads(z.read('project.json'))
        assert doc['version'] == 3 and 'SECRET' not in str(doc)
        assert '渡船\\n入梦' in doc['series']['text'] and 'River' not in str(doc)
        assert doc['series']['ratios'] == [3]
    q('#batchClose').click()
    q('#mixBatch').click()
    expect(q('#batchCover')).not_to_be_checked()
    q('#batchCover').check()
    q('#line-002').click()
    expect(q('#batchHeadline')).to_have_value('渡口')
    page.goto((ROOT/'coverpress/index.html').as_uri())
    q('#seriesOpen').click()
    q('#seriesProjectFile').set_input_files(project)
    q('#documentConfirm').click()
    expect(q('#seriesPack')).to_contain_text('打包 2 张')
    expect(q('#seriesPack')).to_be_enabled()
    with page.expect_download() as result:
        q('#seriesPack').click()
    with ZipFile(BytesIO(result.value.path().read_bytes())) as z:
        assert [z.read(name) for name in z.namelist()] == covers
    print('OK VFR, one decode per batch, abort during PNG, private selections, 2 identical portrait PNGs.')


if __name__ == '__main__':
    with TemporaryDirectory() as tmp, sync_playwright() as p:
        browser = p.chromium.launch(channel='chrome', headless=True, args=['--mute-audio'])
        try:
            tab = browser.new_page(accept_downloads=True)
            errors = []
            tab.on('pageerror', lambda error: errors.append(str(error)))
            tab.on('request', lambda r: errors.append(r.url) if r.url.startswith(('https:', 'http:')) else None)
            run(tab, Path(tmp))
            assert not errors, errors
        finally:
            browser.close()
