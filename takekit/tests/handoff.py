"""End-to-end offline handoff. All downloads go to a temporary directory."""
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
import json
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
EXAMPLES = ROOT / 'examples'


def check(browser, temp):
    issues = []
    def tab():
        p = browser.new_page(viewport=dict(width=1440, height=960), accept_downloads=True)
        p.on('pageerror', lambda e: issues.append(str(e)))
        p.on('request', lambda r: issues.append(r.url) if r.url.startswith(('https:', 'http:')) else None)
        p.set_default_timeout(20000)
        return p

    page = tab()
    q = page.frame_locator('#tool-0').locator
    def load():
        page.goto((ROOT / 'studio.html').as_uri())
        expect(q('#clock')).to_contain_text('01:04', timeout=40000)
        page.locator('#projectFile').set_input_files(EXAMPLES / 'Cloud-Pass-review.takekit')
        page.locator('#confirmProject').click()
        expect(page.locator('#projectDialog')).to_be_hidden(timeout=40000)
        expect(page.locator('#notice')).to_be_hidden(timeout=10000)
        expect(q('#reviewBuild')).to_be_visible()

    def save(owner, button, name):
        dest = temp / name
        with owner.expect_download(timeout=120000) as d:
            button.click()
        d.value.save_as(dest)
        return dest

    def inspect(file, text):
        q('#receiptFile').set_input_files(file)
        expect(q('#handoffInfo')).to_contain_text(text)

    def count(n):
        expect(q('#reviewTotal')).to_have_text(f'{n} / 2 已核对')

    load()
    count(0)
    q('#reviewBuild').click()
    expect(q('#handoffRows .handoffRow')).to_have_count(2)
    q('#handoffConfirm').evaluate("b=>{b.click();document.getElementById('batchClose').click()}")
    expect(q('#batchProgress')).to_be_hidden(timeout=40000)
    expect(q('#batchStatus')).to_contain_text('取消')
    count(0)
    q('#batchRows input').nth(0).uncheck()
    q('#reviewBuild').click()
    expect(q('#handoffInfo')).to_contain_text('1 条短片')
    expect(q('#handoffRows')).to_contain_text('第 2 句')
    single = save(page, q('#handoffConfirm'), 'single.html')
    other = tab()
    v = other.locator
    other.goto(single.as_uri())
    expect(v('#play')).to_be_enabled()
    expect(v('#rows button')).to_have_count(1)
    expect(v('#clip-1')).to_have_count(0)
    expect(v('#clip-2')).to_have_count(1)
    expect(v('#original')).to_contain_text('106–131')
    html = single.read_text(encoding='utf8')
    assert 'Cloud-Pass.mp4' not in html and 'project.json' not in html
    v('#pass').click()
    raw = '<b>Text only</b> & 气球'
    v('#note').fill(raw)
    passed = save(other, v('#download'), 'passed.json')
    assert passed.stat().st_size < 1000
    other.reload()
    v('#resume').set_input_files(passed)
    expect(v('#note')).to_have_value(raw)
    expect(v('#pass')).to_have_attribute('aria-pressed','true')
    v('#resume').set_input_files(EXAMPLES/'Cloud-Pass-feedback.json')
    expect(v('#error')).to_contain_text('不匹配')
    expect(v('#note')).to_have_value(raw)
    inspect(passed, '1 处可应用')
    expect(q('#handoffRows p')).to_have_text(raw)
    expect(q('#handoffRows p b')).to_have_count(0)
    q('#handoffClose').click()
    count(0)
    q('#receiptAgain').click()
    expect(q('#handoffConfirm')).to_be_enabled()
    q('#handoffConfirm').click()
    count(1)
    inspect(passed, '0 处可应用')
    expect(q('#handoffRows [data-status=same]')).to_have_count(1)
    q('#handoffClose').click()
    q('#receiptUndo').click()
    count(0)
    expect(q('#reviewList option').nth(2)).to_contain_text('106–131')
    q('#line-002').click()
    expect(q('#batchDots i')).to_have_count(8)
    q('#line-001').click()
    expect(q('#batchDots i')).to_have_count(9)
    malformed = temp/'bad.json'
    malformed.write_text('{"format":"old"}',encoding='utf8')
    inspect(malformed, '未应用')
    expect(q('#handoffConfirm')).to_be_hidden()
    q('#handoffClose').click()
    count(0)
    q('#batchRows input').nth(0).check()
    # Edit only the first path. The second line must remain eligible.
    q('#line-001').click()
    q('#batchCurve').select_option('smooth')
    inspect(EXAMPLES/'Cloud-Pass-approved.json','1 处版本不符')
    expect(q('#handoffRows [data-status=stale] input')).to_have_count(0)
    expect(q('#handoffRows input')).to_have_count(1)
    q('#handoffClose').click()
    q('#batchUndo').click()
    inspect(EXAMPLES/'Cloud-Pass-feedback.json','1 处需调整')
    q('#handoffRows [data-status=revise] button').click()
    expect(q('#batchSeek')).to_have_value('117')
    count(0)
    inspect(EXAMPLES/'Cloud-Pass-approved.json','2 处可应用')
    q('#handoffRows input').first.uncheck()
    q('#handoffConfirm').click()
    count(1)
    q('#receiptUndo').click()
    count(0)
    q('#receiptAgain').click()
    expect(q('#handoffRows input')).to_have_count(2)
    q('#handoffConfirm').click()
    count(2)
    q('#receiptUndo').click()
    count(0)
    q('#batchSaveProject').click()
    restored = save(page, q('#movieConfirm'), 'undo.takekit')
    with ZipFile(restored) as z, ZipFile(EXAMPLES/'Cloud-Pass-review.takekit') as before:
        def paths(archive):
            state = json.loads(archive.read('project.json'))['tools'][0]['state']
            return [r['motion'] for r in state['batch']['rows']]
        assert paths(z) == paths(before)
    q('#receiptAgain').click()
    expect(q('#handoffConfirm')).to_be_enabled()
    q('#handoffConfirm').click()
    q('#batchSaveProject').click()
    saved = save(page, q('#movieConfirm'), 'merged.takekit')
    with ZipFile(saved) as z, ZipFile(EXAMPLES/'Cloud-Pass-review.takekit') as original:
        doc = json.loads(z.read('project.json'))
        rows = doc['tools'][0]['state']['batch']['rows']
        assert [r['motion']['estimates'][0]['reviewedFor'] for r in rows[:2]] == ['9:16','9:16']
        assert z.read('movie.mp4') == original.read('movie.mp4')
        assert raw not in str(doc) and 'binding' not in str(doc)
    assert not issues, issues
    print('OK offline handoff, cancel, video subset, notes, stale/repeated receipts, selective and grouped apply/undo')


if __name__ == '__main__':
    with TemporaryDirectory() as temp, sync_playwright() as pw:
        b = pw.chromium.launch(channel='chrome', headless=True, args=['--mute-audio'])
        try:
            check(b, Path(temp))
        finally:
            b.close()
