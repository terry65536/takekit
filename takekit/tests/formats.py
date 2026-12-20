"""Verify actual downloads, encoded media, cancellation, studio transfer and backwards compatibility."""
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
import struct, json, subprocess
from playwright.sync_api import sync_playwright, expect

ROOT=Path(__file__).resolve().parents[1]


def call(*args):
    return subprocess.check_output(args,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))


def check_video(filename,w,h,count=0):
    info=json.loads(call('ffprobe','-v','error','-count_frames','-show_streams','-of','json',filename))
    tracks={s['codec_type']:s for s in info['streams']}
    v,a=tracks['video'],tracks['audio']
    assert (v['width'],v['height'])==(w,h)
    if not count:
        assert int(v['nb_read_frames'])>=2 and a['codec_name']=='opus'
        return
    assert v['codec_name']=='h264' and a['codec_name']=='aac'
    assert int(v['nb_read_frames'])==count and v['r_frame_rate']=='25/1'
    assert all(abs(float(s['duration'])-count/25)<.025 for s in [v,a])
    return call('ffmpeg','-v','error','-i',filename,'-map','0:a','-c','copy','-f','adts','-')


def test(t,tmp):
    errors,downloads=[],[]
    t.on('pageerror',lambda e:errors.append(str(e)))
    t.on('request',lambda r:errors.append(r.url) if r.url.startswith(('https:','http:','ws:','wss:')) else None)
    t.on('download',lambda d:downloads.append(d.suggested_filename))
    t.goto((ROOT/'studio.html').as_uri())
    s=t.frame_locator('#tool-0').locator
    q=t.frame_locator('#tool-1').locator
    expect(s('#clock')).to_contain_text('01:04')
    def save(button,dest):
        with t.expect_download(timeout=90000) as d:
            button.click()
        d.value.save_as(dest)
    dims=[(1920,1080),(1080,1920),(1080,1080)]
    for i,(w,h) in enumerate(dims):
        s('#aspects button').nth(i).click()
        for width in (320,375,768,1060,1440):
            t.set_viewport_size({'width':width,'height':910})
            assert s('body').evaluate('b=>b.scrollWidth<=b.clientWidth+1'),(i,width)
            ratio=s('#art').evaluate('c=>c.clientWidth/c.clientHeight')
            assert abs(ratio-w/h)<.013,(ratio,i,width)
        expected=f'{w} × {h}'
        expect(s('#artSize')).to_have_text(expected)
        for theme in range(3):
            s('#themes button').nth(theme).click()
            dest=tmp/f'shot-{i}-{theme}.png'
            save(s('#snap'),dest)
            assert struct.unpack('>II',dest.read_bytes()[16:24])==(w,h)
        # Match actual pixels in the timecode zone before and after hiding it.
        sample="""c=>{
          const ctx=c.getContext('2d'), y=Math.floor(.855*c.height);
          const data=ctx.getImageData(0,y,c.width,c.height-y).data;
          let count=0;
          for(let i=0;i<data.length;i+=4) if(data[i]>195&&data[i+1]>195&&data[i+2]>195) count++;
          return count;
        }"""
        assert s('#art').evaluate(sample)>100
        s('#showTime').uncheck()
        assert s('#art').evaluate(sample)==0
        s('#showTime').check()
    s('#aspects button').nth(1).click()
    s('#record').click()
    expect(s('#aspects button').first).to_be_disabled()
    expect(s('#record')).to_be_enabled(timeout=15000)
    t.wait_for_timeout(1000)
    save(s('#record'),tmp/'portrait.webm')
    check_video(tmp/'portrait.webm',1080,1920)
    expect(s('#aspects button').first).to_be_enabled()
    s('#showTime').uncheck()
    s('#title').fill('夜航灯火照亮了回家的路🌙')
    s('#mp4').click()
    s('#allRatios').check()
    expect(s('#encode')).to_be_disabled()
    expect(s('#plan')).to_contain_text('60 秒')
    s('#resolution').select_option('1280')
    s('#from').fill('4')
    s('#to').fill('8')
    for width in (320,768,1320):
        t.set_viewport_size(dict(width=width,height=880))
        assert s('#exportBox').evaluate('d=>d.scrollWidth<=d.clientWidth+1')
    before=len(downloads)
    s('#encode').click()
    expect(s('#message')).to_contain_text('已绘制',timeout=30000)
    s('#back').click()
    expect(s('#message')).to_contain_text('已取消',timeout=20000)
    assert len(downloads)==before
    expect(s('#transfer')).to_be_hidden()
    s('#to').fill('5')
    save(s('#encode'),tmp/'three.zip')
    audio=[]
    with ZipFile(tmp/'three.zip') as z:
        assert z.testzip() is None and len(z.namelist())==3
        for w,h in [(1280,720),(720,1280),(720,720)]:
            name=f'Soundstage-{w}x{h}.mp4'
            movie=tmp/name
            movie.write_bytes(z.read(name))
            audio.append(check_video(movie,w,h,25))
    assert audio[0] and audio[0]==audio[1]==audio[2]
    expect(s('#transferRatio')).to_have_value('9:16')
    s('#transferRatio').select_option('1:1')
    s('#sendMovie').click()
    expect(q('#player')).to_have_js_property('videoWidth',720)
    expect(q('#player')).to_have_js_property('videoHeight',720)
    t.locator('[role=tab]').first.click()
    t.click('#saveProject')
    save(t.locator('#confirmProject'),tmp/'test.takekit')
    with ZipFile(tmp/'test.takekit') as z:
        manifest=json.loads(z.read('project.json'))
        assert manifest['version']==2
        assert manifest['tools'][0]['state']['aspect']=='9:16'
        assert manifest['tools'][0]['state']['showTime'] is False
        assert z.read('reference.mp4')==(tmp/'Soundstage-720x720.mp4').read_bytes()
    def restore(src):
        t.set_input_files('#projectFile',src)
        t.click('#confirmProject')
        expect(t.locator('#notice')).to_contain_text('已打开',timeout=35000)
    t.reload()
    restore(tmp/'test.takekit')
    expect(s('#showTime')).not_to_be_checked()
    expect(s('#art')).to_have_js_property('height',1920)
    expect(s('#title')).to_have_value('夜航灯火照亮了回家的路🌙')
    s('#mp4').click()
    expect(s('#resolution')).to_have_value('1280')
    expect(s('#allRatios')).not_to_be_checked()
    s('#to').fill('0.6')
    save(s('#encode'),tmp/'vertical.mp4')
    check_video(tmp/'vertical.mp4',720,1280,15)
    s('#back').click()
    restore(ROOT/'examples/Night-Ferry.takekit')
    expect(s('#showTime')).to_be_checked()
    expect(s('#art')).to_have_js_property('width',1920)
    expect(s('#art')).to_have_js_property('height',1080)
    assert not errors,errors
    print('OK: 9 theme/shape PNGs, 5 widths, timeline pixels, portrait WebM and MP4, cancel, 3-way ZIP, identical audio, hand-off, v2 and v1 reload')


if __name__=='__main__':
    with TemporaryDirectory() as tmp,sync_playwright() as p:
        b=p.chromium.launch(channel='chrome',headless=True,args=['--mute-audio'])
        try:
            test(b.new_page(accept_downloads=True),Path(tmp))
        finally:b.close()
