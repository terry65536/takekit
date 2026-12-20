"""Optional smoke tests. Install Playwright for Python and Chrome first."""
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import urlparse
import json
import shutil
import struct
import subprocess

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def check(page, tmp):
    errors, connections = [], []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("request", lambda r: connections.append(r.url)
            if urlparse(r.url).scheme in ("https", "http", "ws", "wss") else None)

    def open_tool(slug):
        page.goto((ROOT / "index.html").as_uri())
        page.locator(f'a[href="{slug}/index.html"]').click()
        page.wait_for_url("**/" + slug + "/index.html")
        page.set_viewport_size({"width": 390, "height": 844})
        assert page.evaluate("document.body.scrollWidth <= innerWidth")
        page.set_viewport_size({"width": 1440, "height": 1020})

    def download(selector, name):
        with page.expect_download(timeout=15000) as result:
            page.click(selector)
        path = tmp / name
        result.value.save_as(str(path))
        assert path.stat().st_size
        return path

    def size(path):
        data = path.read_bytes()
        assert data[:8] == b"\x89PNG\r\n\x1a\n"
        return struct.unpack(">II", data[16:24])

    open_tool("soundstage")
    page.wait_for_function('() => document.querySelector("#clock").textContent.endsWith("01:04")')
    wav = download("#wav", "demo.wav")
    assert wav.read_bytes()[:4] == b"RIFF"
    page.set_input_files("#file", str(wav))
    page.wait_for_function('() => document.querySelector("#title").value==="demo"')
    page.fill("#title", "海岸")
    page.locator("#themes button").nth(1).click()
    sky = download("#snap", "sky.png")
    assert size(sky) == (1920, 1080)
    page.click("#record")
    page.wait_for_timeout(5200)
    webm = download("#record", "test.webm")
    assert webm.read_bytes()[:4] == bytes.fromhex("1a45dfa3")
    if shutil.which("ffprobe"):
        info = json.loads(subprocess.check_output([
            "ffprobe", "-v", "error", "-count_packets", "-show_streams",
            "-of", "json", str(webm)]))
        tracks = {s["codec_type"]: s for s in info["streams"]}
        assert int(tracks["video"]["nb_read_packets"]) > 5
        assert int(tracks["audio"]["nb_read_packets"]) > 5
        print("WebM frames:", tracks["video"]["nb_read_packets"])

    open_tool("cueruler")
    assert page.inner_text("#alerts") == "3"
    page.click("#repair")
    assert page.inner_text("#alerts") == "0"
    page.click("#undo")
    assert page.inner_text("#alerts") == "3"
    page.click("#repair")
    page.click("#earlier")
    page.fill("#drift", "-200")
    page.click("#apply")
    page.locator(".entry button").first.click()
    page.fill("#text", "今天出海\n向东")
    page.click("#edit button.primary")
    fixed = download("#vtt", "test.vtt")
    text = fixed.read_text(encoding="utf-8")
    assert text.startswith("WEBVTT\n\n00:00:00.300")
    assert "00:00:16.800" in text and "今天出海\n向东" in text
    page.on("dialog", lambda dialog: dialog.accept())
    page.set_input_files("#file", str(fixed))
    page.wait_for_function('() => document.querySelector("#filename").textContent==="test.vtt"')
    srt = download("#srt", "test.srt")
    assert "今天出海\n向东" in srt.read_text(encoding="utf-8")
    page.set_input_files("#file", {"name": "broken.srt", "mimeType": "text/plain",
                                   "buffer": b"broken"})
    page.wait_for_function('() => document.querySelector("#status").textContent.includes("未导入")')
    assert page.inner_text("#total") == "6"

    open_tool("coverpress")
    page.set_input_files("#file", str(sky))
    page.wait_for_selector("#transform")
    page.locator("#themes button").last.click()
    page.fill("#title", "写给大海\n的一封信")
    for i, target in enumerate([(1920, 1080), (1600, 1200), (1080, 1440), (1080, 1920), (1080,1080)]):
        page.locator("#formats button").nth(i).click()
        picture = download("#save", f"poster-{i}.png")
        assert size(picture) == target
        if i == 0:
            page.check("#guides")
            clean = download("#save", "clean.png")
            assert clean.read_bytes() == picture.read_bytes()
    page.click("#reset")
    assert not page.is_visible("#transform")
    assert not errors, errors
    assert not connections, connections
    print("OK: offline navigation, mobile widths, audio, image, captions and downloads")


if __name__ == "__main__":
    with TemporaryDirectory() as folder, sync_playwright() as api:
        browser = api.chromium.launch(channel="chrome", headless=True, args=["--mute-audio"])
        try:
            check(browser.new_page(accept_downloads=True), Path(folder))
        finally:
            browser.close()
