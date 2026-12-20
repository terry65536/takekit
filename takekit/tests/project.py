"""Exercise real .takekit downloads, fresh-tab recovery and a failed staged import."""
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
from binascii import crc32
import json
import struct
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
DEMO = ROOT / 'examples/Night-Ferry.takekit'


def download(t, button):
    with t.expect_download(timeout=45000) as result:
        button.click()
    return result.value.path().read_bytes()


def save(t, name, path):
    t.locator('#saveProject').click()
    expect(t.locator('#projectName')).to_be_visible()
    t.locator('#projectName').fill(name)
    path.write_bytes(download(t, t.locator('#confirmProject')))
    expect(t.locator('dialog')).to_be_hidden()
    with ZipFile(path) as z:
        assert z.testzip() is None
        return json.loads(z.read('project.json'))


def choose(t, path):
    with t.expect_file_chooser() as event:
        t.locator('#openProject').click()
    event.value.set_files(path)


def load(t, path):
    choose(t, path)
    t.locator('#confirmProject').click()
    expect(t.locator('dialog')).to_be_hidden(timeout=35000)
    expect(t.locator('#notice')).to_contain_text('已打开')


def invalid_image(blob):
    """Keep the ZIP valid, but make the last asset fail real image decoding."""
    with ZipFile(DEMO) as z:
        item = z.getinfo('cover.png')
        central = z.start_dir
    pos = item.header_offset
    data = pos + 30 + sum(struct.unpack_from('<HH', blob, pos + 26))
    junk = bytes(item.file_size)
    blob[data:data + item.file_size] = junk
    struct.pack_into('<I', blob, pos + 14, crc32(junk))
    here = blob.index(b'cover.png', central) - 46
    struct.pack_into('<I', blob, here + 16, crc32(junk))
    return blob


def exercise(browser, temp):
    errors = []
    def page():
        t = browser.new_page(accept_downloads=True, viewport=dict(width=1420, height=900))
        t.on('pageerror', lambda e: errors.append(str(e)))
        t.on('request', lambda r: errors.append(r.url)
             if r.url.startswith(('http:', 'https:', 'ws:', 'wss:')) else None)
        t.goto((ROOT / 'studio.html').as_uri())
        tools = [t.frame_locator(f'#tool-{i}') for i in range(3)]
        expect(tools[0].locator('#clock')).to_contain_text('01:04')
        return t, t.locator('[role=tab]'), *tools

    t, tab, s, c, v = page()
    s.locator('#title').fill('请保留这首歌')
    draft = temp / 'only-sound.takekit'
    doc = save(t, '草稿', draft)
    assert doc['tools'][1:] == [None, None]
    choose(t, DEMO)
    expect(t.locator('#confirmProject')).to_be_visible()
    for width in (320, 360, 740, 768, 940, 1280):
        t.set_viewport_size(dict(width=width, height=790))
        assert t.evaluate("document.body.scrollWidth<=innerWidth")
        assert t.locator('dialog').evaluate("d=>d.scrollWidth<=d.clientWidth")
    t.locator('#cancelProject').click()
    bad = temp / 'broken.takekit'
    bad.write_bytes(DEMO.read_bytes()[:-1])
    choose(t, bad)
    expect(t.locator('#summary')).to_contain_text('已保留')
    t.locator('#cancelProject').click()
    bad.write_bytes(invalid_image(bytearray(DEMO.read_bytes())))
    with ZipFile(bad) as z:
        assert z.testzip() is None
    choose(t, bad)
    t.locator('#confirmProject').click()
    expect(t.locator('#summary')).to_contain_text('无法解码工程中的配图', timeout=35000)
    t.locator('#cancelProject').click()
    expect(s.locator('#title')).to_have_value('请保留这首歌')
    expect(t.locator('iframe')).to_have_count(1)
    load(t, DEMO)
    expect(tab.nth(2)).to_have_attribute('aria-selected', 'true')
    expect(v.locator('#title')).to_have_value('夜航\n落日之后')
    expect(c.locator('#mediaClock')).to_have_text('00:00:04,200')
    expect(c.locator('#lineY')).to_have_value('59')
    expect(c.locator('#burnThemes button').last).to_have_attribute('aria-pressed', 'true')
    expect(s.locator('#clock')).to_contain_text('00:04')
    tab.nth(0).click()
    with ZipFile(DEMO) as z:
        source = z.read('sound.wav')
    s.locator('#file').set_input_files(dict(name='自备音源.wav', mimeType='audio/wav', buffer=source))
    expect(s.locator('#clock')).to_contain_text('01:04')
    s.locator('#title').fill('改编曲')
    s.locator('#artist').fill('TakeKit / 试音')
    s.locator('#gain').fill('147')
    s.locator('#still').check()
    s.locator('#themes button').nth(1).click()
    s.locator('#seek').fill('7')
    expect(s.locator('#clock')).to_contain_text('00:07')
    tab.nth(1).click()
    c.locator('.entry .link').nth(1).click()
    t.locator('#saveProject').click()
    expect(t.locator('dialog')).to_be_hidden()
    expect(t.locator('#notice')).to_contain_text('关闭编辑')
    c.locator('#text').fill('海面上有一艘船。\n⛵')
    c.locator('#edit .primary').click()
    c.locator('#rate').fill('15')
    c.locator('#search').fill('海面上')
    srt = download(t, c.locator('#srt'))
    assert '海面上' in srt.decode()
    tab.nth(2).click()
    v.locator('#title').fill('保存了\n明天再见')
    v.locator('#formats button').last.click()
    v.locator('#guides').check()
    v.locator('#zoom').fill('178')
    v.locator('#x').fill('-17')
    covers = download(t, v.locator('#batch'))
    path = temp / 'edited.takekit'
    doc = save(t, '最终工程', path)
    with ZipFile(path) as z, ZipFile(DEMO) as demo:
        for part in ['sound.wav', 'reference.mp4', 'cover.png']:
            assert z.read(part) == demo.read(part)
    t.close()

    t, tab, s, c, v = page()
    load(t, path)
    expect(v.locator('#title')).to_have_value('保存了\n明天再见')
    expect(v.locator('#guides')).to_be_checked()
    expect(v.locator('#zoom')).to_have_value('178')
    expect(v.locator('#x')).to_have_value('-17')
    assert download(t, v.locator('#batch')) == covers
    doc2 = save(t, '最终工程', temp / 'second.takekit')
    assert doc == doc2, (doc, doc2)
    tab.nth(1).click()
    expect(c.locator('#search')).to_have_value('海面上')
    expect(c.locator('.entry')).to_have_count(1)
    assert download(t, c.locator('#srt')) == srt
    c.locator('#burnOpen').click()
    expect(c.locator('#posRead')).to_have_text('59%')
    assert download(t, c.locator('#burnStill')).startswith(b'\x89PNG')
    c.locator('#burnClose').click()
    tab.nth(0).click()
    expect(s.locator('#clock')).to_contain_text('00:07')
    expect(s.locator('#still')).to_be_checked()
    expect(s.locator('#track')).to_have_text('自备音源.wav')
    expect(s.locator('#themes button').nth(1)).to_have_attribute('aria-pressed', 'true')
    load(t, draft)
    expect(t.locator('iframe')).to_have_count(1)
    expect(s.locator('#title')).to_have_value('请保留这首歌')
    tab.nth(1).click()
    expect(c.locator('#alerts')).to_have_text('3')
    broken_cues = temp / 'timing.takekit'
    save(t, '未校对', broken_cues)
    c.locator('#repair').click()
    load(t, broken_cues)
    expect(c.locator('#alerts')).to_have_text('3')
    assert not errors, errors
    t.close()
    print('OK: self-contained save, cancel, corrupt ZIP, staged decode failure, fresh-page resume, '
          'identical assets/SRT/5 covers, paused media, timing issues and narrow screens')


if __name__ == '__main__':
    with TemporaryDirectory() as d, sync_playwright() as p:
        browser = p.chromium.launch(channel='chrome', headless=True, args=['--mute-audio'])
        try:
            exercise(browser, Path(d))
        finally:
            browser.close()
