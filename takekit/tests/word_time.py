"""Check actual playback, keyboard marking, rendering and file round trips in offline Chrome."""
from pathlib import Path
import re
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
EX = ROOT / 'examples'


def run(page):
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    page.on('request', lambda req: errors.append(req.url) if req.url.startswith(('https:', 'http:')) else None)
    page.set_default_timeout(10000)
    page.goto((ROOT / 'soundstage/index.html').as_uri())
    q = page.locator

    def slide(value):
        q('#beatSeek').evaluate('(s,n)=>{s.value=n;s.dispatchEvent(new Event("input"))}', value)

    def download(button):
        with page.expect_download() as d:
            q(button).click()
        return d.value.path().read_text(encoding='utf8')

    expect(q('#clock')).to_contain_text('01:04', timeout=30000)
    q('#lyricOpen').click()
    expect(q('#beatOpen')).to_have_text('试用逐词打点')
    q('#beatOpen').click()
    q('#beatRate').select_option('0.75')
    q('#beatStart').click()
    expect(q('#beatPlay')).to_have_text('暂停')
    expect(q('#beatSeek')).to_have_value(re.compile(r'^(?:[6-9]\d{2}|[12]\d{3})$'))
    q('#beatTap').press('Space')
    expect(q('#beatProgress')).to_contain_text('1 /')
    expect(q('#beatPlay')).to_have_text('播放本句', timeout=7000)
    expect(q('#beatSeek')).to_have_value('3000')
    q('#beatCancel').click()
    expect(q('#lyricText')).to_have_value('')
    expect(q('#lyricApply')).to_be_disabled()
    assert page.evaluate('audio.playbackRate===1 && audio.paused && audio.currentTime<0.01')

    q('#lyricText').fill('bad input')
    expect(q('#beatOpen')).to_be_disabled()
    q('#lyricFile').set_input_files(EX / 'night.bilingual.lrc')
    expect(q('#beatOpen')).to_have_text('逐词打点')
    q('#beatOpen').click()
    for width in (320, 360, 390, 720, 768, 840, 900, 1024, 1440):
        page.set_viewport_size(dict(width=width, height=900))
        assert q('#beatBox').evaluate('d=>d.scrollWidth<=d.clientWidth'), width

    q('#beatChar').click()
    expect(q('#beatWords button')).to_have_count(7)
    q('#beatAuto').click()
    q('#beatCustom').click()
    q('#beatInput').fill('落日\n海面。')
    q('#beatSplit').click()
    expect(q('#beatNotice')).to_contain_text('请保留')
    expect(q('#beatUse')).to_be_disabled()
    q('#beatInput').fill('落日\n染红了\n海面。')
    q('#beatSplit').click()
    expect(q('#beatWords button')).to_have_count(3)
    slide(1080)
    q('#beatSeek').press('Space')
    expect(q('#beatProgress')).to_have_text('1 / 3 已标记')
    expect(q('#beatSave')).to_be_disabled()
    expect(q('#beatUse')).to_be_disabled()
    q('#beatTap').press('Space')
    expect(q('#beatNotice')).to_contain_text('需晚于')
    q('#beatFill').click()
    expect(q('#beatProgress')).to_have_text('3 / 3 已标记')
    expect(q('#beatWords span').first).to_have_text('0.780 s')
    q('#beatTap').press('Control+z')
    expect(q('#beatProgress')).to_have_text('1 / 3 已标记')
    for end in (2100, 2880):
        slide(end)
        q('#beatTap').press('Space')
    expect(q('#beatAt')).to_have_value('2580')
    q('#beatEarlier').click()
    expect(q('#beatAt')).to_have_value('2530')
    q('#beatNext').click()
    q('#beatUndo').click()
    expect(q('#beatLine')).to_have_value('0')
    expect(q('#beatAt')).to_have_value('2580')
    q('#beatTap').press('Control+Shift+z')
    expect(q('#beatAt')).to_have_value('2530')
    q('#beatLater').click()
    expect(q('#beatAt')).to_have_value('2580')
    q('#beatAt').fill('350')
    q('#beatAt').press('Tab')
    expect(q('#beatAt')).to_have_value('2580')
    slide(2100)
    assert q('#beatArt').evaluate("""c=>{
        const area=c.getContext('2d').getImageData(0,Math.floor(.8*c.height),c.width,Math.floor(.19*c.height));
        let gold=0,white=0;
        for(let i=0;i<area.data.length;i+=4){
            const d=area.data;
            if(d[i]>200 && d[i+1]>180) {if(d[i+2]<150)gold++; if(d[i+2]>200)white++;}
        }
        return gold>100 && white>100;
    }""")
    first = download('#beatSave')
    original = (EX / 'night.bilingual.lrc').read_text(encoding='utf8')
    timed = (EX / 'Night-Ferry-tapped.lrc').read_text(encoding='utf8')
    assert first == timed.split('\n', 1)[0] + '\n' + original.split('\n', 1)[1]
    expect(q('#lyricText')).to_have_value(original)
    q('#beatUse').click()
    expect(q('#lyricText')).to_have_value(first)
    q('#lyricLate').click()
    q('#beatOpen').click()
    expect(q('#beatSeek')).to_have_value('400')
    assert download('#beatSave') == '[offset:-100]\n' + first
    q('#beatClear').click()
    q('#beatTap').press('Escape')
    expect(q('#lyricText')).to_have_value(first)
    assert download('#lyricSave') == '[offset:-100]\n' + first
    q('#lyricApply').click()
    expect(q('#lyricEnabled')).to_be_checked()

    page.goto((ROOT / 'studio.html').as_uri())
    page.locator('#projectFile').set_input_files(EX / 'Night-Ferry-tapped.takekit')
    page.locator('#confirmProject').click()
    expect(page.locator('#projectDialog')).to_be_hidden(timeout=30000)
    s = page.frame_locator('#tool-0').locator
    expect(s('#lyricNow')).to_contain_text('小船')
    s('#lyricOpen').click()
    expect(s('#lyricText')).to_have_value(timed)
    s('#beatOpen').click()
    expect(s('#beatLine')).to_have_value('1')
    expect(s('#beatProgress')).to_have_text('4 / 4 已标记')
    expect(s('#beatWords span')).to_have_text(['0.510 s', '1.210 s', '2.260 s', '2.680 s'])
    assert not errors, errors
    print('OK word editor, real 0.75x playback, 9 widths, Space, undo, preview, delay, LRC and v4 restore.')


if __name__ == '__main__':
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='chrome', headless=True, args=['--mute-audio'])
        try:
            run(browser.new_page(accept_downloads=True))
        finally:
            browser.close()
