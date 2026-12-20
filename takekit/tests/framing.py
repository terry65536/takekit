"""Open a real pinned receipt, compare crops, edit, undo and persist in the same v10 project."""
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
import json
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
EX = ROOT/'examples'


def test(page, folder, capture=None):
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('request', lambda r: errors.append(r.url) if r.url.startswith(('https:', 'http:')) else None)
    page.set_default_timeout(25000)
    q = page.frame_locator('#tool-0').locator

    def load(name):
        page.goto((ROOT/'studio.html').as_uri())
        expect(q('#clock')).to_contain_text('01:04', timeout=40000)
        page.locator('#projectFile').set_input_files(name)
        page.locator('#confirmProject').click()
        expect(page.locator('#projectDialog')).to_be_hidden(timeout=45000)
        expect(page.locator('#notice')).to_be_hidden(timeout=10000)
        expect(q('#batchScreen')).to_be_visible()

    def inspect():
        q('#receiptFile').set_input_files(EX/'Cloud-Pass-compose.json')
        q('.pinLink').click()
        expect(q('#batchSeek')).to_have_value('130')
        q('#batchPinAdjust').click()
        expect(q('#fpFrame')).to_contain_text('131')
        q('#fpFirst').click()
        expect(q('#fpApply')).to_be_enabled()

    def save(name):
        q('#batchSaveProject').click()
        with page.expect_download(timeout=60000) as d:
            q('#movieConfirm').click()
        dest=folder/name
        d.value.save_as(dest)
        return dest

    def rows(path):
        with ZipFile(path) as z:
            data=json.loads(z.read('project.json'))
            assert data['version']==10
            return data['tools'][0]['state']['batch']['rows']

    approved=EX/'Cloud-Pass-approved.takekit'
    load(approved)
    expect(q('#reviewTotal')).to_have_text('2 / 2 已核对')
    inspect()
    expect(q('#fpWarning')).to_contain_text('1 处已核')
    expect(q('#fpActual')).to_contain_text('49.1% → 34%')
    expect(q('#fpEffect')).to_contain_text('99–140')
    expect(q('#fpApply')).to_contain_text('2 个关键帧')
    for width in [320,390,500,760,800,801,980,1440]:
        page.set_viewport_size(dict(width=width,height=1440 if width==390 else 1024))
        for selector in ['#framePlan','#batchBox']:
            assert q(selector).evaluate('e=>e.scrollWidth<=e.clientWidth+1'), (selector,width)
        if capture and width==390:
            q('#framePlan').screenshot(path=capture/'mobile.jpg',quality=94)
    q('#fpGuides').uncheck()
    def pixels(sel):
        return q(sel).evaluate("e=>e.toDataURL()")
    original=pixels('#fpBefore')
    assert original!=pixels('#fpAfter')
    q('#fpCenter').click()
    expect(q('#fpApply')).to_be_disabled()
    assert original==pixels('#fpAfter')
    q('#fpLast').click()
    expect(q('#fpApply')).to_be_enabled()
    assert original==pixels('#fpBefore')
    q('#fpSeek').press('Home')
    expect(q('#fpFrame')).to_have_text('第 79 帧')
    assert pixels('#fpBefore')==pixels('#fpAfter')
    q('#fpHome').click()
    expect(q('#fpFrame')).to_contain_text('131')
    q('#fpPlay').click()
    expect(q('#fpPlay')).to_have_attribute('aria-pressed','true')
    q('#fpCancel').click()
    expect(q('#framePlan')).to_be_hidden()
    expect(q('#batchPanValue')).to_have_text('31.4%')
    expect(q('#batchPin')).to_be_visible()
    expect(q('#reviewTotal')).to_have_text('2 / 2 已核对')
    expect(q('#batchUndo')).to_be_disabled()
    q('#batchPinAdjust').click()
    expect(q('#fpFrame')).to_contain_text('131')
    q('#fpSingle').click()
    expect(q('#fpWarning')).to_contain_text('仅隔 1 帧')
    q('#fpApply').click()
    expect(q('#batchDots i')).to_have_count(9)
    expect(q('#batchPanValue')).to_have_text('39%')
    expect(q('#reviewTotal')).to_have_text('1 / 2 已核对')
    q('#batchUndo').click()
    expect(q('#batchDots i')).to_have_count(8)
    expect(q('#reviewTotal')).to_have_text('2 / 2 已核对')
    inspect()
    q('#fpPlay').click()
    expect(q('#fpPlay')).to_have_attribute('aria-pressed','true')
    expect(q('#fpPlay')).to_have_attribute('aria-pressed','false',timeout=15000)
    expect(q('#fpFrame')).to_contain_text('131')
    q('#fpApply').click()
    expect(q('#batchPin')).to_be_hidden()
    expect(q('#batchPanValue')).to_have_text('38.4%')
    expect(q('#reviewTotal')).to_have_text('1 / 2 已核对')
    q('#receiptAgain').click()
    expect(q('#handoffRows [data-status=stale]')).to_have_count(1)
    expect(q('.pinLink')).to_have_count(0)
    q('#handoffClose').click()
    edited=save('edited.takekit')
    a,b=rows(approved),rows(edited)
    assert a[0]==b[0] and a[2]==b[2]
    assert b[1]['motion']==rows(EX/'Cloud-Pass-composed.takekit')[1]['motion']
    assert [k['pan'] for k in b[1]['motion']['keys']]==[89,89,85,78,76,37,22,18]
    with ZipFile(approved) as x, ZipFile(edited) as y:
        assert x.read('movie.mp4')==y.read('movie.mp4')
        assert b'"pin"' not in y.read('project.json')
    q('#batchUndo').click()
    assert rows(save('restored.takekit'))==a
    load(edited)
    expect(q('#batchPanValue')).to_have_text('38.4%')
    expect(q('#reviewTotal')).to_have_text('1 / 2 已核对')
    assert not errors,errors
    print('PASS before/after, both modes, preview cancel, 8 widths, review invalidation, stale pin, undo, v10 reload')


if __name__=='__main__':
    with TemporaryDirectory() as temp, sync_playwright() as p:
        b=p.chromium.launch(channel='chrome',headless=True,args=['--mute-audio'])
        try:
            test(b.new_page(accept_downloads=True),Path(temp))
        finally:
            b.close()
