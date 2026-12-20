"""Test MP4 remux, independent FFmpeg extraction, offline replay and cancellation."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import subprocess

from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]


def call(*args):
    return subprocess.check_output([str(x) for x in args],
                                   creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))


def packets(path, stream):
    return json.loads(call("ffprobe", "-v", "error", "-select_streams", stream, "-show_packets",
                           "-show_entries", "packet=pts,dts,duration,size,flags", "-of", "json", path))["packets"]


def elementary(path, stream, fmt):
    return call("ffmpeg", "-v", "error", "-i", path, "-map", "0:" + stream, "-c", "copy", "-f", fmt, "pipe:1")


def normalized(data):
    return data.decode("utf-8-sig").replace("\r\n", "\n").strip()


def verify(source, result, sound, expected):
    streams = json.loads(call("ffprobe", "-v", "error", "-show_streams", "-of", "json", result))["streams"]
    assert [s["codec_name"] for s in streams] == ["h264"] + ["aac"] * int(sound) + ["mov_text"] * len(expected)
    for stream, fmt in [("v:0", "h264")] + ([("a:0", "adts")] if sound else []):
        before = elementary(source, stream, fmt)
        assert before and before == elementary(result, stream, fmt), stream
        original = packets(source, stream)
        assert original and original == packets(result, stream), stream
        print(stream, len(before), "bytes and", len(original), "packet timestamps identical")
    for i, (lang, text) in enumerate(expected.items()):
        track = streams[len(streams) - len(expected) + i]
        assert track["codec_tag_string"] == "tx3g" and track["tags"]["language"] == lang
        assert track["disposition"]["default"] == int(i == 0)
        output = call("ffmpeg", "-v", "error", "-i", result, "-map", f"0:s:{i}", "-f", "srt", "pipe:1")
        assert normalized(output) == text.strip(), (lang, output, text)
    call("ffmpeg", "-v", "error", "-xerror", "-threads", "2", "-i", result, "-f", "null", "-")
    print(result.name, list(expected), "match, decoded successfully")


def script(first, second):
    return f"1\n00:00:00,500 --> 00:00:01,500\n{first}\n\n2\n00:00:02,000 --> 00:00:02,600\n{second}\n"


def test(t, tmp, portrait):
    name = "silent" if portrait else "sound"
    source, result = tmp / (name + ".mp4"), tmp / (name + ".soft.mp4")
    width, height, fps = (360, 640, 24) if portrait else (640, 360, 30)
    audio = [] if portrait else ["-f", "lavfi", "-i", "sine=frequency=440:duration=3:sample_rate=44100",
                                 "-c:a", "aac", "-movflags", "+faststart"]
    call("ffmpeg", "-v", "error", "-f", "lavfi", "-i", f"testsrc2=s={width}x{height}:r={fps}:d=3",
         *audio, "-c:v", "libx264", "-bf", "3", "-threads", "2", source)
    assert any(p["pts"] != p["dts"] for p in packets(source, "v:0"))
    zh, en = script("海岸", "海风"), script("Seaside", "Sea breeze")
    dual = script("海岸\nSeaside", "海风\nSea breeze")
    expected = {"zho": zh} if portrait else {"mul": dual, "zho": zh, "eng": en}
    sub = tmp / (name + ".srt")
    sub.write_text((zh if portrait else dual).replace("海岸", "<i>海岸</i>"), encoding="utf-8")
    t.goto((ROOT / "cueruler/index.html").as_uri())
    q = t.locator
    q("#file").set_input_files(sub)
    expect(q("#filename")).to_have_text(sub.name)
    q("#mediaFile").set_input_files(source)
    expect(q("#player")).to_have_js_property("videoWidth", width)
    q("#softOpen").click()
    expect(q("#softCaption")).to_contain_text("海岸")
    q("#softNext").click()
    expect(q("#softCaption")).to_contain_text("海风")
    q("#softPrev").click()
    expect(q("#softCaption")).to_contain_text("海岸")
    q("#softDownload").evaluate("b=>{b.click(); document.getElementById('softClose').click()}")
    expect(q("#softDialog")).to_be_hidden()
    q("#softOpen").click()
    expect(q("#softDownload")).to_be_enabled()
    if portrait:
        expect(q("#softSplit")).to_be_disabled()
        q("#softFirst").select_option("zho")
    else:
        q("#softSplit").click()
        q("#softFirst").select_option("eng")
        expect(q("#softDownload")).to_be_disabled()
        expect(q("#softNote")).to_contain_text("不同的语言")
        q("#softFirst").select_option("zho")
        q("#softTracks button").nth(2).click()
        expect(q("#softCaption")).to_have_text("Seaside")
        for width_px in (320, 360, 768, 1280):
            t.set_viewport_size({"width": width_px, "height": 860})
            assert q("#softDialog").evaluate("d=>d.scrollWidth<=d.clientWidth")
    q("#softTracks button").last.click()
    expect(q("#softCaption")).to_be_hidden()
    expect(q("#softSrt")).to_be_disabled()
    with t.expect_download() as d:
        q("#softDownload").click()
    assert d.value.suggested_filename == result.name
    d.value.save_as(result)
    q("#softReplay").click()
    expect(q("#softRead")).to_be_visible()
    expect(q("#softCaption")).to_contain_text("海岸")
    q("#softBack").click()
    expect(q("#softDownload")).to_be_visible()
    q("#softClose").click()
    verify(source, result, not portrait, expected)
    t.reload()
    q("#mediaFile").set_input_files(result)
    expect(q("#player")).to_have_js_property("videoWidth", width)
    q("#softOpen").click()
    expect(q("#softRead")).to_be_visible()
    expect(q("#softDownload")).to_be_hidden()
    expect(q("#softTracks button")).to_have_count(len(expected) + 1)
    for i, (lang, text) in enumerate(expected.items()):
        q("#softTracks button").nth(i).click()
        with t.expect_download() as d:
            q("#softSrt").click()
        assert d.value.suggested_filename.endswith("." + lang + ".srt")
        assert normalized(d.value.path().read_bytes()) == text.strip()
    q("#softClose").click()


if __name__ == "__main__":
    with TemporaryDirectory() as tmp, sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", headless=True, args=["--mute-audio"])
        errors, downloads = [], []
        try:
            page = browser.new_page(accept_downloads=True)
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on("request", lambda r: errors.append(r.url) if r.url.startswith(("http:", "https:")) else None)
            page.on("download", lambda d: downloads.append(d.suggested_filename))
            for portrait in (False, True):
                test(page, Path(tmp), portrait)
            assert not errors, errors
            assert len(downloads) == 6, downloads
            print("Offline single/triple authoring, cancellation, replay and SRT downloads OK")
        finally:
            browser.close()
