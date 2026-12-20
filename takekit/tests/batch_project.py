"""Reopen real batch drafts in fresh pages and verify failed loads preserve the editor."""
from pathlib import Path
from zipfile import ZipFile
from tempfile import TemporaryDirectory
import json
from playwright.sync_api import expect, sync_playwright
from movie_trim import sample
from movie_lyrics import times

ROOT = Path(__file__).resolve().parents[1]
DEMO = ROOT/'examples'


def exercise(t, tmp):
    t.set_default_timeout(30000)
    q = t.locator

    def fresh():
        t.goto((ROOT/'soundstage/index.html').as_uri())
        expect(q('#clock')).to_contain_text('01:04', timeout=45000)

    def load(path):
        q('#movieProjectFile').set_input_files(path)
        q('#movieConfirm').click()
        expect(q('#movieReview')).to_be_hidden()

    def save(q, name):
        q('#movieName').fill(name)
        with t.expect_download(timeout=60000) as d:
            q('#movieConfirm').click()
        dst = tmp/(name+'.takekit')
        d.value.save_as(dst)
        expect(q('#movieReview')).to_be_hidden()
        return dst

    fresh()
    load(DEMO/'Night-Ferry-batch.takekit')
    expect(q('#batchArt')).to_be_visible()
    expect(q('#batchFrames')).to_contain_text('132')
    expect(q('#batchRows input:checked')).to_have_count(2)
    expect(q('#batchSeek')).to_have_value('131')
    expect(q('#batchPad')).to_have_value('2')
    expect(q('#batchHeadline')).to_have_value('一艘小船\\n驶向月光')
    expect(q('#batchSub')).to_have_value('Night Ferry  /  Across the water')
    q('#batchSearch').fill('private-filter')
    q('#batchSaveProject').click()
    expect(q('#movieMessage')).to_contain_text('未勾选')
    for width in (320, 360, 720, 820, 1440):
        t.set_viewport_size({'width': width, 'height': 960})
        for dlg in ['#batchBox', '#movieReview']:
            assert q(dlg).evaluate('d=>d.clientWidth===d.scrollWidth')
    q('#movieCancel').click()
    expect(q('#batchSearch')).to_have_value('private-filter')
    q('#batchSaveProject').click()
    out = save(q, 'roundtrip')
    with ZipFile(out) as z, ZipFile(DEMO/'Night-Ferry-batch.takekit') as src:
        assert z.namelist() == ['project.json', 'movie.mp4'] and not z.testzip()
        assert z.read('movie.mp4') == src.read('movie.mp4')
        assert b'private-filter' not in z.read('project.json')
        assert json.loads(z.read('project.json'))['tools'] == json.loads(src.read('project.json'))['tools']
    q('#batchSearch').fill('')
    q('#line-003').click()
    expect(q('#batchHeadline')).to_have_value('夜色渐深\\n我们回家')
    q('#line-001').click()
    expect(q('#batchSeek')).to_have_value('22')

    # Valid ZIP and schema, but a stale frame timestamp. Decode before replacing any edits.
    t.evaluate("""async()=>{
        const tool=MovieLyrics.snapshot();
        tool.state.batch.rows[1].stamp++;
        window.stale=await TakeProject.pack('Stale',0,[tool,null,null]);
    }""")
    q('#batchClose').click()
    expect(q('#mixClock')).to_have_text('00:04.640')
    q('#mixNext').click()
    expect(q('#mixClock')).to_have_text('00:04.680')
    expect(q('#mixSaveProject')).to_be_enabled()
    t.evaluate('()=>MovieProject.review(window.stale)')
    q('#movieConfirm').click()
    expect(q('#movieMessage')).to_contain_text('批量工程与原片')
    q('#movieCancel').click()
    expect(q('#mixClock')).to_have_text('00:04.680')
    expect(q('#batchBox')).to_be_hidden()
    q('#trimLine').click()
    q('#mixBatch').click()
    q('#batchNone').click()
    q('#batchBurn').uncheck()
    q('#batchCover').check()
    q('#batchTheme').select_option('2')
    q('#batchAspect').select_option('4')
    q('#batchSeek').press('End')
    q('#batchHeadline').fill('未选草稿')
    q('#batchSub').fill('')
    q('#batchCover').uncheck()
    q('#batchSeek').press('Home')
    expect(q('#batchSave')).to_be_disabled()
    q('#batchSaveProject').click()
    empty = save(q, 'empty')
    t.goto((ROOT/'studio.html').as_uri())
    q('#projectFile').set_input_files(empty)
    expect(q('#contents')).to_contain_text('0 / 1 句')
    q('#confirmProject').click()
    expect(q('#projectDialog')).to_be_hidden()
    f = t.frame_locator('#tool-0').locator
    expect(f('#batchScope')).to_contain_text('选区内')
    expect(f('#batchSeek')).to_have_value('80')
    expect(f('#batchSave')).to_be_disabled()
    expect(f('#batchBurn')).not_to_be_checked()
    expect(f('#batchCover')).not_to_be_checked()
    f('#batchCover').check()
    expect(f('#batchHeadline')).to_have_value('未选草稿')
    expect(f('#batchSub')).to_have_value('')
    expect(f('#batchSeek')).to_have_value('149')
    expect(f('#batchTheme')).to_have_value('2')
    expect(f('#batchAspect')).to_have_value('4')
    f('#batchAll').click()
    q('#saveProject').click()
    expect(f('#movieTitle')).to_have_text('保存批量工程')
    resumed = save(f, 'resumed')
    fresh()
    load(resumed)
    expect(q('#batchRows input:checked')).to_have_count(1)
    expect(q('#batchSeek')).to_have_value('149')
    q('#batchClose').click()
    expect(q('#mixClock')).to_have_text('00:04.680')
    q('#mixSaveProject').click()
    with ZipFile(save(q, 'plain')) as z:
        doc = json.loads(z.read('project.json'))
        assert doc['version'] == 6 and 'batch' not in doc['tools'][0]['state']

    # Verify frame zero is preserved and variable frame rate uses presentation time.
    fresh()
    src = tmp/'vfr.mp4'
    sample(src, False)
    pts = times(src, 'v')
    q('#lyricOpen').click()
    q('#lyricText').fill('[00:00.000]First\n[00:01.020]Middle\n[00:02.100]End\n[00:02.780]')
    q('#karaOpen').click()
    q('#karaMovie').click()
    q('#mixFile').set_input_files(src)
    q('#mixBatch').click()
    q('#batchCover').check()
    q('#line-001').click()
    q('#batchSeek').press('Home')
    q('#line-002').click()
    q('#batchSeek').evaluate("s=>{s.value=36;s.dispatchEvent(new Event('input'))}")
    q('#batchSaveProject').click()
    vfr = save(q, 'vfr')
    with ZipFile(vfr) as z:
        b = json.loads(z.read('project.json'))['tools'][0]['state']['batch']
        assert b['rows'][0]['frame'] == b['rows'][0]['stamp'] == 0
        assert b['stamp'] == pts[36] == b['rows'][1]['stamp']
    fresh()
    load(vfr)
    expect(q('#batchSeek')).to_have_value('36')
    q('#line-001').click()
    expect(q('#batchSeek')).to_have_value('0')
    print('OK v7, standalone and Studio, empty selection, stale PTS rollback, VFR, frame zero, trim, v6 fallback.')


if __name__ == '__main__':
    with TemporaryDirectory() as tmp, sync_playwright() as p:
        browser = p.chromium.launch(channel='chrome', headless=True, args=['--mute-audio'])
        try:
            page = browser.new_page(accept_downloads=True)
            errors = []
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.on('request', lambda r: errors.append(r.url) if r.url.startswith(('http:', 'https:')) else None)
            exercise(page, Path(tmp))
            assert not errors, errors
        finally:
            browser.close()
