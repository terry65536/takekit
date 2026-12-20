"""Compare several offline review receipts, using the previous release's samples."""
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
import json
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
EX = ROOT / 'examples'


def check(browser, temp, capture=lambda *args: None):
    t = browser.new_page(viewport={'width': 1440, 'height': 960}, accept_downloads=True)
    issues = []
    t.on('pageerror', lambda e: issues.append(str(e)))
    t.on('request', lambda r: issues.append(r.url) if r.url.startswith(('https:', 'http:')) else None)
    t.set_default_timeout(12000)
    q = t.frame_locator('#tool-0').locator
    t.goto((ROOT / 'studio.html').as_uri())
    expect(q('#clock')).to_contain_text('01:04', timeout=40000)
    t.locator('#projectFile').set_input_files(EX / 'Cloud-Pass-review.takekit')
    t.locator('#confirmProject').click()
    expect(t.locator('#projectDialog')).to_be_hidden(timeout=40000)
    expect(t.locator('#notice')).to_be_hidden(timeout=10000)
    expect(q('#receiptOpen')).to_be_visible()
    ok = EX / 'Cloud-Pass-approved.json'
    notes = EX / 'Cloud-Pass-feedback.json'

    def inspect(files, summary):
        q('#receiptFile').set_input_files(files)
        expect(q('#handoffInfo')).to_contain_text(summary)

    def count(n):
        expect(q('#reviewTotal')).to_have_text(f'{n} / 2 已核对')

    capture(t, q, 'home', '#reviewCard')
    with t.expect_file_chooser() as chooser:
        q('#receiptOpen').click()
    assert chooser.value.is_multiple()
    chooser.value.set_files([ok, notes])
    expect(q('#handoffInfo')).to_contain_text('1 处意见分歧')
    count(0)
    expect(q('#handoffRows .handoffRow')).to_have_count(2)
    expect(q('#handoffRows input')).to_have_count(1)
    expect(q('#handoffConfirm')).to_be_disabled()
    expect(q('[data-status=conflict] input')).to_have_count(0)
    expect(q('[data-status=conflict] p')).to_contain_text('偏左')
    capture(t, q, 'compare', '#handoffBox')
    q('#handoffSummary').click()
    expect(q('#handoffFiles')).to_contain_text('Cloud-Pass-approved.json')
    capture(t, q, 'sources', '#handoffBox')
    for width in (320, 360, 390, 480, 540, 680, 768, 920, 1440):
        t.set_viewport_size({'width': width, 'height': 960})
        for selector in ['#batchBox', '#reviewCard', '#handoffBox', '#handoffRows']:
            dims = q(selector).evaluate('e=>[e.clientWidth,e.scrollWidth]')
            assert dims[1] <= dims[0]+1, (width, selector, dims)
        if width == 390:
            capture(t, q, 'mobile', '#handoffBox')
    q('#handoffSummary').click()
    q('#handoffRows input').check()
    expect(q('#handoffConfirm')).to_be_enabled()
    capture(t, q, 'choose', '#handoffBox')
    q('#handoffTabs button').nth(2).click()
    expect(q('#handoffRows .handoffRow')).to_have_count(1)
    expect(q('#handoffConfirm')).to_be_hidden()
    capture(t, q, 'focus', '#handoffBox')
    with t.expect_download() as d:
        q('#handoffReport').click()
    report = d.value.path().read_text(encoding='utf-8-sig')
    assert '31–53 帧' in report and '106–131 帧' in report and '#2　需调整' in report
    assert '偏左' in report and '.json' not in report and 'binding' not in report
    capture(t, q, 'report', report)
    q('#handoffTabs button').first.click()
    expect(q('#handoffRows input')).to_be_checked()
    q('[data-status=conflict] button').click()
    expect(q('#batchSeek')).to_have_value('117')
    count(0)
    capture(t, q, 'locate', '#batchScreen')
    q('#receiptAgain').click()
    expect(q('#handoffRows input')).not_to_be_checked()
    q('#handoffSelect').click()
    q('#handoffConfirm').click()
    count(1)
    capture(t, q, 'result', '#reviewCard')
    q('#batchSaveProject').click()
    with t.expect_download() as save:
        q('#movieConfirm').click()
    with ZipFile(save.value.path()) as z, ZipFile(EX / 'Cloud-Pass-review.takekit') as original:
        assert z.read('movie.mp4') == original.read('movie.mp4')
        state = json.loads(z.read('project.json'))['tools'][0]['state']
        assert [row['motion']['estimates'][0]['reviewedFor'] for row in state['batch']['rows'][:2]] == ['9:16', None]
        assert '偏左' not in str(state)
    inspect([notes, ok], '0 处可应用')
    expect(q('#handoffRows [data-status=same]')).to_have_count(1)
    q('#handoffClose').click()
    q('#receiptUndo').click()
    count(0)

    # Identical basenames, incomplete sets and comments that look like markup.
    copy = temp / ok.name
    doc = json.loads(notes.read_text(encoding='utf8'))
    second = doc['items'][1]
    second['note'] = '<i>镜头</i>\n先看这里'
    doc['items'] = [second]
    copy.write_text(json.dumps(doc), encoding='utf8')
    inspect([ok, copy], '1 处意见分歧')
    expect(q('#handoffRows [data-status=missing]')).to_have_count(1)
    expect(q('#handoffRows input')).to_have_count(0)
    expect(q('#handoffRows p i')).to_have_count(0)
    expect(q('#handoffRows p')).to_contain_text('<i>镜头</i>')
    q('#handoffClose').click()
    copy.write_text('not valid', encoding='utf8')
    inspect([ok, copy], '未应用')
    expect(q('#handoffHint')).to_contain_text('第 2 份')
    expect(q('#handoffReport')).to_be_hidden()
    q('#handoffClose').click()
    q('#receiptAgain').click()
    expect(q('#handoffRows [data-status=missing]')).to_have_count(1)
    q('#handoffClose').click()

    # Adding stale rows exercises the pager without creating valid approvals.
    doc['items'] = [dict(second, line=i) for i in range(3, 29)]
    copy.write_text(json.dumps(doc), encoding='utf8')
    inspect([ok, copy], '共 28 处')
    expect(q('#handoffRows .handoffRow')).to_have_count(24)
    q('#handoffNext').click()
    expect(q('#handoffRows .handoffRow')).to_have_count(4)
    expect(q('#handoffRows button')).to_have_count(0)
    q('#handoffPrev').click()
    expect(q('#handoffRows input')).to_have_count(0)
    q('#handoffClose').click()
    q('#line-001').click()
    q('#batchCurve').select_option('smooth')
    inspect([ok, notes], '0 处可应用')
    expect(q('#handoffRows [data-status=stale]')).to_have_count(1)
    expect(q('#handoffRows [data-status=conflict]')).to_have_count(1)
    expect(q('#handoffConfirm')).to_be_hidden()
    q('#handoffClose').click()
    q('#batchUndo').click()
    inspect(ok, '2 处可应用')
    expect(q('#handoffPanel')).to_be_hidden()
    q('#handoffClose').click()
    count(0)
    assert not issues, issues
    print('OK joint review preview, filters, plain text, pager, locate, save, undo, errors, mobile and single mode')


if __name__ == '__main__':
    with TemporaryDirectory() as temp, sync_playwright() as p:
        browser = p.chromium.launch(channel='chrome', headless=True, args=['--mute-audio'])
        try:
            check(browser, Path(temp))
        finally:
            browser.close()
