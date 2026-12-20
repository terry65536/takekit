"""Offline review queue, CSV, v9 fallback and v10 round trip."""
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
from playwright.sync_api import sync_playwright, expect
import json

ROOT = Path(__file__).resolve().parents[1]
EXAMPLES = ROOT / 'examples'


def exercise(page, folder):
    errors = []
    page.set_default_timeout(35000)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('request', lambda r: errors.append(r.url) if r.url.startswith(('http:', 'https:')) else None)
    q = page.frame_locator('#tool-0').locator

    def load(project):
        page.goto((ROOT / 'studio.html').as_uri())
        expect(q('#clock')).to_contain_text('01:04', timeout=45000)
        page.locator('#projectFile').set_input_files(project)
        page.locator('#confirmProject').click()
        expect(page.locator('#projectDialog')).to_be_hidden(timeout=45000)
        expect(q('#batchGuide')).to_be_visible()
        expect(page.locator('#notice')).to_be_hidden(timeout=10000)

    def counts(done, selected):
        expect(q('#reviewTotal')).to_have_text(f'{done} / 2 已核对')
        expect(q('#reviewPending')).to_contain_text(f'待核 {selected} 段')

    load(EXAMPLES / 'Cloud-Pass-review.takekit')
    counts(0, 2)
    expect(q('#reviewMark')).to_be_disabled()
    expect(q('#reviewBands i')).to_have_count(1)
    q('#reviewNext').click()
    expect(q('#batchSeek')).to_have_value('41')
    expect(q('#reviewHint')).to_contain_text('31–53')
    q('#reviewPlay').click()
    expect(q('#batchPlay')).to_have_attribute('aria-pressed', 'true')
    q('#batchPlay').click()
    expect(q('#batchPlay')).to_contain_text('继续')
    q('#batchPlay').click()
    expect(q('#batchPlay')).to_have_attribute('aria-pressed', 'true')
    expect(q('#batchPlay')).to_have_attribute('aria-pressed', 'false', timeout=12000)
    expect(q('#batchSeek')).to_have_value('41')
    counts(0, 2)
    q('#reviewMark').click()
    counts(1, 1)
    expect(q('#reviewBands .done')).to_have_count(1)
    q('#batchPan').evaluate("s=>{s.value=58;s.dispatchEvent(new Event('input'))}")
    counts(0, 2)
    expect(q('#batchDots i')).to_have_count(10)
    q('#batchUndo').click()
    expect(q('#batchDots i')).to_have_count(9)
    counts(1, 1)
    q('#batchCurve').select_option('smooth')
    counts(0, 2)
    q('#batchUndo').click()
    counts(1, 1)
    q('#batchShape').select_option('1:1')
    counts(0, 2)
    q('#batchShape').select_option('9:16')
    counts(1, 1)
    q('#batchMode').select_option('fit')
    expect(q('#reviewCard')).to_be_hidden()
    q('#batchMode').select_option('crop')
    q('#batchView').click()
    expect(q('#reviewCard')).to_be_hidden()
    q('#batchView').click()
    counts(1, 1)
    q('#batchRows input').nth(1).uncheck()
    counts(1, 0)
    q('#batchSearch').fill('晨光')
    q('#reviewNext').click()
    expect(q('#batchCurrent')).to_have_text('第 2 句')
    expect(q('#batchSeek')).to_have_value('117')
    expect(q('#reviewList option:checked')).to_contain_text('未勾选')
    q('#batchSearch').fill('')
    expect(q('#batchRows input').nth(1)).not_to_be_checked()
    q('#batchRows input').nth(1).check()
    counts(1, 1)
    with page.expect_download() as event:
        q('#reviewCsv').click()
    assert event.value.path().read_bytes() == (EXAMPLES / 'Cloud-Pass-review.csv').read_bytes()
    q('#batchSaveProject').click()
    dest = folder / 'pending.takekit'
    with page.expect_download() as event:
        q('#movieConfirm').click()
    event.value.save_as(dest)
    with ZipFile(dest) as z:
        doc = json.loads(z.read('project.json'))
        assert doc['version'] == 10
        rows = doc['tools'][0]['state']['batch']['rows']
        assert [r['motion']['estimates'][0]['reviewedFor'] for r in rows[:2]] == ['9:16', None]
    load(dest)
    counts(1, 1)
    expect(q('#batchSeek')).to_have_value('117')
    q('#reviewMark').click()
    counts(2, 0)
    expect(q('#reviewNext')).to_be_disabled()
    q('#reviewList').select_option('0')
    expect(q('#batchSeek')).to_have_value('41')
    q('#reviewMark').click()
    counts(1, 1)
    q('#batchUndo').click()
    counts(2, 0)
    for width in [320, 390, 768, 800, 810, 1024, 1440]:
        page.set_viewport_size(dict(width=width, height=960))
        dock = 'reviewSmall' if width <= 800 else 'reviewWide'
        expect(q('#' + dock + ' #reviewCard')).to_be_visible()
        assert q('#batchBox').evaluate('e=>e.scrollWidth===e.clientWidth')
    load(EXAMPLES / 'Cloud-Pass-recovered.takekit')
    expect(q('#reviewCard')).to_be_hidden()
    expect(q('#batchDots i')).to_have_count(9)
    assert not errors, errors
    print('OK review and undo, range replay, aspect changes, CSV, filtered navigation, v10 reload, v9 fallback')


if __name__ == '__main__':
    with TemporaryDirectory() as folder, sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', headless=True, args=['--mute-audio'])
        try:
            exercise(browser.new_page(viewport=dict(width=1440, height=960)), Path(folder))
        finally:
            browser.close()
