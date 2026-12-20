"""Local bilingual editing, independent SRT export, Studio save/load and layout."""
from io import BytesIO
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
DEMO = ROOT / 'examples'


def exercise(browser, temp):
    issues = []

    def new(path):
        t = browser.new_page(accept_downloads=True, viewport=dict(width=1440, height=960))
        t.on('pageerror', lambda err: issues.append(str(err)))
        t.on('request', lambda req: issues.append(req.url)
             if req.url.startswith(('http:', 'https:', 'ws:', 'wss:')) else None)
        t.set_default_timeout(20000)
        t.goto((ROOT / path).as_uri())
        return t

    def save(button):
        with t.expect_download(timeout=45000) as d:
            button.click()
        return d.value.path().read_bytes()

    t = new('cueruler/index.html')
    q = t.locator
    original = q('#list').inner_text()
    q('#pairOpen').click()
    q('#pairSample').click()
    expect(q('#pairStats')).to_contain_text('晚 600 ms')
    q('#pairReview').check()
    expect(q('.pairCue')).to_have_count(2)
    q('#pairAlign').click()
    expect(q('#pairOffset')).to_have_value('-600')
    expect(q('#pairBlank')).to_contain_text('没有待核对')
    assert save(q('#pairDownload')) == (DEMO / 'night.bilingual.srt').read_text(encoding='utf8').encode()
    q('#pairReview').uncheck()
    q('#pairList .translation').nth(1).click()
    for width in [320, 360, 720, 790, 1024, 1440]:
        t.set_viewport_size(dict(width=width, height=900))
        for key in ['#pairDialog', '#pairMap', 'body']:
            assert q(key).evaluate('n=>n.scrollWidth<=n.clientWidth+1'), (key, width)
    q('#pairTarget').fill('9')
    expect(q('#pairMapOK')).to_be_disabled()
    q('#pairTarget').fill('1')
    q('#pairMapOK').click()
    expect(q('.pairCue').first).to_contain_text('多句合并')
    expect(q('.pairCue').nth(1)).to_contain_text('缺译文')
    q('#pairList .translation').nth(1).click()
    q('#pairTarget').fill('0')
    q('#pairMapOK').click()
    expect(q('.pairCue')).to_have_count(4)
    expect(q('#pairStats')).to_contain_text('1译文单列')
    q('#pairReset').click()
    expect(q('.pairCue')).to_have_count(3)
    q('#pairEarlier').click()
    expect(q('#pairOffset')).to_have_value('-700')
    q('#pairLater').click()
    q('#pairOrder').select_option('ba')
    assert 'Sunset turns the sea red.\n落日' in save(q('#pairDownload')).decode()
    q('#pairOffset').fill('-1000')
    expect(q('#pairBlank')).to_contain_text('早于')
    expect(q('#pairDownload')).to_be_disabled()
    q('#pairAlign').click()
    q('#pairSideFile').set_input_files(dict(name='bad.srt',mimeType='text/plain',buffer=b'no time'))
    expect(q('#pairMessage')).to_contain_text('文件未导入')
    expect(q('#pairApply')).to_be_enabled()
    q('#pairClose').click()
    assert q('#list').inner_text() == original
    expect(q('#undo')).to_be_disabled()
    q('#pairOpen').click()
    q('#pairBaseFile').set_input_files(DEMO / 'night.srt')
    expect(q('#pairBaseName')).to_have_text('night.srt')
    q('#pairText').fill('One\nTwo')
    expect(q('#pairBlank')).to_contain_text('译文 2 行')
    expect(q('#pairApply')).to_be_disabled()
    q('#pairText').fill('One\nTwo\nThree')
    expect(q('#pairApply')).to_be_enabled()
    expect(q('#pairOffset')).to_be_disabled()
    q('#pairApply').click()
    expect(q('#filename')).to_have_text('night.bilingual.srt')
    expect(q('#list .caption').last).to_contain_text('Three')
    assert 'One' in save(q('#vtt')).decode()
    q('#undo').click()
    assert q('#list').inner_text() == original
    q('#redo').click()
    expect(q('#total')).to_have_text('3')
    q('#pairOpen').click()
    large = '\n\n'.join(f'{i+1}\n00:{i:02d},000 --> 00:{i:02d},900\nA{i}' for i in range(50))
    q('#pairBaseFile').set_input_files(dict(name='50.srt',mimeType='text/plain',buffer=large.encode()))
    expect(q('#pairBaseName')).to_have_text('50.srt')
    q('#pairText').fill('\n'.join(f'B{i}' for i in range(50)))
    expect(q('.pairCue')).to_have_count(30)
    q('#pairNext').click()
    expect(q('.pairCue')).to_have_count(20)
    assert save(q('#pairDownload')).count(b'-->') == 50
    q('#pairClose').click()
    t.close()

    t = new('studio.html')
    tabs = t.locator('[role=tab]')
    tabs.nth(1).click()
    q = t.frame_locator('#tool-1').locator
    # Studio creates the frame on demand. Wait for its controls and message port.
    q('body.joined').wait_for()
    expect(q('#total')).to_have_text('6', timeout=20000)
    q('#file').set_input_files(DEMO / 'night.srt')
    expect(q('#total')).to_have_text('3', timeout=20000)
    q('#pairOpen').click()
    q('#pairSideFile').set_input_files(DEMO / 'night.en.vtt')
    expect(q('#pairAlign')).to_be_enabled()
    tabs.last.click()
    expect(tabs.nth(1)).to_have_attribute('aria-selected', 'true')
    t.click('#saveProject')
    expect(t.locator('#projectDialog')).to_be_hidden()
    q('#pairAlign').click()
    q('#pairApply').click()
    expected = (DEMO / 'night.bilingual.srt').read_text(encoding='utf8').encode()
    assert save(q('#srt')) == expected
    t.click('#saveProject')
    project = save(t.locator('#confirmProject'))
    with ZipFile(BytesIO(project)) as z:
        assert z.testzip() is None
        doc = json.loads(z.read('project.json'))
        assert doc['version'] == 1
        assert len(doc['tools'][1]['state']['cues']) == 3
    target = temp / 'paired.takekit'
    target.write_bytes(project)
    t.close()

    t = new('studio.html')
    t.locator('#projectFile').set_input_files(target)
    t.locator('#confirmProject').click()
    expect(t.locator('#projectDialog')).to_be_hidden(timeout=50000)
    q = t.frame_locator('#tool-1').locator
    assert save(q('#srt')) == expected
    assert not issues, issues
    t.close()
    print('Pairing passed: shift, manual moves, independent cues, invalid import, TXT, SRT/VTT, '
          '6 widths, pagination, undo/redo and fresh Studio restore.')


if __name__ == '__main__':
    with TemporaryDirectory() as tmp, sync_playwright() as p:
        browser = p.chromium.launch(channel='chrome', headless=True, args=['--mute-audio'])
        try:
            exercise(browser, Path(tmp))
        finally:
            browser.close()
