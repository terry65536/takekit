"""Build a comparison page, test new-only annotation and apply its receipt to the edited path."""
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright,expect
import json

ROOT=Path(__file__).resolve().parents[1]
EX=ROOT/'examples'

def test(browser,folder,shots=False):
    errors=[]
    def tab():
        page=browser.new_page(accept_downloads=True,viewport={'width':1440,'height':1030})
        page.set_default_timeout(16000)
        page.on('pageerror',lambda e:(print('pageerror',e),errors.append(str(e))))
        page.on('request',lambda r:errors.append(r.url) if r.url.startswith(('https:','http:')) else None)
        return page
    def capture(page,name,selector=None):
        if shots:
            page.screenshot(path=folder/(name+'.png'))
            if selector:
                print(name,selector.bounding_box())
                selector.screenshot(path=folder/(name+'.jpg'),quality=93)
    def save(page,sel,file):
        with page.expect_download(timeout=100000) as d:sel.click()
        dest=folder/file
        d.value.save_as(dest)
        print('Saved',file,dest.stat().st_size)
        return dest
    t=tab()
    q=t.frame_locator('#tool-0').locator
    def load(file):
        t.goto((ROOT/'studio.html').as_uri())
        expect(q('#clock')).to_contain_text('01:04',timeout=45000)
        t.locator('#projectFile').set_input_files(file)
        t.locator('#confirmProject').click()
        expect(t.locator('#projectDialog')).to_be_hidden(timeout=45000)
        expect(t.locator('#notice')).to_be_hidden(timeout=12000)
        expect(q('#batchScreen')).to_be_visible()
    def adjust():
        q('#receiptFile').set_input_files(EX/'Cloud-Pass-compose.json')
        q('.pinLink').click()
        q('#batchPinAdjust').click()
        q('#fpFirst').click()
        expect(q('#fpApply')).to_be_enabled()
        q('#fpApply').click()
        expect(q('#recheckBuild')).to_be_visible()
    load(EX/'Cloud-Pass-approved.takekit')
    expect(q('#recheckCard')).to_be_hidden()
    adjust()
    expect(q('#reviewTotal')).to_have_text('1 / 2 已核对')
    q('#batchUndo').click()
    expect(q('#recheckCard')).to_be_hidden()
    adjust()
    q('#batchNone').click()
    expect(q('#recheckCard')).to_be_hidden()
    q('#batchAll').click()
    q('#batchMode').select_option('fit')
    expect(q('#recheckCard')).to_be_hidden()
    q('#batchMode').select_option('crop')
    expect(q('#recheckBuild')).to_be_visible()
    capture(t,'button',q('#recheckCard'))
    q('#recheckBuild').click()
    expect(q('#handoffHint')).to_contain_text('不附旧留言')
    capture(t,'confirm',q('#handoffBox'))
    q('#handoffClose').click()
    expect(q('#reviewTotal')).to_have_text('1 / 2 已核对')
    q('#recheckBuild').click()
    q('#handoffConfirm').click()
    expect(q('#batchProgress')).to_be_visible()
    q('#batchClose').click()
    expect(q('#batchProgress')).to_be_hidden(timeout=50000)
    expect(q('#recheckBuild')).to_be_enabled()
    q('#recheckBuild').click()
    html=save(t,q('#handoffConfirm'),'Cloud-Pass-compare.html')
    expect(q('#reviewTotal')).to_have_text('1 / 2 已核对')
    assert '把气球上的菱形放在左三分线上' not in html.read_text(encoding='utf8')
    v=tab()
    a=v.locator
    v.goto(html.as_uri())
    expect(a('#pinTarget')).to_be_enabled()
    expect(a('#pinNumber')).to_have_text('第 131 帧')
    expect(a('#total')).to_have_text('0 / 1 已处理')
    expect(a('#video')).to_have_js_property('videoWidth',1080)
    expect(a('#video')).to_have_js_property('videoHeight',960)
    doc=json.loads(a('#payload').text_content())
    assert doc['comparison']==dict(anchor=131,stacked=False)
    assert len(doc['items'])==1 and doc['items'][0]['line']==2 and 'pin' not in doc['items'][0]
    assert a('script[id^=clip-]').count()==1 and a('#clip-2').count()==1
    assert a('#note').input_value()==''
    def positions(solo):
        v.wait_for_function("""solo=>{
          const box=id=>document.getElementById(id).getBoundingClientRect();
          const t=box('pinTarget'), v=box('video'), s=document.querySelector('.screen').getBoundingClientRect();
          return Math.abs(t.width-v.width/2)<1 && Math.abs(t.x-v.x-t.width)<1 &&
            Math.abs(t.y-v.y)<1 && Math.abs(t.height-v.height)<1 && t.x>=s.x-1 &&
            Math.abs((solo?t.x+t.width/2:t.x)-(s.x+s.width/2))<1 && t.right<=s.right+1;
        }""",arg=solo)
    for width in [320,390,500,768,820,821,1024,1440]:
        v.set_viewport_size({'width':width,'height':1030})
        positions(False)
        assert v.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),width
        if width==390:capture(v,'narrow',a('main'))
        a('#pairOnly').click()
        positions(True)
        expect(a('#oldBadge')).to_be_hidden()
        a('#pairBoth').click()
        positions(False)
    v.evaluate('scrollTo(0,0)')
    capture(v,'pair',a('main'))
    rect=a('#video').bounding_box()
    a('#video').click(position={'x':rect['width']*.25,'y':rect['height']*.4})
    expect(a('#pinDot')).to_be_hidden()
    a('#play').click()
    expect(a('#play')).to_contain_text('暂停')
    expect(a('#pinTarget')).to_be_disabled()
    expect(a('#play')).to_contain_text('试看',timeout=10000)
    a('#pairReturn').click()
    expect(a('#pinTarget')).to_be_enabled()
    expect(a('#pinNumber')).to_have_text('第 131 帧')
    a('#pairOnly').click()
    positions(True)
    capture(v,'solo',a('main'))
    a('#pinPrev').click()
    expect(a('#pinNumber')).to_have_text('第 130 帧')
    expect(a('#pinTarget')).to_be_enabled()
    rect=a('#pinTarget').bounding_box()
    a('#pinTarget').click(position={'x':rect['width']*.35,'y':rect['height']*.29})
    a('#pairBoth').click()
    positions(False)
    expect(a('#pinDot')).to_be_visible()
    a('#revise').click()
    a('#note').fill('请再看一下新版第 130 帧。')
    capture(v,'remark',a('main'))
    remark=save(v,a('#download'),'Cloud-Pass-recheck-pin.json')
    pin=json.loads(remark.read_bytes())['items'][0]['pin']
    assert pin['frame']==130 and abs(pin['x']-3500)<60 and abs(pin['y']-2900)<60,pin
    v.reload()
    expect(a('#pinTarget')).to_be_enabled()
    a('#resume').set_input_files(remark)
    expect(a('#pinNumber')).to_have_text('第 130 帧')
    expect(a('#pinDot')).to_be_visible()
    a('#resume').set_input_files(EX/'Cloud-Pass-compose.json')
    expect(a('#error')).to_contain_text('不匹配')
    expect(a('#pinDot')).to_be_visible()
    a('#pinClear').click()
    a('#pairReturn').click()
    expect(a('#pinTarget')).to_be_enabled()
    a('#pass').click()
    a('#note').fill('对照看过了，保留新版。')
    capture(v,'pass',a('main'))
    yes=save(v,a('#download'),'Cloud-Pass-recheck.json')
    data=json.loads(yes.read_bytes())
    assert data['format']=='takekit.crop-review.v1' and len(data['items'])==1
    assert data['items'][0]==dict(doc['items'][0],verdict='pass',note='对照看过了，保留新版。')
    q('#receiptFile').set_input_files(remark)
    q('.pinLink').click()
    expect(q('#batchSeek')).to_have_value('129')
    q('#receiptFile').set_input_files(yes)
    expect(q('#handoffInfo')).to_contain_text('1 处可应用')
    capture(t,'apply',q('#handoffBox'))
    q('#handoffConfirm').click()
    expect(q('#reviewTotal')).to_have_text('2 / 2 已核对')
    expect(q('#recheckCard')).to_be_hidden()
    capture(t,'done',q('#reviewCard'))
    q('#receiptUndo').click()
    expect(q('#reviewTotal')).to_have_text('1 / 2 已核对')
    expect(q('#recheckBuild')).to_be_visible()
    q('#batchUndo').click()
    expect(q('#recheckCard')).to_be_hidden()
    q('#receiptFile').set_input_files(yes)
    expect(q('#handoffInfo')).to_contain_text('1 处版本不符')
    expect(q('#handoffConfirm')).to_be_hidden()
    load(EX/'Cloud-Pass-composed.takekit')
    expect(q('#recheckCard')).to_be_hidden()
    q('#receiptFile').set_input_files(yes)
    expect(q('#handoffInfo')).to_contain_text('1 处可应用')
    q('#handoffConfirm').click()
    assert not errors,errors
    v.close()
    t.close()
    print('PASS fresh comparison: abort, synchronized playback, 8 widths, old side inert, solo, pin, resume, apply, undo, stale path and saved project.')

if __name__=='__main__':
    with TemporaryDirectory() as tmp,sync_playwright() as p:
        b=p.chromium.launch(channel='chrome',headless=True,args=['--mute-audio'])
        try:test(b,Path(tmp))
        finally:b.close()
