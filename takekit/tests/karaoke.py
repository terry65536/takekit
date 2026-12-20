"""Exercise the standalone export UI, the other TakeKit editor and FFmpeg's ASS renderer."""
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
from io import BytesIO
import subprocess
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
EX = ROOT / 'examples'
SAMPLE = EX / 'Night-Ferry-tapped.lrc'


def render(ass, tmp, duration=3):
    # Use an independent renderer with a black background and no audio or online font service.
    (tmp / 'test.ass').write_bytes(ass)
    w, h = 480, 270
    buf = subprocess.check_output([
        'ffmpeg', '-v', 'error', '-threads', '2', '-f', 'lavfi', '-i',
        f'color=black:s={w}x{h}:d={duration}:r=10', '-vf', 'ass=test.ass',
        '-threads', '1', '-pix_fmt', 'rgb24', '-f', 'rawvideo', 'pipe:1'
    ], cwd=tmp, creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
    stride = w*h*3
    assert len(buf) == stride*duration*10

    def counts(i):
        b = buf[i*stride:(i+1)*stride]
        gold = sum(r > 175 and g > 140 and blue < 150 for r, g, blue in zip(b[::3], b[1::3], b[2::3]))
        return sum(r > 160 for r in b[::3]), gold
    return counts


def test(t, tmp):
    errors = []
    t.on('pageerror', lambda err: errors.append(str(err)))
    t.on('request', lambda r: errors.append(r.url) if r.url.startswith(('http:', 'https:')) else None)
    t.set_default_timeout(15000)
    t.goto((ROOT / 'soundstage/index.html').as_uri())
    q = t.locator

    def save(button):
        with t.expect_download() as d:
            q(button).click()
        return d.value.path().read_bytes()

    def slide(selector, ms):
        q(selector).evaluate('(s,n)=>{s.value=n;s.dispatchEvent(new Event("input"))}', ms)

    expect(q('#clock')).to_contain_text('01:04', timeout=30000)
    q('#lyricOpen').click()
    expect(q('#karaOpen')).to_be_disabled()
    q('#lyricFile').set_input_files(SAMPLE)
    expect(q('#karaOpen')).to_be_enabled()
    slide('#lyricSeek', 4660)
    q('#karaOpen').click()
    expect(q('#karaText')).to_contain_text(r'{\kf51}一艘')
    for width in (320, 360, 390, 720, 768, 840, 900, 1024, 1440):
        t.set_viewport_size(dict(width=width, height=920))
        for sel in ['#karaBox', '#lyricBox']:
            assert q(sel).evaluate('e=>e.scrollWidth<=e.clientWidth'), (width, sel)
    q('#karaPlay').click()
    expect(q('#karaPlay')).to_have_text('暂停')
    q('#karaPlay').click()
    expect(q('#karaPlay')).to_have_text('试听')
    slide('#karaSeek', 3100)
    expect(q('#karaCount')).to_have_text('间奏')
    raw = save('#karaZip')
    assert raw == save('#karaZip')
    with ZipFile(BytesIO(raw)) as z:
        assert z.testzip() is None and len(z.namelist()) == 5
        assert z.read('Lyrics.lrc').decode() == SAMPLE.read_text(encoding='utf8')
        assert z.read('Lyrics.srt').decode() == (EX / 'night.bilingual.srt').read_text(encoding='utf8')
        for i, size in enumerate(['1920x1080', '1080x1920', '1080x1080']):
            q('#karaAspect button').nth(i).click()
            ass = save('#karaSave')
            assert z.read('Lyrics-'+size+'.ass') == ass
            assert ass.count(b'Dialogue:') == 6 and ass.count(b'\\kf') == 11
            w, h = [int(x) for x in size.split('x')]
            assert q('#karaArt').evaluate('a=>[a.width,a.height]') == [w, h]
            assert 'PlayResX: '+str(w) in ass.decode() and 'PlayResY: '+str(h) in ass.decode()
    q('#karaAspect button').first.click()
    q('#karaFirst').select_option('1')
    q('#karaLast').select_option('0')
    expect(q('#karaZip')).to_be_disabled()
    expect(q('#karaSave')).to_be_disabled()
    expect(q('#karaStatus')).to_contain_text('末句')
    q('#karaLast').select_option('1')
    q('#karaZero').check()
    expect(q('#karaSource')).to_contain_text('00:03.200')
    slide('#karaSeek', 1460)
    expect(q('#karaClock')).to_have_text('00:01.460')
    with ZipFile(BytesIO(save('#karaZip'))) as z:
        srt, lrc, ass = (z.read('Lyrics'+ext) for ext in ['.srt', '.lrc', '-1920x1080.ass'])
        assert b'00:00:00,000 --> 00:00:02,800' in srt
        assert lrc.startswith('[00:00.000]一艘<00:00.510>'.encode())
        assert b'0:00:00.00,0:00:02.80' in ass
        counts = render(ass, tmp)
        assert counts(1)[0] > 100 and counts(28)[0] == 0
        assert counts(1)[1] < counts(12)[1] < counts(26)[1]
    q('#karaBoth').uncheck()
    q('#karaEffect button').nth(1).click()
    q('#karaPosition button').nth(1).click()
    middle = save('#karaSave')
    assert b'{\\pos(960,540)}{\\k51}' in middle and b'A small boat' not in middle
    q('#karaAll').click()
    expect(q('#karaZero')).not_to_be_checked()
    q('#karaClose').click()
    expect(q('#lyricClock')).to_have_text('00:04.660')
    expect(q('#lyricText')).to_have_value(SAMPLE.read_text(encoding='utf8'))

    # Bad input never produces a stale download.
    q('#lyricText').fill(r'[00:01]{\pos(30,40)}unsafe')
    q('#karaOpen').click()
    expect(q('#karaStatus')).to_contain_text('第 1 句')
    expect(q('#karaZip')).to_be_disabled()
    q('#karaClose').press('Escape')
    q('#lyricText').fill('[00:00]<00:00.500>AB<00:01.200><00:01.700>CD<00:02.300>\n[00:02.600]')
    q('#karaOpen').click()
    expect(q('#karaBoth')).to_be_disabled()
    counts = render(save('#karaSave'), tmp)
    assert counts(2)[0] > 30 and counts(2)[1] < 5, counts(2)
    assert counts(14)[1] > 10 and counts(24)[1] > counts(14)[1] + 10
    assert counts(26) == (0, 0)
    q('#karaClose').click()
    q('#lyricFile').set_input_files(dict(name='clip.lrc', mimeType='text/plain', buffer=lrc))
    expect(q('#lyricStatus')).to_contain_text('1 句含词时间')
    q('#beatOpen').click()
    expect(q('#beatWords span')).to_have_text(['0.510 s', '1.210 s', '2.260 s', '2.680 s'])
    q('#beatCancel').click()
    q('#lyricCancel').click()
    t.goto((ROOT / 'cueruler/index.html').as_uri())
    q('#file').set_input_files(dict(name='clip.srt', mimeType='text/plain', buffer=srt))
    expect(q('#total')).to_have_text('1')
    assert save('#srt').replace(b'\r', b'') == srt
    assert not errors, errors
    print('OK 3 ASS sizes, nine viewports, 5 files, native libass, offsets, rollback, LRC/SRT reimport.')


if __name__ == '__main__':
    with TemporaryDirectory() as tmp, sync_playwright() as p:
        b = p.chromium.launch(channel='chrome', headless=True, args=['--mute-audio'])
        try:
            test(b.new_page(accept_downloads=True), Path(tmp))
        finally:
            b.close()
