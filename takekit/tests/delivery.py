"""Run locally with Python, Playwright and installed Chrome. No platform login."""
from io import BytesIO
import json
from pathlib import Path
from zipfile import ZipFile

from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
EX = ROOT / "examples"


def check_zip(raw):
    with ZipFile(BytesIO(raw)) as archive:
        assert archive.testzip() is None and len(archive.namelist()) == 10
        manifest = json.loads(archive.read("manifest.json"))
        assert manifest["version"] == 1 and manifest["timeUnit"] == "ms"
        assert len(manifest["tracks"]) == 3
        for i, lang in enumerate(("mul", "zho", "eng"), 1):
            track = manifest["tracks"][i - 1]
            stem = f"0{i}-{lang}"
            assert track == dict(language=lang, count=3, start=300, end=9900, review=[],
                                 files=[stem + "." + ext for ext in ("bcc", "srt", "vtt")])
            data = archive.read(stem + ".bcc")
            assert data == (EX / f"night.{lang}.bcc").read_bytes()
            rows = json.loads(data)["body"]
            assert [r["location"] for r in rows] == [2] * 3
            assert [(r["from"], r["to"]) for r in rows] == [(0.3, 3), (3.2, 6), (6.1, 9.9)]
            for ext in ("srt", "vtt"):
                text = archive.read(stem + "." + ext).decode("utf-8").strip()
                if ext == "vtt":
                    assert text.startswith("WEBVTT\n\n")
                    text = text[8:]
                parts = text.split("\n\n")
                assert len(parts) == 3
                for j, (part, row) in enumerate(zip(parts, rows), 1):
                    lines = part.splitlines()
                    if ext == "srt":
                        assert lines.pop(0) == str(j)
                    a, b = lines.pop(0).replace(",", ".").split(" --> ")
                    assert a == f"00:00:{row['from']:06.3f}" and b == f"00:00:{row['to']:06.3f}"
                    assert "\n".join(lines) == row["content"]


def test(t):
    q = t.locator
    downloads, errors = [], []
    t.on("pageerror", lambda e: errors.append(str(e)))
    t.on("request", lambda r: errors.append(r.url) if r.url.startswith(("http:", "https:")) else None)
    t.on("download", lambda d: downloads.append(d.suggested_filename))
    t.set_default_timeout(25000)

    def download(selector):
        with t.expect_download() as item:
            q(selector).click()
        return item.value.path().read_bytes()

    t.goto((ROOT / "cueruler/index.html").as_uri())
    q("#deliveryOpen").click()
    expect(q("#dlZip")).to_be_disabled()
    q("#dlFilter").check()
    expect(q("#dlRows .dlRow")).to_have_count(3)
    q("#dlDemo").click()
    expect(q("#dlTabs button")).to_have_count(3)
    q("#dlZip").evaluate("b=>{b.click(); document.querySelector('#dlClose').click()}")
    expect(q("#deliveryDialog")).to_be_hidden()
    expect(q("#total")).to_have_text("6")
    q("#deliveryOpen").click()
    q("#dlFilter").check()
    q("#dlRows button").first.click()
    expect(q("#heading")).to_contain_text("第 2 条")
    q("#close").click()
    q("#file").set_input_files(EX / "night.mul.bcc")
    expect(q("#filename")).to_have_text("night.mul.bcc")
    q("#file").set_input_files(dict(name="bad.bcc", mimeType="application/json", buffer=b'{"body":[null]}'))
    expect(q("#status")).to_contain_text("未导入")
    expect(q("#filename")).to_have_text("night.mul.bcc")
    q("#search").fill("船")
    q("#deliveryOpen").click()
    q("#dlSplit").click()
    expect(q("#dlRows .dlRow")).to_have_count(3)
    q("#dlFirst").select_option("eng")
    expect(q("#dlZip")).to_be_disabled()
    expect(q("#dlBcc")).to_be_disabled()
    q("#dlFirst").select_option("zho")
    q("#dlOne").click()
    expect(q("#dlFirst")).to_have_value("und")
    q("#dlSplit").click()
    for width in (320, 360, 768, 1024, 1440):
        t.set_viewport_size(dict(width=width, height=850))
        assert q("#deliveryDialog").evaluate("d=>d.scrollWidth<=d.clientWidth")
    q("#dlTabs button").last.click()
    expect(q(".dlLine").first).to_have_text("Sunset turns the sea red.")
    assert download("#dlBcc") == (EX / "night.eng.bcc").read_bytes()
    data = download("#dlZip")
    check_zip(data)
    q("#dlClose").click()
    expect(q("#search")).to_have_value("船")
    q("#pairOpen").click()
    q("#pairBaseFile").set_input_files(EX / "night.zho.bcc")
    expect(q("#pairBaseName")).to_have_text("night.zho.bcc")
    q("#pairSideFile").set_input_files(EX / "night.eng.bcc")
    expect(q("#pairStats")).to_contain_text("首句已对齐")
    assert download("#pairDownload").decode() == (EX / "night.bilingual.srt").read_text(encoding="utf-8")
    q("#pairClose").click()
    many = [{"from": i, "to": i + 1, "content": "Line " + str(i + 1)} for i in range(55)]
    q("#file").set_input_files(dict(name="many.bcc", mimeType="application/json",
                                   buffer=json.dumps(dict(body=many)).encode()))
    expect(q("#total")).to_have_text("55")
    q("#deliveryOpen").click()
    expect(q("#dlSplit")).to_be_disabled()
    q("#dlNext").click()
    expect(q(".dlLine").first).to_have_text("Line 26")
    q("#dlNext").click()
    expect(q(".dlLine").last).to_have_text("Line 55")
    q("#dlFilter").check()
    expect(q("#dlRows")).to_contain_text("没有待复查")
    q("#dlClose").click()
    t.goto((ROOT / "studio.html").as_uri())
    q("#projectFile").set_input_files(EX / "Night-Ferry-bilingual.takekit")
    q("#confirmProject").click()
    expect(q("#projectDialog")).to_be_hidden(timeout=50000)
    q = t.frame_locator("#tool-1").locator
    expect(q("#total")).to_have_text("3")
    q("#deliveryOpen").click()
    q("#dlSplit").click()
    assert download("#dlZip") == data
    q("#dlClose").click()
    q("#mediaFile").set_input_files(EX / "Night-Ferry-soft.mp4")
    expect(q("#mediaName")).to_have_text("Night-Ferry-soft.mp4")
    q("#softOpen").click()
    q("#softPack").click()
    expect(q("#dlSettings")).to_be_hidden()
    assert download("#dlZip") == data
    q("#dlClose").click()
    expect(q("#softDialog")).to_be_visible()
    q("#softClose").click()
    expect(q("#filename")).to_have_text("night.bilingual.srt")
    assert len(downloads) == 5, downloads
    assert not errors, errors
    print("BCC input, failure recovery, pairing, 55 rows, cancellation, 5 widths, 9 files and 3 identical ZIPs passed.")


if __name__ == "__main__":
    with sync_playwright() as p:
        b = p.chromium.launch(channel="chrome", headless=True, args=["--mute-audio"])
        try:
            test(b.new_page(accept_downloads=True))
        finally:
            b.close()
