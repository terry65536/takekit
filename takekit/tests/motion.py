"""Edit real paths, then measure movement on a variable-rate luminance ramp."""
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
import json
from playwright.sync_api import expect, sync_playwright
from movie_lyrics import call, times

ROOT = Path(__file__).resolve().parents[1]


def exercise(t, tmp):
    q = t.locator
    t.set_default_timeout(45000)

    def load(source=None):
        t.goto((ROOT/'soundstage/index.html').as_uri())
        expect(q('#clock')).to_contain_text('01:04', timeout=45000)
        if source:
            q('#movieProjectFile').set_input_files(source)
            q('#movieConfirm').click()
            expect(q('#movieReview')).to_be_hidden(timeout=45000)
            expect(q('#batchArt')).to_be_visible()

    def download(btn, name):
        with t.expect_download(timeout=120000) as d:
            q(btn).click()
        d.value.save_as(tmp/name)
        return tmp/name

    def seek(frame):
        q('#batchSeek').evaluate('(e,v)=>{e.value=v;e.dispatchEvent(new Event("input"))}', frame)

    load(ROOT/'examples/Night-Ferry-motion.takekit')
    expect(q('#batchPanValue')).to_have_text('37.5%')
    expect(q('#batchSeek')).to_have_value('41')
    q('#batchView').click()
    expect(q('#batchMotion')).to_be_hidden()
    expect(q('#batchSeek')).to_have_value('22')
    q('#batchView').click()
    expect(q('#batchSeek')).to_have_value('41')
    q('#batchKeys').select_option('16')
    expect(q('#batchPan')).to_have_value('0')
    q('#batchKey').click()
    expect(q('#batchPan')).to_have_value('75')
    q('#batchUndo').click()
    expect(q('#batchPan')).to_have_value('0')
    q('#batchGraph').click(position={'x':q('#batchGraph').bounding_box()['width']-4, 'y':15})
    expect(q('#batchSeek')).to_have_value('66')
    seek(6)
    q('#batchKey').click()
    q('#batchPad').select_option('0')
    expect(q('#batchPad')).to_have_value('2')
    expect(q('#batchStatus')).to_contain_text('留白内有关键帧')
    q('#batchUndo').click()
    q('#batchPlay').click()
    expect(q('#batchPlay')).to_contain_text('暂停')
    expect(q('#batchSeek')).not_to_have_value('6')
    q('#batchPlay').click()
    expect(q('#batchPlay')).to_contain_text('继续')
    q('#batchPlay').click()
    expect(q('#batchPlay')).to_contain_text('试看', timeout=10000)
    expect(q('#batchSeek')).to_have_value('76')
    q('#line-002').click()
    expect(q('#batchCurve')).to_have_value('linear')
    q('#batchShape').select_option('source')
    q('#batchSaveProject').click()
    draft = download('#movieConfirm', 'source.takekit')
    load(draft)
    expect(q('#batchShape')).to_have_value('source')
    q('#batchShape').select_option('9:16')
    expect(q('#batchDots i')).to_have_count(3)
    q('#batchMode').select_option('fit')
    expect(q('#batchMotion')).to_be_hidden()
    q('#batchMode').select_option('crop')
    q('#batchKeys').select_option('112')
    expect(q('#batchPan')).to_have_value('100')
    for width in [320, 390, 480, 768, 815, 971, 1024, 1440]:
        t.set_viewport_size({'width':width, 'height':930})
        assert q('#batchBox').evaluate('b=>b.scrollWidth===b.clientWidth')
    # The center luminance changes linearly with vertical position. Dropping
    # alternate frames in one interval detects index-based panning.
    src = tmp/'ramp.mp4'
    call('ffmpeg','-v','error','-f','lavfi','-i','color=black:size=324x576:rate=30:duration=3',
         '-vf',r'geq=lum=32+180*Y/H:cb=128:cr=128,select=not(between(n\,6\,35)*eq(mod(n\,2)\,1))',
         '-fps_mode','vfr','-threads',2,'-an','-c:v','libx264','-bf',3,src)
    stamps = times(src,'v')
    assert len(stamps) == 75
    load()
    q('#lyricOpen').click()
    q('#lyricText').fill('[00:00.000]Top to bottom\n[00:02.700]')
    q('#karaOpen').click()
    q('#karaMovie').click()
    q('#mixFile').set_input_files(src)
    q('#mixBatch').click()
    q('#batchBurn').uncheck()
    q('#batchShape').select_option('16:9')
    q('#batchMode').select_option('crop')
    seek(0)
    q('#batchPan').press('Home')
    q('#batchKey').click()
    seek(60)
    q('#batchPan').press('End')
    q('#batchCurve').select_option('linear')
    seek(15)
    expect(q('#batchPan')).to_have_value('32')
    t.evaluate("""()=>{window.decodes=0;window.VideoDecoder=new Proxy(VideoDecoder,{
        construct(c,args){window.decodes++;return new c(...args)}})}""")
    with ZipFile(download('#batchSave', 'ramp.zip')) as z:
        manifest = json.loads(z.read('clips.json'))
        assert not manifest['hasAudio']
        clip = manifest['clips'][0]
        assert 'pan' not in clip and clip['motion'] == {'curve':'linear','keys':[
            {'frame':1,'timeUs':0,'pan':0}, {'frame':61,'timeUs':2500000,'pan':100}]}
        video = tmp/'result.mp4'
        video.write_bytes(z.read(clip['video']))
    assert t.evaluate('window.decodes') == 1
    pts = times(video,'v')
    assert len(pts)==66 and all(abs(a-b)<=1 for a,b in zip(pts,stamps))
    data = call('ffmpeg','-v','error','-threads',2,'-i',video,'-vf','scale=4:4',
                '-fps_mode','passthrough','-pix_fmt','gray','-f','rawvideo','-')
    assert len(data)==len(pts)*16
    light = [sum(data[i:i+16])/16 for i in range(0,len(data),16)]
    assert light[-1]-light[0]>125
    errors = [abs((v-light[0])/(light[-1]-light[0])-min(us/2500000,1))
              for us,v in zip(pts, light)]
    assert max(errors)<0.03, max(errors)
    print('OK v9, cover, undo, play, original, padding, 66 VFR frames, one decode. Max error',max(errors))


if __name__ == '__main__':
    with TemporaryDirectory() as tmp, sync_playwright() as p:
        b = p.chromium.launch(channel='chrome',headless=True,args=['--mute-audio'])
        try:
            t = b.new_page(accept_downloads=True)
            errors = []
            t.on('pageerror',lambda e: errors.append(str(e)))
            t.on('request',lambda r: errors.append(r.url) if r.url.startswith(('http:','https:')) else None)
            exercise(t,Path(tmp))
            assert not errors, errors
        finally:
            b.close()
