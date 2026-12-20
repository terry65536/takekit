"""Exercise the crop guide and verify output pixels, timestamps and legacy framing."""
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
import json
from playwright.sync_api import expect, sync_playwright
from movie_lyrics import call, times

ROOT = Path(__file__).resolve().parents[1]
DEMO = ROOT/'examples'


def run(t, tmp):
    q = t.locator
    t.set_default_timeout(30000)

    def load(path):
        t.goto((ROOT/'soundstage/index.html').as_uri())
        expect(q('#clock')).to_contain_text('01:04', timeout=45000)
        if path:
            q('#movieProjectFile').set_input_files(path)
            q('#movieConfirm').click()
            expect(q('#movieReview')).to_be_hidden()
            expect(q('#batchArt')).to_be_visible()

    def save(button, name):
        with t.expect_download(timeout=100000) as d:
            q(button).click()
        target = tmp/name
        d.value.save_as(target)
        return target

    # The older portrait project exercises the subtitle editor, not batch reframing.
    for example, version in [('Night-Ferry-vertical.takekit', 2), ('Night-Ferry-reframe.takekit', 8)]:
        with ZipFile(DEMO/example) as z:
            assert json.loads(z.read('project.json'))['version'] == version
    load(DEMO/'Night-Ferry-reframe.takekit')
    expect(q('#batchShape')).to_have_value('9:16')
    expect(q('#batchGuide')).to_be_visible()
    expect(q('#batchFrames')).to_contain_text('1080 × 1920')
    expect(q('#batchSeek')).to_have_value('135')
    expect(q('#batchPan')).to_have_value('75')
    q('#batchView').click()
    expect(q('#batchSeek')).to_have_value('131')
    expect(q('#batchGuide')).to_be_hidden()
    q('#batchSaveProject').click()
    path = save('#movieConfirm', 'poster.takekit')
    load(path)
    expect(q('#batchView')).to_have_text('看短片')
    expect(q('#batchSeek')).to_have_value('131')
    q('#batchView').click()
    q('#line-001').click()
    expect(q('#batchPan')).to_have_value('0')
    q('#line-002').click()
    expect(q('#batchPan')).to_have_value('75')
    q('#batchMode').select_option('fit')
    expect(q('#batchGuide')).to_be_hidden()
    q('#batchMode').select_option('crop')
    expect(q('#batchPan')).to_have_value('75')
    for width in (320, 360, 490, 820, 970, 1024, 1440):
        t.set_viewport_size({'width': width, 'height': 960})
        assert q('#batchBox').evaluate('d=>d.clientWidth===d.scrollWidth')
    # Drag across the source and check both limits, then release capture.
    guide = q('#batchGuide')
    guide.scroll_into_view_if_needed()
    rect = guide.bounding_box()
    y = rect['y'] + rect['height'] / 2
    t.mouse.move(rect['x'] + rect['width'] / 2, y)
    t.mouse.down()
    t.mouse.move(rect['x'] + 3, y, steps=4)
    expect(q('#batchPan')).to_have_value('0')
    t.mouse.move(rect['x'] + rect['width'] - 3, y, steps=4)
    expect(q('#batchPan')).to_have_value('100')
    t.mouse.up()
    t.mouse.move(rect['x'] + 3, y)
    expect(q('#batchPan')).to_have_value('100')
    q('#line-001').click()
    expect(q('#batchPan')).to_have_value('0')
    q('#batchShape').select_option('source')
    expect(q('#batchView')).to_be_hidden()
    q('#batchSaveProject').click()
    with ZipFile(save('#movieConfirm', 'legacy.takekit')) as z:
        doc = json.loads(z.read('project.json'))
        assert doc['version'] == 7
        assert 'output' not in doc['tools'][0]['state']['batch']

    # Portrait video has red at the top and blue at the bottom. A horizontal
    # crop reaches different color bands in adjacent lines on the same source.
    src = tmp/'bars.mp4'
    call('ffmpeg', '-v', 'error', '-f', 'lavfi', '-i', 'color=black:size=324x576:rate=30:duration=3',
         '-vf', r'drawbox=x=0:y=0:w=324:h=220:color=red:t=fill,drawbox=x=0:y=356:w=324:h=220:color=blue:t=fill,select=not(between(n\,30\,59)*eq(mod(n\,3)\,0))',
         '-fps_mode', 'vfr', '-threads', '2', '-an', '-c:v', 'libx264', '-bf', '3', src)
    stamps = times(src, 'v')
    assert len(stamps) == 80
    load(None)
    q('#lyricOpen').click()
    q('#lyricText').fill('[00:00.000]Top\n[00:01.260]Bottom\n[00:02.700]')
    q('#karaOpen').click()
    q('#karaMovie').click()
    q('#mixFile').set_input_files(src)
    q('#mixBatch').click()
    q('#batchBurn').uncheck()
    q('#batchShape').select_option('16:9')
    q('#batchMode').select_option('crop')
    expect(q('#batchAxis')).to_contain_text('上下')
    q('#line-001').click()
    g = q('#batchGuide')
    expect(g).to_be_visible()
    g.click(position={'x': 10, 'y': 4})
    expect(q('#batchPan')).to_have_value('0')
    q('#line-002').click()
    q('#batchPan').press('End')
    expect(q('#batchPan')).to_have_value('100')
    q('#batchCenter').click()
    expect(q('#batchPan')).to_have_value('50')
    q('#batchPan').press('End')
    t.evaluate("""()=>{window.decodes=0;window.VideoDecoder=new Proxy(VideoDecoder,{
        construct(c,args){window.decodes++;return new c(...args)}})}""")
    with ZipFile(save('#batchSave', 'horizontal.zip')) as z:
        assert not z.testzip() and len(z.namelist()) == 5
        data = json.loads(z.read('clips.json'))
        assert not data['hasAudio'] and not data['lyricsBurned']
        assert (data['width'], data['height']) == (576, 324)
        assert (data['sourceWidth'], data['sourceHeight']) == (324, 576)
        assert [clip['pan'] for clip in data['clips']] == [0, 100]
        for idx, clip in enumerate(data['clips']):
            path = tmp/f'piece{idx}.mp4'
            path.write_bytes(z.read(clip['video']))
            v = json.loads(call('ffprobe', '-v', 'error', '-show_streams', '-of', 'json', path))['streams']
            assert len(v)==1 and (v[0]['width'],v[0]['height']) == (576,324)
            pts = times(path, 'v')
            start, end = clip['firstFrame']-1, clip['lastFrame']
            assert len(pts)==end-start and all(abs(pts[k-start]-stamps[k]+stamps[start])<=1 for k in range(start,end))
            pixels = call('ffmpeg', '-v', 'error', '-threads', '2', '-i', path, '-vf', 'scale=16:10',
                          '-fps_mode', 'passthrough', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-')
            assert len(pixels)==16*10*3*len(pts)
            assert min(pixels[2*idx::3])>220 and max(pixels[2-2*idx::3])<28
    assert t.evaluate('window.decodes') == 1
    print('OK v8 preview, v7 fallback, portrait VFR to landscape, axis, pixel colors, timestamps and one decode.')


if __name__ == '__main__':
    with TemporaryDirectory() as tmp, sync_playwright() as p:
        browser=p.chromium.launch(channel='chrome', headless=True, args=['--mute-audio'])
        try:
            t=browser.new_page(accept_downloads=True)
            errors=[]
            t.on('pageerror', lambda e:errors.append(str(e)))
            t.on('request', lambda r:errors.append(r.url) if r.url.startswith(('http:','https:')) else None)
            run(t,Path(tmp))
            assert not errors,errors
        finally:
            browser.close()
