"""Exercise real decoding and pointer input on the bundled occlusion example."""
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
import json
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
# Source pixels in the original 1280x720 clip, indexed from zero.
markers = {16: (327, 269), 65: (941, 262), 89: (947, 236), 140: (393, 215)}


def exercise(page, folder):
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('request', lambda r: errors.append(r.url) if r.url.startswith(('http:', 'https:')) else None)
    page.set_default_timeout(30000)
    q = page.frame_locator('#tool-0').locator
    art = q('#followArt')

    def load(project):
        page.goto((root / 'studio.html').as_uri())
        expect(q('#clock')).to_contain_text('01:04', timeout=45000)
        page.locator('#projectFile').set_input_files(project)
        page.locator('#confirmProject').click()
        expect(page.locator('#projectDialog')).to_be_hidden(timeout=45000)
        expect(q('#batchGuide')).to_be_visible()
        expect(page.locator('#notice')).to_be_hidden(timeout=10000)

    def move(sel, n):
        q(sel).evaluate('(e,n)=>{e.value=n;e.dispatchEvent(new Event("input",{bubbles:true}))}', n)

    def pick(n):
        expect(q('#followAt')).to_have_text(f'第 {n+1} 帧')
        expect(art).to_have_attribute('data-ready', 'true')
        box = art.bounding_box()
        x, y = markers[n]
        art.click(position={'x': x * box['width'] / 1280, 'y': y * box['height'] / 720})
        expect(q('#followRun')).to_be_enabled()

    def analyze():
        q('#followRun').click()
        expect(q('#followProgress')).to_be_hidden(timeout=60000)
        expect(q('#followKind')).to_have_text('未匹配')
        expect(q('#followApply')).to_be_hidden()

    def count():
        return art.evaluate('()=>window.decodeCount')

    load(root / 'examples/Cloud-Pass-start.takekit')
    art.evaluate('''()=>{window.decodeCount=0;window.VideoDecoder=new Proxy(VideoDecoder,{
        construct(c,args){window.decodeCount++;return new c(...args)}})}''')
    # Start on opposite sides of the occlusion in the two shots.
    for row, first, seed, resume in [(1, 6, 16, 65), (2, 78, 140, 89)]:
        q(f'#line-{row:03}').click()
        move('#batchSeek', seed)
        q('#batchFollow').click()
        pick(seed)
        before = count()
        analyze()
        expect(q('#followBridge')).to_be_hidden()
        assert count() == before + 1
        initial = q('#followRail i[data-kind="missing"]').count()
        assert initial > 1
        move('#followSeek', seed - first)
        expect(q('#followKind')).to_have_text('手动选点')
        expect(q('#followRun')).to_be_hidden()
        q('#followNext').click()
        expect(q('#followKind')).to_have_text('未匹配')
        move('#followSeek', resume - first)
        pick(resume)
        if row == 1:
            q('#followRun').evaluate("b=>{b.click();document.getElementById('followCancel').click()}")
            expect(q('#followNote')).to_contain_text('已取消')
            expect(q('#followRail i[data-kind="missing"]')).to_have_count(initial)
            expect(q('#followBack')).to_be_hidden()
        analyze()
        expect(q('#followBridge')).to_be_visible()
        missing = q('#followRail i[data-kind="missing"]').count()
        assert 0 < missing < initial
        if row == 1:
            q('#followBack').click()
            expect(q('#followRail i[data-kind="missing"]')).to_have_count(initial)
            expect(q('#followBridge')).to_be_hidden()
            pick(resume)
            analyze()
        q('#followBridge').click()
        expect(q('#followKind')).to_have_text('按时间估算')
        expect(q('#followRail i[data-kind="estimated"]')).to_have_count(missing)
        expect(q('#followRail i[data-kind="anchor"]')).to_have_count(2)
        expect(q('#followApply')).to_be_visible()
        q('#followBack').click()
        expect(q('#followApply')).to_be_hidden()
        expect(q('#followRail i[data-kind="missing"]')).to_have_count(missing)
        q('#followBridge').click()
        assert count() == before + 1
        q('#followApply').click()
        expect(q('#batchGraph')).to_be_visible()
        assert 4 <= q('#batchDots i').count() <= 24

    saved = folder / 'test.takekit'
    q('#batchSaveProject').click()
    with page.expect_download() as event:
        q('#movieConfirm').click()
    event.value.save_as(saved)
    with ZipFile(saved) as z:
        rows = json.loads(z.read('project.json'))['tools'][0]['state']['batch']['rows']
        for row, anchors in zip(rows, [{16, 65}, {89, 140}]):
            keys = row['motion']['keys']
            assert anchors <= {k['frame'] for k in keys}
            assert all(set(k) == {'frame', 'stamp', 'pan'} for k in keys)
    q('#batchUndo').click()
    expect(q('#batchGraph')).to_be_hidden()
    load(saved)
    expect(q('#batchGraph')).to_be_visible()
    prior = q('#batchKeys').inner_text()
    q('#batchFollow').click()
    pick(140)
    analyze()
    q('#followRedo').click()
    expect(q('#followReview')).to_be_hidden()
    expect(q('#followAt')).to_have_text('第 141 帧')
    q('#followCancel').click()
    assert q('#batchKeys').inner_text() == prior
    assert not errors, errors
    print('OK recovery in both directions, one decode per line, cancel, undo, reset, save and reopen')


if __name__ == '__main__':
    with TemporaryDirectory() as folder, sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', headless=True, args=['--mute-audio'])
        try:
            exercise(browser.new_page(viewport=dict(width=1440, height=960)), Path(folder))
        finally:
            browser.close()
