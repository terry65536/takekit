"""Offline browser checks for CoverPress. Run with Python, Playwright and Chrome."""
from io import BytesIO
from pathlib import Path
import struct
from zipfile import ZipFile

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
DEMO = ROOT / 'examples/series'
SIZES = [(1920, 1080), (1600, 1200), (1080, 1440), (1080, 1920), (1080, 1080)]


def dimensions(png):
    assert png.startswith(b'\x89PNG\r\n\x1a\n')
    return struct.unpack('>II', png[16:24])


def check(page):
    issues, downloads = [], []
    page.on('pageerror', lambda e: issues.append(str(e)))
    page.on('request', lambda r: issues.append(r.url) if r.url.startswith(('http:', 'https:')) else None)
    page.on('download', lambda d: downloads.append(d.suggested_filename))
    page.set_default_timeout(15000)
    page.goto((ROOT / 'studio.html').as_uri())
    tabs = page.locator('[role=tab]')
    tabs.last.click()
    q = page.frame_locator('#tool-2').locator
    pack = q('#seriesPack')

    def download(selector):
        with page.expect_download(timeout=150000) as d:
            q(selector).click()
        return d.value.path().read_bytes()

    def ready(count):
        expect(pack).to_be_enabled(timeout=25000)
        expect(pack).to_contain_text(f'打包 {count} 张')

    q('#seriesOpen').click()
    ready(5)
    tabs.first.click()
    expect(tabs.last).to_have_attribute('aria-selected', 'true')
    expect(page.locator('#notice')).to_contain_text('关闭')
    q('#seriesClose').click()
    q('#title').fill('海上\n信号')
    q('#file').set_input_files(DEMO / 'aurora.png')
    q('#modes button').last.click()
    q('#zoom').fill('156')
    q('#x').fill('42')
    q('#guides').check()
    single = download('#save')
    q('#seriesOpen').click()
    ready(5)
    expect(q('#seriesInput')).to_have_value(r'海上\n信号')
    assert download('#seriesTemplate').startswith(b'\xef\xbb\xbf')
    for cb in q('#seriesRatios input').all():
        cb.uncheck()
    expect(pack).to_be_disabled()
    expect(q('#seriesStatus')).to_contain_text('至少选择')
    q('#seriesVideo').click()
    ready(3)
    with ZipFile(BytesIO(download('#seriesPack'))) as z:
        assert z.testzip() is None and len(z.namelist()) == 3
        assert [dimensions(z.read(n)) for n in z.namelist()] == [SIZES[i] for i in [0, 3, 4]]
        assert z.read(z.namelist()[0]) == single

    # A failed table import does not replace valid input.
    q('#seriesTable').set_input_files(dict(name='bad.csv', mimeType='text/csv', buffer=b'title,tag\none'))
    expect(q('#seriesStatus')).to_contain_text('原清单与配图保留')
    expect(q('#seriesInput')).to_have_value(r'海上\n信号')
    q('#seriesInput').fill('主标题,配图\n海上,broken.png')
    q('#seriesFormat').select_option('csv')
    q('#seriesImages').set_input_files(dict(name='broken.png', mimeType='image/png', buffer=b'bad'))
    expect(q('#seriesEmpty')).to_contain_text('无法读取配图')
    expect(pack).to_be_disabled()
    q('#seriesClear').click()
    page.once('dialog', lambda d: d.accept())
    q('#seriesTable').set_input_files(DEMO / 'season.csv')
    expect(q('#seriesEmpty')).to_contain_text('第 2 行 · sunset.png')
    expect(pack).to_be_disabled()
    q('#seriesImages').set_input_files(sorted(DEMO.glob('*.png')))
    ready(18)
    q('#seriesImages').set_input_files(DEMO / 'sunset.png')
    expect(q('#seriesStatus')).to_contain_text('配图重名')
    expect(q('#seriesPool')).to_contain_text('3 张')
    q('#seriesGallery button').first.click()
    expect(q('#inspectPrev')).to_be_disabled()
    q('#seriesInspect').press('ArrowRight')
    expect(q('#inspectTitle')).to_have_text('沿着 极光出发')
    q('#seriesInspect').press('Escape')
    expect(q('#seriesInspect')).not_to_be_visible()
    q('#seriesView').select_option('3')
    ready(18)
    expect(q('#seriesGallery button')).to_have_count(6)
    for width in [320, 360, 768, 1024, 1440]:
        page.set_viewport_size(dict(width=width, height=960))
        assert q('#seriesDialog').evaluate("""d => {
            const cards = Array.from(d.querySelectorAll('#seriesGallery button'));
            return d.scrollWidth <= d.clientWidth+1 && cards.every(card => {
              const a=card.getBoundingClientRect(), b=card.querySelector('strong').getBoundingClientRect();
              return b.height>0 && b.bottom<=a.bottom+1 && cards.every(other=>{
                const c=other.getBoundingClientRect();
                return card===other || a.bottom<=c.top || a.top>=c.bottom || a.right<=c.left || a.left>=c.right;
              });
            });
        }"""), width
    assert dimensions(download('#seriesSheet')) == (1394, 1208)
    q('#seriesAll').click()
    ready(30)
    before = len(downloads)
    pack.evaluate("b=>{ b.click(); b.ownerDocument.querySelector('#seriesCancel').click() }")
    expect(q('#seriesStatus')).to_contain_text('已取消')
    assert len(downloads) == before
    ready(30)
    with ZipFile(BytesIO(download('#seriesPack'))) as z:
        assert z.testzip() is None and len(z.namelist()) == len(set(z.namelist())) == 30
        for i, name in enumerate(z.namelist()):
            w, h = SIZES[i % 5]
            assert name.startswith(f'{i//5+1:02}-') and name.endswith(f'/cover-{w}x{h}.png')
            assert dimensions(z.read(name)) == (w, h)

    q('#seriesClose').click()
    expect(q('#title')).to_have_value('海上\n信号')
    expect(q('#guides')).to_be_checked()
    assert download('#save') == single
    q('#seriesOpen').click()
    ready(30)
    q('#seriesClose').click()
    tabs.first.click()
    expect(tabs.first).to_have_attribute('aria-selected', 'true')
    assert not issues, issues
    print('Series passed: matching, import failures, five viewport widths, 3 + 30 PNGs, '
          'CRC, cancellation, unchanged crop, guides and single PNG, no network.')


if __name__ == '__main__':
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='chrome', headless=True, args=['--mute-audio'])
        try:
            check(browser.new_page(accept_downloads=True, viewport=dict(width=1440, height=960)))
        finally:
            browser.close()
