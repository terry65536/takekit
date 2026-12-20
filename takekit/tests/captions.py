"""Offline export regression. Uses headless Chrome, FFmpeg and temporary fixtures only."""
from pathlib import Path
from tempfile import TemporaryDirectory
import subprocess
import json
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]


def call(*args):
    return subprocess.check_output([str(x) for x in args], creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))


def test(t, tmp, portrait):
    width, height = (360, 640) if portrait else (640, 360)
    rate = 24 if portrait else 30
    source, result = tmp / "source.mp4", tmp / "export.mp4"
    tracks = [] if portrait else ["-f", "lavfi", "-i", "sine=frequency=440:duration=3:sample_rate=44100", "-c:a", "aac"]
    call("ffmpeg", "-v", "error", "-f", "lavfi", "-i",
         f"color=c=0x27283f:s={width}x{height}:r={rate}:d=3",
         *tracks, "-c:v", "libx264", "-bf", "3", "-threads", "2", "-movflags", "+faststart", source)
    t.goto((ROOT / "cueruler/index.html").as_uri())
    sub = "1\n00:00:00,500 --> 00:00:01,500\n<i>海岸</i>\nSeaside\n\n2\n00:00:02,000 --> 00:00:02,500\n海风\n"
    t.evaluate("""([data, text])=>{
      const dt=new DataTransfer();
      dt.items.add(new File([text],'paired.srt',{type:'text/plain'}));
      dt.items.add(new File([new Uint8Array(data)],'movie.mp4',{type:'video/mp4'}));
      window.dispatchEvent(new DragEvent('drop',{dataTransfer:dt}));
    }""",[list(source.read_bytes()), sub])
    expect(t.locator("#filename")).to_have_text("paired.srt")
    expect(t.locator("#player")).to_have_js_property("videoWidth", width)
    t.click("#burnOpen")
    expect(t.locator("#burnDialog")).to_be_visible()
    expect(t.locator("#burnTime")).to_have_text("00:00:00.800")
    t.click("#burnNext")
    expect(t.locator("#burnTime")).to_have_text("00:00:02.250")
    t.click("#burnPrev")
    expect(t.locator("#burnTime")).to_have_text("00:00:00.800")
    t.locator("#burnThemes button").last.click()
    t.locator("#burnPositions button").nth(1).click()
    with t.expect_download() as still:
        t.click("#burnStill")
    assert still.value.path().read_bytes()[:8] == b"\x89PNG\r\n\x1a\n"
    # Cancel in the same browser turn so tiny fixtures cannot finish first.
    t.evaluate("()=>{document.querySelector('#burnStart').click(); document.querySelector('#burnClose').click()}")
    expect(t.locator("#burnNote")).to_contain_text("已取消")
    with t.expect_download(timeout=60000) as movie:
        t.click("#burnStart")
    movie.value.save_as(str(result))
    source_info = json.loads(call("ffprobe","-v","error","-show_streams","-of","json",source))
    assert source_info['streams'][0]['has_b_frames'] > 0
    info = json.loads(call("ffprobe","-v","error","-show_streams","-count_frames","-of","json",result))
    v = info["streams"][0]
    assert (v["width"],v["height"],int(v["nb_read_frames"])) == (width,height,3*rate)
    assert len(info["streams"]) == (1 if portrait else 2)
    assert abs(float(v["duration"])-3) < .001
    if not portrait:
        def audio(f):
            return call("ffmpeg","-v","error","-i",f,"-map","0:a:0","-c","copy","-f","adts","-")
        assert audio(source) == audio(result)
    # On the flat background, every frame with a caption has bright text.
    raw = call("ffmpeg","-v","error","-i",result,"-vf","scale=180:160","-pix_fmt","gray","-f","rawvideo","-")
    n = 180 * 160
    lit = [max(raw[i:i+n]) > 115 for i in range(0,len(raw),n)]
    expected = [rate/2<=i<1.5*rate or 2*rate<=i<2.5*rate for i in range(3*rate)]
    assert lit == expected, [i for i in range(len(lit)) if lit[i]!=expected[i]]
    print("OK", width, height, rate, len(lit), "frames", sum(lit), "captioned")


if __name__ == "__main__":
    with sync_playwright() as p:
        b=p.chromium.launch(channel="chrome", headless=True, args=["--mute-audio"])
        errors=[]
        try:
            for portrait in (False,True):
                with TemporaryDirectory() as folder:
                    t=b.new_page(accept_downloads=True)
                    t.on('pageerror',lambda err:errors.append(str(err)))
                    t.on('request',lambda r:errors.append(r.url) if r.url.startswith(('http:','https:')) else None)
                    test(t,Path(folder),portrait)
                    t.close()
            assert not errors,errors
        finally:
            b.close()
