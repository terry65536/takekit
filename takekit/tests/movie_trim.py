"""Verify actual per-frame cuts, AAC overlap, undoing a range and project reload."""
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
import array
import json
from playwright.sync_api import sync_playwright, expect
from movie_lyrics import call, times

ROOT = Path(__file__).resolve().parents[1]
DEMO = ROOT / 'examples'


def sample(path, audio):
    extra = []
    if audio:
        extra = ['-f', 'lavfi', '-i', 'sine=frequency=317:duration=3:sample_rate=44100', '-c:a', 'aac']
    call('ffmpeg', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=320x240:r=30:d=3',
         *extra, '-vf', r'select=not(between(n\,30\,59)*eq(mod(n\,3)\,0))', '-fps_mode', 'vfr',
         '-c:v', 'libx264', '-threads', 2, '-bf', 3, '-movflags', '+faststart', path)


def compare_audio(source, output, start, end):
    def samples(p):
        return array.array('h', call('ffmpeg', '-v', 'error', '-i', p, '-map', '0:a', '-f', 's16le', '-'))
    def packets(p):
        return call('ffmpeg', '-v', 'error', '-i', p, '-map', '0:a', '-c', 'copy', '-f', 'adts', '-')
    assert packets(output) in packets(source)
    ref = samples(source)[round(start*44100/1e6):round(end*44100/1e6)]
    got = samples(output)
    limit = min(len(ref), len(got))
    assert limit >= len(ref)-24
    # A full AAC unit before the edit point primes the decoder overlap.
    assert sum(abs(a-b) for a, b in zip(ref, got))/limit < 4


def test(t, folder):
    t.set_default_timeout(18000)
    q = t.locator
    t.goto((ROOT/'soundstage/index.html').as_uri())
    expect(q('#clock')).to_contain_text('01:04', timeout=30000)
    q('#movieProjectFile').set_input_files(DEMO/'Night-Ferry-trim.takekit')
    expect(q('#movieMedia')).to_contain_text('81–150')
    q('#movieConfirm').click()
    expect(q('#trimSummary')).to_have_text('第 81–150 帧 · 70 帧 · 2.800 秒')
    expect(q('#mixSave')).to_have_text('导出片段 MP4')
    for w in [320, 360, 390, 720, 768, 840, 900, 1024, 1440]:
        t.set_viewport_size({'width': w, 'height': 960})
        assert q('#mixBox').evaluate('d=>d.clientWidth===d.scrollWidth')
    q('#trimClear').click()
    expect(q('#mixStats')).to_contain_text('232 帧')
    expect(q('#mixSave')).to_have_text('导出歌词 MP4')
    q('#trimLine').click()
    expect(q('#trimSummary')).to_contain_text('2.800 秒')
    q('#trimStart').click()
    expect(q('#mixClock')).to_have_text('00:03.200')
    q('#mixPrev').click()
    expect(q('#mixClock')).to_have_text('00:03.160')
    expect(q('#trimLine')).to_be_disabled()
    expect(q('#trimOut')).to_be_disabled()
    q('#trimIn').click()
    expect(q('#trimSummary')).to_contain_text('71 帧')
    q('#trimEnd').click()
    expect(q('#mixClock')).to_have_text('00:05.960')
    q('#mixNext').click()
    expect(q('#mixClock')).to_have_text('00:06.000')
    expect(q('#trimIn')).to_be_disabled()
    q('#trimOut').click()
    expect(q('#trimSummary')).to_contain_text('72 帧')
    q('#mixOffset').fill('18000')
    expect(q('#mixSave')).to_be_disabled()
    expect(q('#mixStatus')).to_contain_text('选区没有歌词')
    q('#mixOffset').fill('0')
    expect(q('#mixSave')).to_be_enabled()
    t.evaluate("()=>{document.getElementById('mixSave').click();document.getElementById('mixClose').click()}")
    expect(q('#mixStatus')).to_contain_text('已取消导出')
    expect(q('#trimSummary')).to_contain_text('72 帧')
    q('#mixReset').click()
    expect(q('#trimSummary')).to_contain_text('整片')
    q('#mixClose').click()
    q('#karaClose').click()
    q('#lyricText').fill('[00:00.900]ONE<00:01.320> TWO<00:02.001>\n[00:02.096]')
    q('#karaOpen').click()
    q('#karaMovie').click()

    def seek(i):
        q('#mixSeek').evaluate('(s,n)=>{s.value=n;s.dispatchEvent(new Event("input"))}', i)
        expect(q('#mixFrame')).to_contain_text(str(i+1)+' / 80')
        expect(q('#mixPng')).to_be_enabled()

    def download(selector, destination):
        with t.expect_download(timeout=60000) as result:
            q(selector).click()
        result.value.save_as(destination)

    for audio in (True, False):
        name = 'audio' if audio else 'silent'
        src, dst = folder/(name+'.mp4'), folder/(name+'-result.mp4')
        sample(src, audio)
        stamps = times(src, 'v')
        assert len(stamps) == 80 and stamps[30]-stamps[29] > 60000
        q('#mixFile').set_input_files(src)
        expect(q('#mixName')).to_have_text(src.name)
        expect(q('#trimSummary')).to_contain_text('整片')
        seek(36)
        q('#trimLine').click()
        expect(q('#trimSummary')).to_contain_text('第 28–53 帧')
        seek(30)
        q('#trimIn').click()
        seek(48)
        q('#trimOut').click()
        expect(q('#trimSummary')).to_contain_text('19 帧')
        q('#mixPlay').click()
        expect(q('#mixPlay')).to_have_text('暂停')
        expect(q('#mixPlay')).to_have_text('播放选区')
        expect(q('#mixFrame')).to_contain_text('49 / 80')
        if audio:
            project = folder/'saved.takekit'
            q('#mixSaveProject').click()
            download('#movieConfirm', project)
            with ZipFile(project) as z:
                doc = json.loads(z.read('project.json'))
                assert doc['version'] == 6
                assert doc['tools'][0]['state']['movie']['trim'] == {'from': 30, 'to': 49}
                assert z.read('movie.mp4') == src.read_bytes()
            t.goto((ROOT/'studio.html').as_uri())
            t.locator('#projectFile').set_input_files(project)
            expect(t.locator('#contents')).to_contain_text('19 帧')
            t.locator('#confirmProject').click()
            expect(t.locator('#projectDialog')).to_be_hidden(timeout=30000)
            q = t.frame_locator('#tool-0').locator
            expect(q('#trimSummary')).to_contain_text('第 31–49 帧')
        download('#mixSave', dst)
        sidecar = folder/(name+'.srt')
        download('#trimSrt', sidecar)
        ms = round((stamps[49]-stamps[30])/1000)
        assert sidecar.read_text(encoding='utf8').splitlines()[1] == f'00:00:00,000 --> 00:00:00,{ms:03d}'
        actual = times(dst, 'v')
        expected = [s-stamps[30] for s in stamps[30:49]]
        assert len(actual) == len(expected) and all(abs(x-y) <= 1 for x, y in zip(actual, expected))
        assert actual[0] == 0
        streams = json.loads(call('ffprobe', '-v', 'error', '-show_streams', '-of', 'json', dst))['streams']
        assert len(streams) == (2 if audio else 1)
        for stream in streams:
            assert abs(float(stream['duration'])-(stamps[49]-stamps[30])/1e6) < .0011
        call('ffmpeg', '-v', 'error', '-xerror', '-i', dst, '-f', 'null', '-')
        if audio:
            compare_audio(src, dst, stamps[30], stamps[49])
        else:
            assert times(dst, 'a') == []
        # Use the exported clip as another source. New media resets the old range.
        q('#mixFile').set_input_files(dst)
        expect(q('#mixName')).to_have_text(dst.name)
        expect(q('#trimSummary')).to_contain_text('整片 · 19 帧')
        print('OK', name, '19 variable timestamps, B-frames, cut, reload and decode.')


if __name__ == '__main__':
    with TemporaryDirectory() as tmp, sync_playwright() as p:
        browser = p.chromium.launch(channel='chrome', headless=True, args=['--mute-audio'])
        try:
            t = browser.new_page(accept_downloads=True)
            errors = []
            t.on('pageerror', lambda e: errors.append(str(e)))
            t.on('request', lambda r: errors.append(r.url) if r.url.startswith(('http:', 'https:')) else None)
            test(t, Path(tmp))
            assert not errors, errors
        finally:
            browser.close()
