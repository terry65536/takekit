"""Export disjoint real clips in one pass, then read the ZIP with independent tools."""
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
import json
from playwright.sync_api import sync_playwright, expect
from movie_lyrics import call, times
from movie_trim import sample, compare_audio

ROOT = Path(__file__).resolve().parents[1]
DEMO = ROOT / 'examples'


def stamp(ms):
    return f'00:00:{ms//1000:02d},{ms%1000:03d}'


def check(path, tmp, source, audio, lines):
    stamps = times(source, 'v')
    assert len(stamps) == 80
    with ZipFile(path) as z:
        assert not z.testzip() and len(z.namelist()) == 2*len(lines)+1
        data = json.loads(z.read('clips.json'))
        assert data['hasAudio'] == audio and data['lyricsBurned'] == audio
        assert [x['line'] for x in data['clips']] == lines
        assert source.name not in str(data)
        if 2 not in lines:
            assert 'MIDDLE' not in str(data)
        last = 0
        for entry in data['clips']:
            f, end = entry['firstFrame']-1, entry['lastFrame']
            assert last <= f < end
            last = end
            assert (entry['sourceStartUs'], entry['sourceEndUs']) == (stamps[f], stamps[end])
            assert entry['frames'] == end-f
            file = tmp/('short-'+str(entry['line'])+'.mp4')
            file.write_bytes(z.read(entry['video']))
            got = times(file, 'v')
            assert len(got) == end-f and got[0] == 0
            assert all(abs(stamps[i]-stamps[f]-got[i-f]) <= 1 for i in range(f, end))
            marks = json.loads(call('ffprobe', '-v', 'error', '-show_packets', '-select_streams',
                                    'v', '-show_entries', 'packet=flags', '-of', 'json', file))
            assert 'K' in marks['packets'][0]['flags']
            call('ffmpeg', '-v', 'error', '-xerror', '-i', file, '-f', 'null', '-')
            if audio:
                compare_audio(source, file, stamps[f], stamps[end])
            else:
                assert times(file, 'a') == []
            sub = z.read(entry['subtitle']).decode('utf8').strip().splitlines()
            assert sub[1] == stamp(entry['captionStartMs'])+' --> '+stamp(entry['captionEndMs'])
            assert '\n'.join(sub[2:]) == entry['text']
            assert 0 <= entry['captionStartMs'] < entry['captionEndMs'] <= entry['durationMs']


def test(t, tmp):
    t.set_default_timeout(20000)
    q = t.locator
    t.goto((ROOT/'soundstage/index.html').as_uri())
    expect(q('#clock')).to_contain_text('01:04', timeout=30000)
    q('#movieProjectFile').set_input_files(DEMO/'Night-Ferry-trim.takekit')
    q('#movieConfirm').click()
    expect(q('#mixFrame')).to_contain_text('117 / 250')
    q('#mixBatch').click()
    expect(q('#batchRows button')).to_have_count(1)
    expect(q('#batchScope')).to_have_text('选区内 · 1 句')
    expect(q('#batchTotal')).to_contain_text('2.800 秒')
    expect(q('#batchArt')).to_be_visible()
    assert q('#batchArt').evaluate("""c=>c.getContext('2d')
        .getImageData(0,0,c.width,100).data.some((v,i)=>i%4!==3 && v>40)""")
    q('#batchPad').select_option('5')
    expect(q('#batchFrames')).to_have_text('原片第 81–150 帧')
    q('#batchClose').press('Escape')
    expect(q('#mixClock')).to_have_text('00:04.640')
    q('#trimClear').click()
    q('#mixCompare').click()
    expect(q('#mixBatch')).to_be_disabled()
    q('#mixCompare').click()
    q('#mixBatch').click()
    expect(q('#batchTotal')).to_have_text('已选 3 / 3 句 · 9.280 秒 · 7 个文件')
    for width in [320, 360, 390, 620, 720, 768, 800, 820, 840, 900, 960, 1024, 1440]:
        t.set_viewport_size({'width': width, 'height': 960})
        assert q('#batchBox').evaluate('d=>d.clientWidth===d.scrollWidth')
    q('#batchNone').click()
    expect(q('#batchSave')).to_be_disabled()
    q('#batchSearch').fill('does not exist')
    expect(q('#batchAll')).to_be_disabled()
    q('#batchSearch').fill('ShOrE')
    expect(q('#batchRows button')).to_have_count(1)
    q('#batchAll').click()
    q('#batchSearch').fill('')
    expect(q('#batchRows input:checked')).to_have_count(1)
    q('#line-003').click()
    expect(q('#batchCurrent')).to_have_text('第 3 句')
    expect(q('#batchRows input:checked')).to_have_count(1)
    q('#batchSeek').press('Home')
    expect(q('#batchClock')).to_contain_text('0.000 秒')
    downloads = []
    t.on('download', lambda d: downloads.append(d))
    t.evaluate("""()=>{
        const $=id=>document.getElementById(id);
        $('batchSave').click();$('batchClose').click();
    }""")
    expect(q('#batchStatus')).to_contain_text('已取消')
    expect(q('#batchSave')).to_be_enabled()
    q('#batchClose').click()
    expect(q('#mixClock')).to_have_text('00:04.640')
    assert not downloads
    q('#mixClose').click()
    q('#karaClose').click()
    q('#lyricText').fill('[00:00.1]BEGIN\n[00:00.1]First\n[00:00.72]\n[00:01.02]MIDDLE\n'
                         '[00:01.02]Second\n[00:01.82]\n[00:02.1]END\n[00:02.1]Third\n[00:02.78]')
    q('#karaOpen').click()
    q('#karaMovie').click()
    t.evaluate("""()=>{
        window.decodePasses=0;
        window.VideoDecoder=new Proxy(VideoDecoder,{construct(ctor,args){
            window.decodePasses++; return new ctor(...args)
        }});
    }""")
    for count, audio in enumerate((True, False), 1):
        src = tmp/f'source-{count}.mp4'
        sample(src, audio)
        q('#mixFile').set_input_files(src)
        expect(q('#mixName')).to_have_text(src.name)
        q('#mixBatch').click()
        expect(q('#batchArt')).to_be_visible()
        expect(q('#batchRows input:checked')).to_have_count(3)
        q('#batchPad').select_option('2')
        if not audio:
            q('#batchRows input').nth(1).uncheck()
            q('#batchBurn').uncheck()
        with t.expect_download(timeout=90000) as d:
            q('#batchSave').click()
            expect(q('#batchStatus')).to_contain_text('已请求下载',timeout=60000)
        target = tmp/f'batch-{count}.zip'
        d.value.save_as(target)
        assert d.value.suggested_filename == 'TakeKit-lines.zip'
        assert t.evaluate('window.decodePasses') == count
        check(target, tmp, src, audio, [1, 2, 3] if audio else [1, 3])
        q('#batchClose').click()
    assert len(downloads) == 2
    print('OK 13 widths, trim scope, filters, cancel, one decode per batch, 5 VFR clips, AAC/silent and SRT.')


if __name__ == '__main__':
    with TemporaryDirectory() as tmp, sync_playwright() as p:
        b = p.chromium.launch(channel='chrome', headless=True, args=['--mute-audio'])
        try:
            t = b.new_page(accept_downloads=True)
            errors = []
            t.on('pageerror', lambda e: errors.append(str(e)))
            t.on('request', lambda r: errors.append(r.url) if r.url.startswith(('http:', 'https:')) else None)
            test(t, Path(tmp))
            assert not errors, errors
        finally:
            b.close()
