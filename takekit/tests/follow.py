"""Offline, end-to-end feature tracking and a variable-rate vertical pan."""
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
import json
import subprocess
from playwright.sync_api import sync_playwright, expect
from movie_lyrics import call, times

ROOT = Path(__file__).resolve().parents[1]


def ramp(tmp, lost=False):
    path = tmp/('lost.mp4' if lost else 'target.mp4')
    # A patterned tile moving down a portrait frame. No image or model downloads.
    raw = bytearray()
    for i in range(90):
        frame = bytearray([32]) * (324*576)
        cy = 114+4*i
        if not lost or i < 65:
            for j in range(-29,30):
                for k in range(-29,30):
                    frame[(cy+j)*324+162+k] = 231 if 8<abs(j)+abs(k)<22 else 108
        raw.extend(frame)
    subprocess.run(['ffmpeg','-v','error','-f','rawvideo','-s','324x576','-pix_fmt','gray',
                    '-r','30','-i','pipe:0','-vf',r'select=not(between(n\,6\,35)*eq(mod(n\,2)\,1))',
                    '-fps_mode','vfr','-threads','2','-an','-c:v','libx264','-pix_fmt','yuv420p',
                    '-bf','3','-g','25',str(path)],input=bytes(raw),check=True,
                   creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
    return path


def exercise(t,tmp):
    q=t.locator
    t.set_default_timeout(35000)

    def load():
        t.goto((ROOT/'soundstage/index.html').as_uri())
        expect(q('#clock')).to_contain_text('01:04',timeout=45000)

    def demo(slug):
        load()
        q('#movieProjectFile').set_input_files(ROOT/f'examples/Sky-Drift-{slug}.takekit')
        q('#movieConfirm').click()
        expect(q('#batchGuide')).to_be_visible(timeout=40000)

    def download(btn,name):
        with t.expect_download(timeout=120000) as d:
            q(btn).click()
        d.value.save_as(tmp/name)
        return tmp/name

    def slider(id,n):
        q('#'+id).evaluate('(s,v)=>{s.value=v;s.dispatchEvent(new Event("input"))}',n)

    def pick(x,y):
        q('#batchFollow').click()
        art=q('#followArt')
        expect(art).to_be_visible()
        expect(q('#followRun')).to_be_disabled()
        expect(q('#followArt')).to_have_js_property('tabIndex',0)
        # Browser media loading is asynchronous. Wait for the actual seed frame.
        expect(art).to_have_attribute('data-ready','true')
        b=art.bounding_box()
        art.click(position={'x':b['width']*x,'y':b['height']*y})
        expect(q('#followRun')).to_be_enabled()

    def apply_test():
        q('#followRun').click()
        expect(q('#followApply')).to_be_visible(timeout=45000)

    demo('start')
    expect(q('#batchSeek')).to_have_value('41')
    pick(.5,.405)
    q('#followArt').press('ArrowLeft')
    q('#followArt').press('ArrowRight')
    # Cancel while the file is being read, without relying on machine speed.
    q('#followRun').evaluate("b=>{b.click();document.getElementById('followCancel').click()}")
    expect(q('#followNote')).to_contain_text('已取消')
    expect(q('#followBox')).to_be_visible()
    apply_test()
    expect(q('#followTip')).to_contain_text('71 个采样帧')
    slider('followSeek',70)
    expect(q('#followAt')).to_have_text('第 77 帧')
    q('#followRedo').click()
    expect(q('#followWhere')).to_contain_text('第 42 帧')
    q('#followCancel').click()
    expect(q('#batchGraph')).to_be_hidden()
    pick(.5,.405)
    apply_test()
    for width in [320,360,390,480,768,810,970,1024,1440]:
        t.set_viewport_size({'width':width,'height':940})
        for id in ['#followBox','#batchBox']:
            assert q(id).evaluate('b=>b.scrollWidth===b.clientWidth')
    q('#followApply').click()
    assert 3 <= q('#batchDots i').count() <= 24
    q('#batchUndo').click()
    expect(q('#batchGraph')).to_be_hidden()
    expect(q('#batchPan')).to_have_value('50')
    demo('follow')
    prior=q('#batchKeys').inner_text()
    pick(.5,.405)
    apply_test()
    expect(q('#followNote')).to_contain_text('替换')
    q('#followCancel').click()
    assert q('#batchKeys').inner_text()==prior
    q('#line-003').click()
    expect(q('#batchGraph')).to_be_hidden()

    def portrait(v):
        load()
        q('#lyricOpen').click()
        q('#lyricText').fill('[00:00.000]Follow\n[00:02.700]')
        q('#karaOpen').click()
        q('#karaMovie').click()
        q('#mixFile').set_input_files(v)
        q('#mixBatch').click()
        q('#batchBurn').uncheck()
        q('#batchShape').select_option('16:9')
        q('#batchMode').select_option('crop')
        # Frame index 30 corresponds to input frame 45, at 1.5 s.
        slider('batchSeek',30)
        pick(.5,294/576)

    portrait(ramp(tmp,True))
    q('#followRun').click()
    expect(q('#followNote')).to_contain_text('无法可靠匹配',timeout=45000)
    expect(q('#followApply')).to_be_hidden()
    q('#followCancel').click()
    expect(q('#batchGraph')).to_be_hidden()
    src=ramp(tmp)
    portrait(src)
    apply_test()
    q('#followApply').click()
    q('#batchSaveProject').click()
    with ZipFile(download('#movieConfirm','path.takekit')) as z:
        doc=json.loads(z.read('project.json'))
        assert doc['version']==9 and z.read('movie.mp4')==src.read_bytes()
        path=doc['tools'][0]['state']['batch']['rows'][0]['motion']
    stamps=times(src,'v')
    assert all(k['stamp']==stamps[k['frame']] for k in path['keys'])
    with ZipFile(download('#batchSave','follow.zip')) as z:
        manifest=json.loads(z.read('clips.json'))
        assert (manifest['width'],manifest['height'])==(576,324)
        assert not manifest['hasAudio'] and not manifest['lyricsBurned']
        clip=manifest['clips'][0]
        assert len(clip['motion']['keys'])==len(path['keys'])
        dst=tmp/'result.mp4'
        dst.write_bytes(z.read(clip['video']))
    pts=times(dst,'v')
    assert len(pts)==66 and all(abs(a-b)<=1 for a,b in zip(pts,stamps))
    raw=call('ffmpeg','-v','error','-threads',2,'-i',dst,'-vf','scale=64:36',
             '-fps_mode','passthrough','-pix_fmt','gray','-f','rawvideo','-')
    assert len(raw)==66*64*36
    errors=[]
    for i in range(66):
        indices=[j//64+.5 for j,v in enumerate(raw[i*2304:(i+1)*2304]) if v>175]
        assert indices
        errors.append(abs(sum(indices)/len(indices)-18)/36)
    assert max(errors)<.06, max(errors)
    print('OK tracking, cancellation, loss, discard, undo, replacement warning, VFR 66 frames, max center error',max(errors))


if __name__=='__main__':
    with TemporaryDirectory() as tmp, sync_playwright() as p:
        b=p.chromium.launch(channel='chrome',headless=True,args=['--mute-audio'])
        try:
            t=b.new_page(accept_downloads=True)
            errors=[]
            t.on('pageerror',lambda e:errors.append(str(e)))
            t.on('request',lambda r:errors.append(r.url) if r.url.startswith(('http:','https:')) else None)
            exercise(t,Path(tmp))
            assert not errors,errors
        finally:b.close()
