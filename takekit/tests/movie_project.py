"""Open, edit and re-save real v5 projects in the studio and the standalone editor."""
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
import json
from playwright.sync_api import sync_playwright, expect
from movie_lyrics import call, times

ROOT = Path(__file__).resolve().parents[1]
DEMO = ROOT / 'examples'


def test(page, folder):
    page.set_default_timeout(20000)
    q = page.locator
    page.goto((ROOT / 'soundstage/index.html').as_uri())
    expect(q('#clock')).to_contain_text('01:04', timeout=30000)

    def choose(file):
        with page.expect_file_chooser() as pick:
            q('#mixOpen' if q('#mixBox').is_visible() else '#mixLaunch').click()
        pick.value.set_files(file)
        expect(q('#movieReview')).to_be_visible()

    def confirm():
        q('#movieConfirm').click()
        expect(q('#movieReview')).to_be_hidden(timeout=30000)
        expect(q('#mixPng')).to_be_enabled()

    def slider(selector, value):
        q(selector).evaluate("""(s,n)=>{s.value=n;s.dispatchEvent(new Event("input"))}""", value)

    def download(selector):
        with page.expect_download(timeout=60000) as d:
            q(selector).click()
        return d.value.path().read_bytes()

    choose(DEMO / 'Night-Ferry-tapped.takekit')
    expect(q('#movieMessage')).to_contain_text('studio.html')
    q('#movieCancel').click()
    choose(DEMO / 'Night-Ferry-video.takekit')
    expect(q('#movieAt')).to_contain_text('117 / 250')
    for width in (320, 360, 390, 720, 768, 840, 900, 1024, 1440):
        page.set_viewport_size({'width': width, 'height': 940})
        assert q('#movieReview').evaluate('d=>d.clientWidth===d.scrollWidth')
    confirm()
    expect(q('#mixClock')).to_have_text('00:04.640')
    expect(q('#mixPlate')).to_be_checked()
    expect(q('#mixSize')).to_have_value('115')
    first_picture = download('#mixPng')
    choose(DEMO / 'Night-Ferry-cut.takekit')
    expect(q('#movieAt')).to_contain_text('37 / 70')
    q('#movieCancel').click()
    assert first_picture == download('#mixPng')
    broken = bytearray((DEMO / 'Night-Ferry-cut.takekit').read_bytes())
    broken[len(broken)//2] ^= 1
    choose(dict(name='broken.takekit', mimeType='application/zip', buffer=bytes(broken)))
    expect(q('#movieMessage')).to_contain_text('校验失败')
    q('#movieCancel').click()
    # A structurally valid, checksummed archive pointing at the wrong timestamp.
    q('#mixOpen').evaluate("""async () => {
      const tool=MovieLyrics.snapshot();
      tool.state.movie.stamp++;
      const blob=await TakeProject.pack('mismatch',0,[tool,null,null]);
      await MovieProject.review(blob);
    }""")
    q('#movieConfirm').click()
    expect(q('#movieMessage')).to_contain_text('不符')
    q('#movieCancel').click()
    assert first_picture == download('#mixPng')
    choose(DEMO / 'Night-Ferry-cut.takekit')
    confirm()
    expect(q('#mixClock')).to_have_text('00:01.440')
    expect(q('#mixStats')).to_contain_text('70 帧')
    q('#mixClose').click()
    expect(q('#karaFirst')).to_have_value('1')
    expect(q('#karaLast')).to_have_value('1')
    expect(q('#karaZero')).to_be_checked()
    q('#karaBoth').uncheck()
    q('#karaEffect button').nth(1).click()
    q('#karaPosition button').last.click()
    q('#karaAspect button').nth(1).click()
    q('#karaClose').click()
    expect(q('#lyricText')).to_have_value((DEMO / 'Night-Ferry-tapped.lrc').read_text(encoding='utf8'))
    q('#lyricDelay').fill('124')
    q('#lyricColors button').last.click()
    q('#karaOpen').click()
    q('#karaMovie').click()
    expect(q('#mixName')).to_have_text('excerpt-clean.mp4')
    # Save a frame immediately after an irregular gap in a silent VFR clip.
    src = folder / 'variable.mp4'
    call('ffmpeg', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=30:d=3',
         '-vf', r'select=not(between(n\,30\,59)*eq(mod(n\,3)\,0))', '-fps_mode', 'vfr',
         '-c:v', 'libx264', '-threads', 2, '-bf', 3, '-movflags', '+faststart', src)
    stamps = times(src, 'v')
    assert len(stamps) == 80 and stamps[30]-stamps[29] > 60000
    q('#mixFile').set_input_files(src)
    expect(q('#mixName')).to_have_text(src.name)
    slider('#mixSeek', 30)
    expect(q('#mixFrame')).to_contain_text('31 / 80')
    q('#mixOffset').fill('300001')
    expect(q('#mixSaveProject')).to_be_disabled()
    q('#mixOffset').fill('-30')
    slider('#mixY', 47)
    slider('#mixSize', 125)
    q('#mixPlate').check()
    picture = download('#mixPng')
    q('#mixSaveProject').click()
    q('#movieName').fill('  ')
    q('#movieConfirm').click()
    expect(q('#movieMessage')).to_contain_text('工程名称')
    q('#movieName').fill('roundtrip')
    target = folder / 'roundtrip.takekit'
    target.write_bytes(download('#movieConfirm'))
    page.reload()
    expect(page.locator('#clock')).to_contain_text('01:04', timeout=30000)
    page.evaluate("""bytes => {
        const dataTransfer = new DataTransfer();
        dataTransfer.items.add(new File([new Uint8Array(bytes)], 'dragged.takekit'));
        window.dispatchEvent(new DragEvent('drop',{dataTransfer}));
    }""", list(target.read_bytes()))
    confirm()
    assert picture == download('#mixPng')
    with ZipFile(target) as z:
        assert z.namelist() == ['project.json', 'movie.mp4'] and not z.testzip()
        assert z.read('movie.mp4') == src.read_bytes()
        state = json.loads(z.read('project.json'))['tools'][0]['state']
        assert state['movie'] == dict(first=1, last=1, zero=True, bilingual=False, effect='step',
                                      aspect='9:16', position='top', plate=True, frame=30,
                                      stamp=stamps[30], width=320, height=180, frames=80,
                                      offset=-30, y=47, size=125)
        assert state['lyrics']['delay'] == 124
    page.goto((ROOT / 'studio.html').as_uri())
    page.locator('#projectFile').set_input_files(DEMO / 'Night-Ferry-tapped.takekit')
    page.locator('#confirmProject').click()
    expect(page.locator('#projectDialog')).to_be_hidden(timeout=30000)
    page.locator('[role=tab]').last.click()
    cover = page.frame_locator('#tool-2').locator
    cover('#title').fill('Keep this cover')
    page.locator('#projectFile').set_input_files(target)
    expect(page.locator('#summary')).to_contain_text('保留工作台')
    page.locator('#confirmProject').click()
    expect(page.locator('#projectDialog')).to_be_hidden(timeout=30000)
    q = page.frame_locator('#tool-0').locator
    expect(q('#mixFrame')).to_contain_text('31 / 80')
    expect(q('#mixTrack')).to_contain_text('无声')
    assert picture == download('#mixPng')
    result = folder / 'render.mp4'
    result.write_bytes(download('#mixSave'))
    assert times(result, 'v') == stamps and times(result, 'a') == []
    page.locator('#saveProject').click()
    expect(q('#movieReview')).to_be_visible()
    expect(q('#movieName')).to_have_value('roundtrip')
    q('#movieCancel').click()
    q('#mixClose').click()
    q('#karaClose').click()
    q('#lyricCancel').click()
    expect(q('#lyricNow')).to_contain_text('小船')
    page.locator('[role=tab]').last.click()
    expect(cover('#title')).to_have_value('Keep this cover')
    print('OK v4/v5, two examples, cancel, CRC, wrong PTS, 9 widths, cross-app PNG, VFR and preserved workspace.')


if __name__ == '__main__':
    with TemporaryDirectory() as tmp, sync_playwright() as p:
        browser = p.chromium.launch(channel='chrome', headless=True, args=['--mute-audio'])
        try:
            page = browser.new_page(accept_downloads=True)
            errors = []
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.on('request', lambda r: errors.append(r.url) if r.url.startswith(('http:', 'https:')) else None)
            test(page, Path(tmp))
            assert not errors, errors
        finally:
            browser.close()
