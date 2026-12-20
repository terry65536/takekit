"""Build captions from a script in headless Chrome. No network or live device input."""
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
import json
from playwright.sync_api import sync_playwright, expect

ROOT=Path(__file__).resolve().parents[1]
TEXT=ROOT/'examples/night.txt'
DEMO=ROOT/'examples/Night-Ferry.takekit'


def download(t,button):
    with t.expect_download(timeout=45000) as item:
        button.click()
    return item.value.path().read_bytes()


def exercise(t, folder):
    errors=[]
    t.on('pageerror',lambda err:errors.append(str(err)))
    t.on('request',lambda r:errors.append(r.url) if r.url.startswith(('http:','https:','ws:','wss:')) else None)
    t.on('dialog',lambda d:d.accept())
    t.set_default_timeout(12000)
    t.goto((ROOT/'cueruler/index.html').as_uri())
    t.click('#draftOpen')
    expect(t.locator('#draftTap')).to_be_disabled()
    t.click('#draftAuto')
    expect(t.locator('#draftMsg')).to_contain_text('请先输入文稿')
    t.fill('#draftText','A\nB\nC\nD\nE\nF\nG')
    t.fill('#draftFrom','-1')
    t.click('#draftAuto')
    expect(t.locator('#draftReview')).to_be_hidden()
    t.fill('#draftFrom','1.001')
    t.fill('#draftTo','8.007')
    t.click('#draftAuto')
    expect(t.locator('#draftList button')).to_have_count(7)
    t.click('#draftApply')
    assert t.inner_text('#total')=='7'
    assert t.inner_text('#filename')=='文稿.srt'
    raw=download(t,t.locator('#vtt')).decode()
    assert '00:00:01.001' in raw and '00:00:08.007' in raw
    t.click('#undo')
    assert t.inner_text('#total')=='6' and '示例' in t.inner_text('#filename')
    t.click('#redo')
    assert t.inner_text('#total')=='7' and '文稿' in t.inner_text('#filename')
    t.set_input_files('#file',TEXT)
    expect(t.locator('#draftCount')).to_have_text('共 3 句')
    t.set_input_files('#draftFile',dict(name='bad.txt',mimeType='text/plain',buffer=b'no\x00'))
    expect(t.locator('#draftMsg')).to_contain_text('UTF-8')
    assert '落日' in t.input_value('#draftText')
    t.keyboard.press('Escape')
    assert t.inner_text('#total')=='7'
    with ZipFile(DEMO) as archive:
        audio=folder/'sound.wav'
        audio.write_bytes(archive.read('sound.wav'))
        movie=folder/'night.mp4'
        movie.write_bytes(archive.read('reference.mp4'))
    t.click('#draftOpen')
    t.fill('#draftText','末句')
    t.set_input_files('#draftMediaFile',audio)
    expect(t.locator('#draftDuration')).to_have_text('00:01:04.000')
    expect(t.locator('#draftWaveNote')).to_contain_text('波形')
    t.fill('#draftSeek','63500')
    t.click('#draftTap')
    t.keyboard.press('Space')
    t.keyboard.press('k')
    expect(t.locator('#draftApply')).to_be_enabled()
    t.click('#draftApply')
    expect(t.locator('#mediaName')).to_have_text('sound.wav')
    assert '00:01:03,500 --> 00:01:04,000' in download(t,t.locator('#srt')).decode()
    # A single drop accepts a script and media without committing either.
    t.evaluate("""()=>{
        const dt=new DataTransfer();
        dt.items.add(new File(['drop line 1\\ndrop line 2'],'drop.txt',{type:'text/plain'}));
        dt.items.add(mediaFile);
        window.dispatchEvent(new DragEvent('drop',{dataTransfer:dt}));
    }""")
    expect(t.locator('#draftCount')).to_have_text('共 2 句')
    expect(t.locator('#draftTap')).to_be_enabled()
    t.click('#draftClose')
    assert t.inner_text('#total')=='1'

    # Load the previous release's self-contained project, then replace its
    # original captions with new timings. Test both cancel and actual commit.
    t.goto((ROOT/'studio.html').as_uri())
    t.set_input_files('#projectFile',DEMO)
    t.click('#confirmProject')
    t.locator('#tool-2').wait_for()
    tab=t.locator('[role=tab]')
    tab.nth(1).click()
    c=t.frame_locator('#tool-1')
    q=c.locator
    q('#draftOpen').click()
    q('#draftCurrent').click()
    expect(q('#draftCount')).to_have_text('共 3 句')
    q('#draftMediaFile').set_input_files(audio)
    expect(q('#draftDuration')).to_have_text('00:01:04.000')
    q('#draftClose').click()
    expect(q('#mediaClock')).to_have_text('00:00:04,200')
    expect(q('#mediaName')).to_contain_text('.mp4')
    q('#draftOpen').click()
    q('#draftMediaFile').set_input_files(movie)
    q('#draftFile').set_input_files(TEXT)
    expect(q('#draftCount')).to_have_text('共 3 句')
    expect(q('#draftDuration')).to_have_text('00:00:10.000')
    t.click('#saveProject')
    expect(t.locator('#projectDialog')).to_be_hidden()
    tab.nth(0).click()
    expect(tab.nth(1)).to_have_attribute('aria-selected','true')
    q('#draftTo').fill('12')
    q('#draftAuto').click()
    expect(q('#draftMsg')).to_contain_text('超出素材')
    q('#draftTo').fill('10')
    q('#draftAuto').click()
    expect(q('#draftCaption')).to_contain_text('落日')
    q('#draftList button').last.click()
    expect(q('#draftCaption')).to_contain_text('天黑之前')
    q('#draftReset').click()
    def layouts():
        for width in [320,360,768,880,1180,1440]:
            t.set_viewport_size(dict(width=width,height=900))
            assert q('#draftDialog').evaluate("d=>d.scrollWidth<=d.clientWidth+1"),width
            assert q('body').evaluate('b=>b.scrollWidth<=b.clientWidth+1'),width
    layouts()
    def seek(n):
        q('#draftSeek').fill(str(n))
        expect(q('#draftSeek')).to_have_value(str(n))
    seek(300)
    q('#draftTap').click()
    t.keyboard.press('Space')
    expect(q('#draftCaption')).to_contain_text('落日')
    t.keyboard.press('Space')
    expect(q('#draftMsg')).to_contain_text('晚于')
    seek(2600)
    t.keyboard.press('Space')
    expect(q('#draftCaption')).to_contain_text('小船')
    t.keyboard.press('Backspace')
    expect(q('#draftProgress')).to_contain_text('0 / 3')
    seek(3000)
    t.keyboard.press('g')
    expect(q('#draftCaption')).to_be_hidden()
    seek(3200)
    t.keyboard.press('Space')
    seek(6000)
    t.keyboard.press('ArrowRight')
    expect(q('#draftTime')).to_have_text('00:00:06.100')
    t.keyboard.press('Space')
    expect(q('#draftApply')).to_be_disabled()
    expect(q('#draftProgress')).to_contain_text('2 / 3')
    layouts()
    seek(9900)
    q('#draftMark').click()
    q('#draftApply').click()
    expect(q('#filename')).to_have_text('night.srt')
    expect(q('#mediaName')).to_have_text('night.mp4')
    expect(q('#mediaClock')).to_have_text('00:00:09,900')
    srt=download(t,q('#srt')).decode()
    assert '00:00:00,300 --> 00:00:03,000' in srt
    assert '00:00:03,200 --> 00:00:06,100' in srt
    assert '00:00:06,100 --> 00:00:09,900' in srt
    q('#undo').click()
    expect(q('#filename')).to_contain_text('Night-Ferry')
    q('#redo').click()
    assert download(t,q('#srt')).decode()==srt
    t.click('#saveProject')
    dst=folder/'edited.takekit'
    dst.write_bytes(download(t,t.locator('#confirmProject')))
    with ZipFile(dst) as z:
        assert z.testzip() is None
        data=json.loads(z.read('project.json'))['tools'][1]
        assert data['state']['cues'][1]['end']==6100
        assert z.read('reference.mp4')==movie.read_bytes()
    t.reload()
    t.set_input_files('#projectFile',dst)
    t.click('#confirmProject')
    q('#srt').wait_for()
    assert download(t,q('#srt')).decode()==srt
    q('.timing').nth(1).click()
    expect(q('#mediaClock')).to_have_text('00:00:03,200')
    q('#burnOpen').click()
    assert download(t,q('#burnStill')).startswith(b'\x89PNG')
    assert not errors,errors
    print('OK: script estimate, audio end, waveform, timed gaps, key controls, undo/redo, project resume, SRT, VTT, caption rendering and 6 widths')


if __name__=='__main__':
    with TemporaryDirectory() as d, sync_playwright() as p:
        browser=p.chromium.launch(channel='chrome',headless=True,args=['--mute-audio'])
        try:
            exercise(browser.new_page(accept_downloads=True),Path(d))
        finally:
            browser.close()
