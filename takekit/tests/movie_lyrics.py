"""Real WebCodecs round trip with B-frames, variable timestamps, silent portrait and a failed file replacement."""
from pathlib import Path
from tempfile import TemporaryDirectory
import json
import subprocess
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]


def call(*args):
    return subprocess.check_output(list(map(str, args)), creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))


def times(path, kind):
    packets = json.loads(call('ffprobe', '-v', 'error', '-select_streams', kind, '-show_packets',
                              '-show_entries', 'packet=pts_time', '-of', 'json', path))['packets']
    return sorted(round(float(p['pts_time'])*1e6) for p in packets)


def test(page, folder, portrait):
    w, h = (360, 640) if portrait else (640, 360)
    tracks = [] if portrait else ['-f', 'lavfi', '-i', 'sine=frequency=390:duration=3:sample_rate=44100',
                                  '-c:a', 'aac', '-vf', r'select=not(between(n\,30\,59)*eq(mod(n\,3)\,0))',
                                  '-fps_mode', 'vfr']
    src, dst = folder / 'test.mp4', folder / 'result.mp4'
    call('ffmpeg', '-v', 'error', '-f', 'lavfi', '-i',
         f'color=c=0x131421:s={w}x{h}:r={24 if portrait else 30}:d=3',
         *tracks, '-c:v', 'libx264', '-threads', 2, '-bf', 3, '-movflags', '+faststart', src)
    stamp = times(src, 'v')
    if not portrait:
        assert len(stamp) == 80 and max(b-a for a, b in zip(stamp, stamp[1:])) > 60000
    else:
        assert len(stamp) == 72
    q = page.locator
    page.set_default_timeout(15000)
    page.goto((ROOT / 'soundstage/index.html').as_uri())
    expect(q('#clock')).to_contain_text('01:04', timeout=30000)
    q('#lyricOpen').click()
    lyric = ('[00:00.300]SUN<00:00.719>SET<00:01.200>\n[00:00.300]Sunset\n[00:01.400]\n'
             '[00:02.000]SEA<00:02.253>SIDE<00:02.654>\n[00:02.000]Seaside\n[00:02.800]')
    q('#lyricText').fill(lyric)
    q('#karaOpen').click()
    q('#karaMovie').click()
    expect(q('#mixSave')).to_be_disabled()
    if portrait:
        page.evaluate("""data=>{
          const drop=new DataTransfer();
          drop.items.add(new File([new Uint8Array(data)],'test.mp4',{type:'video/mp4'}));
          window.dispatchEvent(new DragEvent('drop',{dataTransfer:drop}));
        }""", list(src.read_bytes()))
    else:
        q('#mixFile').set_input_files(src)
    expect(q('#mixName')).to_have_text('test.mp4')
    expect(q('#mixTrack')).to_contain_text('无声' if portrait else 'AAC')
    expect(q('#mixPng')).to_be_enabled()
    assert q('#mixArt').evaluate('c=>[c.width,c.height]') == [w, h]
    for width in (320, 360, 390, 720, 768, 840, 900, 1024, 1440):
        page.set_viewport_size(dict(width=width, height=920))
        assert q('#mixBox').evaluate('d=>d.scrollWidth<=d.clientWidth'), width
    q('#mixFile').set_input_files(dict(name='bad.mp4', mimeType='video/mp4', buffer=b'broken video'))
    expect(q('#mixStatus')).to_contain_text('已保留')
    expect(q('#mixName')).to_have_text('test.mp4')
    expect(q('#mixSave')).to_be_enabled()
    q('#mixPlay').click()
    expect(q('#mixPlay')).to_have_text('暂停')
    q('#mixPlay').click()

    def jump(i):
        q('#mixSeek').evaluate('(s,i)=>{s.value=i;s.dispatchEvent(new Event("input"))}', i)
        expect(q('#mixFrame')).to_have_text(f'{i+1} / {len(stamp)} 帧')
        expect(q('#mixPng')).to_be_enabled()

    jump(0)
    expect(q('#mixPrev')).to_be_disabled()
    expect(q('#mixCaption')).to_contain_text('无歌词')
    q('#mixNext').click()
    expect(q('#mixFrame')).to_have_text(f'2 / {len(stamp)} 帧')
    jump(5)
    q('#mixAlign').click()
    expect(q('#mixOffset')).to_have_value(str(stamp[5]//1000-300))
    expect(q('#mixCaption')).to_contain_text('SUNSET')
    q('#mixPrev').click()
    expect(q('#mixCaption')).to_contain_text('无歌词')
    q('#mixOffset').fill('0.5')
    expect(q('#mixSave')).to_be_disabled()
    q('#mixOffset').fill('3100')
    expect(q('#mixStatus')).to_contain_text('没有对应画面')
    expect(q('#mixSave')).to_be_disabled()
    q('#mixOffset').fill('-600')
    expect(q('#mixStatus')).to_contain_text('截短')
    q('#mixReset').click()
    jump(16)
    q('#mixCompare').click()
    expect(q('#mixSave')).to_be_disabled()
    expect(q('#mixPng')).to_be_disabled()
    q('#mixCompare').click()
    q('#mixPlate').check()
    q('#mixPositions button').nth(1).click()
    q('#mixSize').evaluate('s=>{s.value=125;s.dispatchEvent(new Event("input"))}')
    expect(q('#mixSizeRead')).to_have_text('125%')
    q('#mixLate').click()
    expect(q('#mixOffset')).to_have_value('100')
    with page.expect_download() as d:
        q('#mixPng').click()
    assert d.value.suggested_filename == 'test.lyrics.png'
    assert d.value.path().read_bytes().startswith(b'\x89PNG')
    downloads = []
    page.on('download', lambda item: downloads.append(item.suggested_filename))
    page.evaluate("()=>{document.querySelector('#mixSave').click();document.querySelector('#mixClose').click()}")
    expect(q('#mixStatus')).to_contain_text('已取消导出')
    expect(q('#mixSave')).to_be_enabled()
    with page.expect_download(timeout=90000) as d:
        q('#mixSave').click()
    d.value.save_as(dst)
    assert downloads == ['test.lyrics.mp4']
    expected = [400000 <= us < 1500000 or 2100000 <= us < 2900000 for us in stamp]
    expect(q('#mixStatus')).to_contain_text(f'{sum(expected)} 帧含歌词')
    assert times(dst, 'v') == stamp
    if portrait:
        assert not times(dst, 'a')
    else:
        def aac(path):
            return call('ffmpeg', '-v', 'error', '-i', path, '-map', '0:a', '-c', 'copy', '-f', 'adts', '-')
        assert aac(src) == aac(dst) and times(src, 'a') == times(dst, 'a')
    raw = call('ffmpeg', '-v', 'error', '-threads', 2, '-i', dst, '-an', '-vf', 'scale=240:180',
               '-fps_mode', 'passthrough', '-pix_fmt', 'gray', '-f', 'rawvideo', '-')
    n = 240*180
    assert len(raw) == len(stamp)*n
    for i, on in enumerate(expected):
        frame = raw[i*n:(i+1)*n]
        assert (max(frame[60*240:120*240]) > 115) == on, (i, stamp[i])
        assert max(frame[:40*240]) < 100 and max(frame[140*240:]) < 100
    q('#mixClose').press('Escape')
    expect(q('#karaBox')).to_be_visible()
    q('#karaClose').click()
    expect(q('#lyricText')).to_have_value(lyric)
    print(f'OK {w}x{h}, {len(stamp)} timestamps, {sum(expected)} frames with lyrics, audio, recovery and cancellation.')


if __name__ == '__main__':
    with sync_playwright() as p:
        b = p.chromium.launch(channel='chrome', headless=True, args=['--mute-audio'])
        errors = []
        try:
            for portrait in (False, True):
                with TemporaryDirectory() as temp:
                    page = b.new_page(accept_downloads=True)
                    page.on('pageerror', lambda err: errors.append(str(err)))
                    page.on('request', lambda r: errors.append(r.url) if r.url.startswith(('http:', 'https:')) else None)
                    test(page, Path(temp), portrait)
                    page.close()
            assert not errors, errors
        finally:
            b.close()
