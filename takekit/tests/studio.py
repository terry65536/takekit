"""Exercise the complete offline workflow, including cancellation and file hand-offs."""
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
import json
import shutil
import struct
import subprocess
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]


def exercise(t, tmp):
    errors, remote = [], []
    t.on('pageerror', lambda e: errors.append(str(e)))
    t.on('request', lambda r: remote.append(r.url)
         if r.url.startswith(('http:', 'https:', 'ws:', 'wss:')) else None)
    t.goto((ROOT / 'index.html').as_uri())
    t.locator('.launch').click()
    s, c, v = [t.frame_locator(f'#tool-{i}') for i in range(3)]
    s.locator('#sendArt').wait_for()
    s.locator('#still').check()
    s.locator('#mp4').click()
    s.locator('#from').fill('-1')
    expect(s.locator('#encode')).to_be_disabled()
    s.locator('#whole').click()
    s.locator('#encode').click()
    s.locator('#back').click()
    expect(s.locator('#message')).to_contain_text('已取消', timeout=25000)
    s.locator('#from').fill('6')
    s.locator('#to').fill('10')
    s.locator('#resolution').select_option('1280')
    expect(s.locator('#plan')).to_contain_text('100 帧')
    with t.expect_download(timeout=60000) as info:
        s.locator('#encode').click()
    mp4 = tmp / 'test.mp4'
    info.value.save_as(str(mp4))
    assert mp4.read_bytes()[4:8] == b'ftyp'
    if shutil.which('ffprobe'):
        data = json.loads(subprocess.check_output([
            'ffprobe', '-v', 'error', '-count_frames', '-show_streams', '-of', 'json', str(mp4)]))
        tracks = {x['codec_type']: x for x in data['streams']}
        assert tracks['video']['codec_name'] == 'h264'
        assert tracks['audio']['codec_name'] == 'aac'
        assert int(tracks['video']['nb_read_frames']) == 100
        assert tracks['video']['width'] == 1280
        assert all(abs(float(track['duration']) - 4) < .025 for track in tracks.values())
    s.locator('#sendMovie').click()
    c.locator('#pickStill').wait_for()
    c.locator('#search').fill('什么颜色')
    expect(c.locator('.entry')).to_have_count(1)
    c.locator('.timing').click()
    expect(c.locator('#subtitle')).to_contain_text('什么颜色')
    c.locator('#search').fill('')
    c.locator('#repair').click()
    expect(c.locator('#alerts')).to_have_text('0')
    c.locator('#undo').click()
    expect(c.locator('#alerts')).to_have_text('3')
    c.locator('#redo').click()
    expect(c.locator('#alerts')).to_have_text('0')
    c.locator('#player').evaluate('p=>p.currentTime=3.64')
    expect(c.locator('#mediaClock')).to_have_text('00:00:03,640')
    c.locator('.entry .link').nth(1).click()
    c.locator('#markstart').click()
    expect(c.locator('#start')).to_have_value('00:00:03,640')
    c.locator('#edit .primary').click()
    with t.expect_download() as text:
        c.locator('#txt').click()
    raw = text.value.path().read_text(encoding='utf8')
    assert len(raw.splitlines()) == 6 and '-->' not in raw
    c.locator('#burnOpen').click()
    c.locator('#burnCover').wait_for()
    c.locator('#burnCover').click()
    v.locator('#transform').wait_for()
    v.locator('#formats button').last.click()
    v.locator('#modes button').last.click()
    v.locator('#zoom').fill('160')
    v.locator('#formats button').first.click()
    expect(v.locator('#cropTools')).to_be_hidden()
    v.locator('#formats button').last.click()
    expect(v.locator('#zoom')).to_have_value('160')
    v.locator('#guides').check()
    with t.expect_download() as image:
        v.locator('#save').click()
    with t.expect_download() as pack:
        v.locator('#batch').click()
    with ZipFile(pack.value.path()) as archive:
        assert archive.testzip() is None
        assert len(archive.namelist()) == 5
        for w,h in [(1920,1080),(1600,1200),(1080,1440),(1080,1920),(1080,1080)]:
            data = archive.read(f'cover-{w}x{h}.png')
            assert struct.unpack('>II',data[16:24]) == (w,h)
            if w == h:
                assert image.value.path().read_bytes() == data
    for i, tool in enumerate([s,c,v]):
        t.locator('[role=tab]').nth(i).click()
        for width in [360, 768, 980, 1440]:
            t.set_viewport_size(dict(width=width, height=870))
            assert t.evaluate("document.body.scrollWidth<=innerWidth")
            assert tool.locator('body').evaluate("b=>b.scrollWidth<=innerWidth")
    expect(s.locator('#still')).to_be_checked()
    expect(c.locator('#alerts')).to_have_text('0')
    assert not errors, errors
    assert not remote, remote
    print('OK: cancel, 100 frames, A/V transfer, seek, edit, TXT, image transfer, 5-way ZIP, state and layouts')


if __name__ == '__main__':
    with TemporaryDirectory() as folder, sync_playwright() as p:
        b=p.chromium.launch(channel='chrome',headless=True,args=['--mute-audio'])
        try:
            exercise(b.new_page(accept_downloads=True),Path(folder))
        finally:
            b.close()
