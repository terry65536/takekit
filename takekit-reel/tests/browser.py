"""Run with Python 3, Playwright and local Chrome. Optional second test uses TakeKit 1.30."""
from pathlib import Path
from time import monotonic
import argparse, io, json
from zipfile import ZipFile
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
args = argparse.ArgumentParser()
args.add_argument('--cloud', type=Path, help='Cloud-Pass-confirmed.zip from TakeKit 1.30')
args.add_argument('--screens', type=Path, help='write screenshots to this directory')
opt = args.parse_args()

def verify_archive(raw, lines, times, expected, movie=None):
    with ZipFile(io.BytesIO(raw)) as z:
        assert z.testzip() is None
        assert sorted(z.namelist()) == ['reel.'+fmt for fmt in ['bcc','json','mp4','srt','vtt']]
        m = json.loads(z.read('reel.json'))
        assert [c['line'] for c in m['cuts']] == lines
        assert [c['startMs'] for c in m['cuts']] == times
        assert m['durationMs'] == expected
        assert m['cuts'][-1]['endMs'] == expected
        for item, cue in zip(m['cuts'],json.loads(z.read('reel.bcc'))['body'],strict=True):
            assert item['captionStartMs'] == round(1000*cue['from'])
            assert item['captionEndMs'] == round(1000*cue['to'])
            assert cue['content'] in z.read('reel.srt').decode()
        assert z.read('reel.vtt').startswith(b'WEBVTT')
        if movie:
            assert z.read('reel.mp4') == movie.read_bytes()
        return z.read('reel.srt')

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome',headless=True,args=['--mute-audio'])
    page = browser.new_page(accept_downloads=True)
    page.set_default_timeout(12000)
    errors = []
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('request',lambda r:errors.append(r.url) if r.url.startswith(('http:','https:')) else None)
    q = page.locator
    def snap(name):
        if opt.screens:
            opt.screens.mkdir(exist_ok=True,parents=True)
            page.screenshot(path=opt.screens/(name+'.jpg'),quality=91,full_page=True)
    def download(btn):
        with page.expect_download() as d:
            q('#'+btn).click()
        assert not d.value.failure()
        return d.value.path().read_bytes()
    def order():
        return q('#track button').evaluate_all('nodes=>nodes.map(n=>Number(n.dataset.clip)+1)')
    def settled():
        # Use a direct browser evaluation. wait_for_function may invoke eval
        # inside the page, which the application's content policy disallows.
        deadline = monotonic() + 12
        while not page.evaluate('''() => {
            const video = document.querySelector('#player');
            const thumbs = [...document.querySelectorAll('.thumb')];
            return video.readyState >= 2 && !video.seeking && thumbs.length > 0 &&
                thumbs.every(c => c.getContext('2d').getImageData(0,0,1,1).data[3]);
        }'''):
            if monotonic() >= deadline:
                raise AssertionError('Timed out waiting for video and thumbnails')
            page.wait_for_timeout(50)
    def check_cut(seconds):
        expect(q('#player')).to_have_js_property('seeking', False)
        actual = q('#player').evaluate('v => v.currentTime')
        assert abs(actual - seconds) < .002, (actual, seconds)
    try:
        page.goto((ROOT/'index.html').as_uri())
        expect(q('#render')).to_be_enabled()
        expect(q('#count')).to_have_text('3 段 · 232 帧')
        settled()
        for width in [320,360,390,550,768,925,1024,1280]:
            page.set_viewport_size({'width':width,'height':860})
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),width
            if width in [390,1280]:snap('start-'+str(width))
        print('8 widths, initial decoded video and thumbnails OK')
        q('#helpOpen').click()
        expect(q('#help')).to_be_visible()
        page.keyboard.press('Escape')
        expect(q('#help')).not_to_be_visible()
        q('#bigPlay').click()
        expect(q('#player')).to_have_js_property('paused', False)
        q('#play').click()
        q('#sound').click()
        assert page.evaluate('player.muted')
        q('#sound').click()
        for cb in q('.cut input').all():cb.uncheck()
        expect(q('#render')).to_be_disabled()
        assert order()==[]
        q('#reset').click()
        q('.cut .up').nth(2).click()
        q('.cut .up').nth(1).click()
        assert order()==[3,1,2]
        q('#undo').click()
        assert order()==[1,3,2]
        q('#redo').click()
        assert order()==[3,1,2]
        q('#track button').nth(0).click()
        expect(q('#mode')).to_contain_text('03')
        settled()
        snap('order')
        page.evaluate('''()=>{document.getElementById("render").click();document.getElementById("cancel").click()}''')
        expect(q('#status')).to_contain_text('已取消')
        expect(q('#downloads')).to_be_hidden()
        print('Playback, selection, order, undo/redo, cancellation OK')
        q('#render').click()
        expect(q('#downloads')).to_be_visible()
        expect(q('#mode')).to_have_text('成片预览')
        settled()
        assert abs(page.evaluate('player.duration')-9.28)<.002
        q('#track button').nth(1).click()
        check_cut(3.8)
        snap('done')
        srt=verify_archive(download('zip'),[3,1,2],[0,3800,6480],9280,
                           opt.screens/'night-mix.mp4' if opt.screens and (opt.screens/'night-mix.mp4').exists() else None)
        assert srt==download('srt')
        q('#pick').set_input_files({'name':'broken.zip','mimeType':'application/zip','buffer':b'X'*98})
        expect(q('#status')).to_have_class('error')
        assert order()==[3,1,2]
        expect(q('#mp4')).to_be_enabled()
        q('.cut input').first.uncheck()
        assert order()==[1,2]
        expect(q('#downloads')).to_be_hidden()
        expect(q('#render')).to_contain_text('5.480')
        q('#render').click()
        expect(q('#downloads')).to_be_visible()
        assert "before dark" not in download('srt').decode()
        print('ZIP, SRT, seeking, failed import rollback, stale preview invalidation and subset OK')
        if opt.cloud:
            q('#pick').set_input_files(opt.cloud)
            expect(q('#count')).to_have_text('2 段 · 144 帧')
            q('.cut .up').nth(1).click()
            q('#render').click()
            expect(q('#downloads')).to_be_visible()
            settled()
            assert abs(page.evaluate('player.duration')-5.76)<.002
            q('#track button').nth(1).click()
            check_cut(2.92)
            snap('cloud')
            raw=download('mp4')
            if opt.screens and (opt.screens/'cloud-mix.mp4').exists():
                assert raw==(opt.screens/'cloud-mix.mp4').read_bytes()
            print('Portrait original ZIP, new cut at 2.92 s, MP4 download OK')
        assert not errors,errors
        print('PASS offline browser without external requests')
    except Exception:
        print(q('#status').text_content(),q('#summary').text_content(),errors)
        raise
    finally:
        browser.close()
