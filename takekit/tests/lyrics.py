"""Offline lyrics round trip, local handoff and frame-accurate three-format cut."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
import subprocess

from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
EX = ROOT / "examples"


def run(*args):
    return subprocess.check_output(args, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))


def verify_batch(path, tmp):
    sounds = []
    with ZipFile(path) as z:
        assert z.testzip() is None and len(z.namelist()) == 3
        for w, h in [(1280, 720), (720, 1280), (720, 720)]:
            name = f"Soundstage-{w}x{h}.mp4"
            movie = tmp / name
            movie.write_bytes(z.read(name))
            v, a = json.loads(run("ffprobe", "-v", "error", "-show_streams", "-of", "json", movie))["streams"]
            assert (v["width"], v["height"], v["nb_frames"], a["codec_name"]) == (w, h, "25", "aac")
            sounds.append(run("ffmpeg", "-v", "error", "-i", movie, "-map", "0:a", "-c", "copy", "-f", "adts", "-"))
            # Frames are relative to the export, but the lyrics use the song clock.
            pixels = run("ffmpeg", "-v", "error", "-threads", "2", "-i", movie,
                         "-vf", "crop=iw:trunc(ih*0.23/2)*2:0:ih-oh,scale=240:64:flags=area",
                         "-an", "-pix_fmt", "gray", "-f", "rawvideo", "-")
            n = 240 * 64
            assert len(pixels) == 25 * n
            for i in range(25):
                count = sum(px > 170 for px in pixels[i*n:(i+1)*n])
                assert (count > 80) == (i < 10 or i >= 15), (name, i, count)
    assert sounds[0] and sounds[0] == sounds[1] == sounds[2]


def test(t, tmp):
    errors = []
    t.on("pageerror", lambda e: errors.append(str(e)))
    t.on("request", lambda r: errors.append(r.url) if r.url.startswith(("http:", "https:")) else None)
    t.set_default_timeout(30000)

    def save(button, path):
        with t.expect_download(timeout=100000) as d:
            button.click()
        d.value.save_as(tmp / path)
        return (tmp / path).read_bytes()

    def slide(node, value):
        node.evaluate('(s,n)=>{s.value=n;s.dispatchEvent(new Event("input"))}', value)

    t.goto((ROOT / "studio.html").as_uri())
    s = t.frame_locator("#tool-0").locator
    q = t.frame_locator("#tool-1").locator
    tabs = t.locator("[role=tab]")
    s("body.joined").wait_for()
    expect(s("#clock")).to_contain_text("01:04")
    s("#lyricOpen").click()
    expect(s("#lyricApply")).to_be_disabled()
    s("#lyricDemo").click()
    expect(s("#lyricText")).to_have_value((EX / "Night-Ferry.lrc").read_text(encoding="utf8"))
    tabs.nth(1).click()
    expect(tabs.first).to_have_attribute("aria-selected", "true")
    for w in (320, 360, 760, 820, 900, 1440):
        t.set_viewport_size(dict(width=w, height=920))
        assert s("#lyricBox").evaluate("d=>d.scrollWidth<=d.clientWidth")
    slide(s("#lyricSeek"), 3100)
    expect(s("#lyricCounter")).to_contain_text("间奏")
    s("#lyricNext").click()
    expect(s("#lyricClock")).to_have_text("00:03.200")
    s("#lyricPrev").click()
    expect(s("#lyricClock")).to_have_text("00:00.300")
    s("#lyricLate").click()
    expect(s("#lyricCounter")).to_contain_text("间奏")
    s("#lyricEarly").click()
    expect(s("#lyricCounter")).to_contain_text("第 1 句")
    s("#lyricPlay").click()
    expect(s("#lyricPlay")).to_have_attribute("aria-label", "暂停预览")
    s("#lyricPlay").click()
    s("#lyricText").fill("missing timestamp")
    expect(s("#lyricApply")).to_be_disabled()
    s("#lyricFile").set_input_files(EX / "Night-Ferry.lrc")
    expect(s("#lyricApply")).to_be_enabled()
    s("#lyricFile").set_input_files(dict(name="bad.lrc", mimeType="text/plain", buffer=b"[00:65]bad"))
    expect(s("#lyricStatus")).to_contain_text("未替换")
    expect(s("#lyricText")).to_have_value((EX / "Night-Ferry.lrc").read_text(encoding="utf8"))
    s("#lyricColors button").nth(1).click()
    s("#lyricModes button").last.click()
    slide(s("#lyricSeek"), 4600)
    s("#lyricApply").click()
    expect(s("#lyricNow")).to_contain_text("一艘小船")
    expect(s("#showTime")).to_be_disabled()
    s("#lyricEnabled").uncheck()
    expect(s("#showTime")).to_be_checked()
    s("#lyricEnabled").check()
    s("#lyricOpen").click()
    s("#lyricText").fill("")
    expect(s("#lyricApply")).to_contain_text("移除")
    s("#lyricCancel").click()
    expect(s("#lyricNow")).to_contain_text("一艘小船")
    t.locator("#saveProject").click()
    save(t.locator("#confirmProject"), "saved.takekit")
    with ZipFile(tmp / "saved.takekit") as z:
        d = json.loads(z.read("project.json"))
        assert d["version"] == 4
        opts = d["tools"][0]["state"]["lyrics"]
        assert opts["color"] == "mint" and opts["mode"] == "line"
    t.reload()
    t.locator("#projectFile").set_input_files(tmp / "saved.takekit")
    t.locator("#confirmProject").click()
    expect(t.locator("#projectDialog")).to_be_hidden(timeout=50000)
    expect(s("#lyricNow")).to_contain_text("小船")
    s("#lyricOpen").click()
    expect(s("#lyricColors button").nth(1)).to_have_attribute("aria-pressed", "true")
    expect(s("#lyricModes button").last).to_have_attribute("aria-pressed", "true")
    s("#lyricCancel").click()
    tabs.nth(1).click()
    q("body.joined").wait_for()
    q("#file").set_input_files(EX / "night.mul.bcc")
    expect(q("#total")).to_have_text("3")
    q("#search").fill("小船")
    assert save(q("#lrcSave"), "test.lrc").decode() == (EX / "night.bilingual.lrc").read_text(encoding="utf8")
    q("#lrcSend").click()
    expect(s("#lyricText")).to_have_value((tmp / "test.lrc").read_text(encoding="utf8"))
    s("#lyricApply").click()
    s("#mp4").click()
    s("#resolution").select_option("1280")
    s("#from").fill("2.60")
    s("#to").fill("3.60")
    s("#allRatios").check()
    save(s("#encode"), "three.zip")
    verify_batch(tmp / "three.zip", tmp)
    s("#back").click()
    expect(s("#exportBox")).to_be_hidden()
    s("#reset").click()
    expect(s("#lyricEnabled")).not_to_be_checked()
    s("#lyricOpen").click()
    s("#lyricText").fill("")
    s("#lyricApply").click()
    expect(s("#lyricStrip")).to_be_hidden()
    assert not errors, errors
    print("OK: LRC, cancellation, 6 widths, styles, v4 restore, BCC handoff, 3 cuts, 75 frames, gap and AAC.")


if __name__ == "__main__":
    with TemporaryDirectory() as tmp, sync_playwright() as p:
        b = p.chromium.launch(channel="chrome", headless=True, args=["--mute-audio"])
        try:
            test(b.new_page(accept_downloads=True), Path(tmp))
        finally:
            b.close()
