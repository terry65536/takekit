"""Exercise exported HTML, a VFR source, mixed receipts and both preview canvases."""
from pathlib import Path
from tempfile import TemporaryDirectory
import json
from playwright.sync_api import sync_playwright, expect
from movie_trim import sample
from movie_lyrics import times

ROOT = Path(__file__).resolve().parents[1]
EX = ROOT / 'examples'


def test(browser, folder, capture=None):
    errors = []

    def new():
        page = browser.new_page(viewport=dict(width=1440, height=1024), accept_downloads=True)
        page.set_default_timeout(20000)
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('request', lambda r: errors.append(r.url) if r.url.startswith(('http:', 'https:')) else None)
        return page

    def save(tab):
        with tab.expect_download() as d:
            tab.locator('#download').click()
        return json.loads(d.value.path().read_bytes())

    v = new()
    f = v.locator
    v.goto((EX/'Cloud-Pass-pins.html').as_uri())
    expect(f('#pinTarget')).to_be_enabled()
    f('#resume').set_input_files(EX/'Cloud-Pass-pinned.json')
    expect(f('#pinNumber')).to_have_text('第 131 帧')
    expect(f('#pinDot')).to_be_visible()
    assert save(v) == json.loads((EX/'Cloud-Pass-pinned.json').read_bytes())
    for width in [320, 360, 390, 500, 760, 820, 1152, 1440]:
        v.set_viewport_size(dict(width=width, height=930))
        v.wait_for_function("""()=> {
          const v=document.querySelector('video'), b=document.getElementById('pinTarget');
          const w=Math.min(v.clientWidth,v.clientHeight*v.videoWidth/v.videoHeight);
          return Math.abs(b.getBoundingClientRect().width-w)<.2;
        }""")
        assert v.evaluate('document.documentElement.scrollWidth<=innerWidth'), width
        rect, dot = f('#pinTarget').bounding_box(), f('#pinDot').bounding_box()
        assert abs((dot['x']+dot['width']/2-rect['x'])/rect['width']-.5689)<.002
        if capture and width == 390:
            v.screenshot(path=capture/'mobile.jpg', full_page=True, quality=93)
    f('#pinPrev').click()
    expect(f('#pinNumber')).to_have_text('第 130 帧')
    expect(f('#pinDot')).to_be_hidden()
    f('#pinJump').click()
    expect(f('#pinDot')).to_be_visible()
    f('#pinClear').click()
    expect(f('#pinDot')).to_be_hidden()
    f('#video').click(position=dict(x=5, y=20))
    old = save(v)
    assert old['format'].endswith('.v1') and all('pin' not in r for r in old['items'])
    f('#pinTarget').press('Enter')
    f('#pinTarget').press('ArrowRight')
    assert save(v)['items'][1]['pin']==dict(frame=131,at=2080000,x=5100,y=5000)
    f('#seek').press('Home')
    expect(f('#pinTarget')).to_be_disabled()
    f('#pinNext').click()
    expect(f('#pinNumber')).to_have_text('第 106 帧')
    expect(f('#pinTarget')).to_be_enabled()
    f('#pinTarget').click()
    edited = save(v)
    assert edited['items'][1]['pin']['frame']==106
    edited['items'][1]['pin']['at']+=1
    bad = folder/'mismatch.json'
    bad.write_text(json.dumps(edited),encoding='utf8')
    f('#resume').set_input_files(bad)
    expect(f('#error')).to_contain_text('不匹配')
    assert save(v)['items'][1]['pin']['at']==1080000
    f('#resume').set_input_files(EX/'Cloud-Pass-approved.json')
    expect(f('#error')).to_contain_text('已恢复')
    assert save(v)==json.loads((EX/'Cloud-Pass-approved.json').read_bytes())

    t = new()
    q = t.locator
    t.goto((ROOT/'soundstage/index.html').as_uri())
    expect(q('#clock')).to_contain_text('01:04',timeout=40000)
    q('#movieProjectFile').set_input_files(EX/'Cloud-Pass-review.takekit')
    q('#movieConfirm').click()
    expect(q('#reviewTotal')).to_have_text('0 / 2 已核对',timeout=35000)
    q('#receiptFile').set_input_files(bad)
    expect(q('#handoffInfo')).to_contain_text('1 处版本不符')
    expect(q('.pinLink')).to_have_count(0)
    q('#handoffClose').click()
    q('#receiptFile').set_input_files([EX/'Cloud-Pass-approved.json', EX/'Cloud-Pass-pinned.json'])
    expect(q('#handoffInfo')).to_contain_text('1 处意见分歧')
    expect(q('.pinLink')).to_have_count(1)
    expect(q('#handoffRows input')).to_have_count(1)
    q('.pinLink').click()
    expect(q('#batchSeek')).to_have_value('130')
    expect(q('#batchPinText')).to_contain_text('云边')
    expect(q('#batchPinText')).to_contain_text('#2')
    # Verify actual pixels, not just the frame label. Crop is at 31.4% for this sample.
    yellow = """() => {
      function marked(id,u,v) {
        const c=document.getElementById(id);
        const [r,g,b]=c.getContext('2d').getImageData(Math.floor(c.width*u), Math.floor(c.height*v),1,1).data;
        return r===255 && g===204 && b===73;
      }
      return marked('batchArt',.5689,.2983) && marked('batchGuide',(.314*(1280-405)+.5689*405)/1280,.2983);
    }"""
    t.wait_for_function(yellow)
    q('#batchPinHide').click()
    expect(q('#batchPin')).to_be_hidden()
    assert not t.evaluate(yellow)
    q('#receiptFile').set_input_files(EX/'Cloud-Pass-pinned.json')
    q('.pinLink').click()
    t.wait_for_function(yellow)
    q('#batchSeek').press('ArrowLeft')
    expect(q('#batchPin')).to_be_hidden()
    expect(q('#batchSeek')).to_have_value('129')
    expect(q('#reviewTotal')).to_have_text('0 / 2 已核对')
    q('#batchClose').click()

    # Use a real VFR clip with missing frames and the same offline page builder.
    video = folder/'vfr.mp4'
    sample(video, False)
    stamps = times(video, 'v')
    assert max(b-a for a,b in zip(stamps,stamps[1:]))>60000
    t.evaluate("()=>{const i=document.createElement('input');i.type='file';i.id='vfrFixture';document.body.append(i)}")
    q('#vfrFixture').set_input_files(video)
    html = t.evaluate("""async times=>{
        const file=document.getElementById('vfrFixture').files[0];
        const row={number:1,from:0,to:times.length,video:'vfr.mp4'};
        const e={row,from:26,to:54,startUs:times[26],endUs:times[54]};
        const path={curve:'linear',keys:[0,79].map(frame=>({frame,pan:50,stamp:times[frame]})),estimates:[e]};
        const state={meta:{width:320,height:240,file,times},aspect:'1:1',paths:new Map([[1,path]])};
        const blob=await MovieReviewPage.build(state,[e],[row],[{name:row.video,blob:file}],new AbortController().signal);
        return blob.text();
    }""",stamps)
    path = folder/'vfr.html'
    path.write_text(html,encoding='utf8')
    v.goto(path.as_uri())
    expect(f('#pinTarget')).to_be_enabled()
    for i in [26,29,30,31,33,40,53]:
        f('#pinRange').evaluate("(s,n)=>{s.value=n;s.dispatchEvent(new Event('input'))}",i+1)
        expect(f('#pinTarget')).to_be_enabled()
        f('#pinTarget').press('Enter')
        assert save(v)['items'][0]['pin']==dict(frame=i+1,at=stamps[i],x=5000,y=5000)
    assert not errors,errors
    print('PASS mixed receipts, both preview markers, hide, old format, VFR pins, bounds and eight widths')


if __name__=='__main__':
    with TemporaryDirectory() as tmp, sync_playwright() as pw:
        b=pw.chromium.launch(channel='chrome', headless=True, args=['--mute-audio'])
        try:
            test(b,Path(tmp))
        finally:
            b.close()
