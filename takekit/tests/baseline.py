"""Cross an editor restart with v11, rebuild from v10, and verify unchanged media."""
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
from playwright.sync_api import sync_playwright,expect
import json

ROOT=Path(__file__).resolve().parents[1]
EX=ROOT/'examples'

def test(b,folder,capture=False,legacy=None):
    page=b.new_page(accept_downloads=True,viewport={'width':1440,'height':1024})
    issues=[]
    page.on('pageerror',lambda e:(print('ERR',e),issues.append(str(e))))
    page.on('request',lambda r:issues.append(r.url) if r.url.startswith(('http:','https:')) else None)
    page.set_default_timeout(20000)
    q=page.locator
    def load(file):
        page.goto((ROOT/'soundstage/index.html').as_uri())
        expect(q('#clock')).to_contain_text('01:04',timeout=45000)
        q('#movieProjectFile').set_input_files(file)
        q('#movieConfirm').click()
        expect(q('#batchArt')).to_be_visible()
    def shot(name,sel):
        if capture:
            page.screenshot(path=folder/(name+'.png'))
            print(name,q(sel).bounding_box())
            q(sel).screenshot(path=folder/(name+'.jpg'),quality=94)
    def download(sel,name):
        with page.expect_download(timeout=120000) as d:q(sel).click()
        dest=folder/name
        d.value.save_as(dest)
        print(name,dest.stat().st_size)
        return dest
    def project(file,version):
        with ZipFile(file) as z,ZipFile(EX/'Cloud-Pass-approved.takekit') as source:
            assert z.namelist()==['project.json','movie.mp4'] and z.testzip() is None
            assert z.read('movie.mp4')==source.read('movie.mp4')
            data=json.loads(z.read('project.json'))
            assert data['version']==version
            assert b'"pin"' not in z.read('project.json') and b'"note"' not in z.read('project.json')
            return data['tools'][0]['state']['batch']
    def widths(sel):
        for width in [320,360,390,560,768,801,1024,1440]:
            page.set_viewport_size({'width':width,'height':1024})
            assert q(sel).evaluate('x=>x.scrollWidth<=x.clientWidth+1'),(sel,width)
            if width==390:shot('narrow'+sel[1:],sel)
    def pick(path):
        with page.expect_file_chooser() as c:q('#baseOpen').click()
        c.value.set_files(path)
        expect(q('#baseBox')).to_be_visible()
    approved=EX/'Cloud-Pass-approved.takekit'
    load(approved)
    q('#receiptFile').set_input_files(EX/'Cloud-Pass-compose.json')
    q('.pinLink').click()
    q('#batchPinAdjust').click()
    q('#fpFirst').click()
    expect(q('#fpApply')).to_be_enabled()
    q('#fpApply').click()
    expect(q('#reviewTotal')).to_have_text('1 / 2 已核对')
    expect(q('#recheckBuild')).to_be_visible()
    q('#batchSaveProject').click()
    expect(q('#baseKeep')).not_to_be_checked()
    v10=download('#movieConfirm','plain.takekit')
    base=project(v10,10)
    assert 'baselines' not in base
    q('#batchSaveProject').click()
    q('#baseKeep').check()
    q('#movieCancel').click()
    q('#batchSaveProject').click()
    expect(q('#baseKeep')).not_to_be_checked()
    q('#baseKeep').check()
    expect(q('#baseExplain')).to_contain_text('格式 11')
    widths('#movieReview')
    shot('save','#movieReview')
    saved=download('#movieConfirm','Cloud-Pass-resume.takekit')
    data=project(saved,11)
    refs=data.pop('baselines')
    assert data==base and len(refs)==1 and refs[0]['anchor']==131
    assert refs[0]['keys']==project(approved,10)['rows'][1]['motion']['keys']
    load(legacy or v10)
    expect(q('#recheckBuild')).to_be_hidden()
    expect(q('#reviewTotal')).to_have_text('1 / 2 已核对')
    expect(q('#batchSeek')).to_have_value('130')
    shot('select','#reviewCard')
    pick(EX/'Night-Ferry-motion.takekit')
    expect(q('#baseNote')).to_contain_text('原片内容不同')
    expect(q('#baseUse')).to_be_disabled()
    shot('wrong','#baseBox')
    with page.expect_file_chooser() as second:q('#baseAgain').click()
    second.value.set_files(v10)
    expect(q('#baseNote')).to_contain_text('取景相同')
    expect(q('#baseUse')).to_be_disabled()
    with page.expect_file_chooser() as third:q('#baseAgain').click()
    third.value.set_files(approved)
    expect(q('#baseUse')).to_be_enabled()
    expect(q('#baseNote')).to_contain_text('第 131 帧')
    widths('#baseBox')
    shot('compare','#baseBox')
    assert q('#baseOld').evaluate("c=>c.toDataURL()!==document.getElementById('baseNew').toDataURL()")
    q('#baseCancel').click()
    expect(q('#recheckCard')).to_be_hidden()
    pick(approved)
    expect(q('#baseUse')).to_be_enabled()
    q('#baseUse').click()
    expect(q('#batchPanValue')).to_have_text('38.4%')
    expect(q('#reviewTotal')).to_have_text('1 / 2 已核对')
    expect(q('#recheckBuild')).to_be_visible()
    q('#batchSaveProject').click()
    q('#baseKeep').check()
    recovered=download('#movieConfirm','recovered.takekit')
    assert project(recovered,11)['baselines']==refs
    print('PASS old project recovery, rejection, cancellation, v10 and v11, eight widths')
    load(recovered)
    expect(q('#recheckBuild')).to_be_visible()
    q('#batchSaveProject').click()
    expect(q('#baseKeep')).to_be_checked()
    q('#baseKeep').uncheck()
    down=download('#movieConfirm','compatible.takekit')
    assert 'baselines' not in project(down,10)
    expect(q('#recheckBuild')).to_be_visible()
    # Invalid but well-formed timing must fail while the old video is still open.
    page.evaluate("""async()=>{
        const t=MovieLyrics.snapshot();t.state.batch.baselines=MovieBatchUI.baselines().refs;
        t.state.batch.baselines[0].keys[0].stamp++;
        window.broken=await TakeProject.pack('Stale',0,[t,null,null]);}""")
    q('#batchClose').click()
    clock=q('#mixClock').text_content()
    page.evaluate('()=>MovieProject.review(window.broken)')
    q('#movieConfirm').click()
    expect(q('#movieMessage')).to_contain_text('关键帧与原片时间不符')
    q('#movieCancel').click()
    expect(q('#mixClock')).to_have_text(clock)
    expect(q('#batchBox')).to_be_hidden()
    page.goto((ROOT/'studio.html').as_uri())
    q=page.frame_locator('#tool-0').locator
    expect(q('#clock')).to_contain_text('01:04',timeout=45000)
    page.locator('#projectFile').set_input_files(saved)
    expect(page.locator('#projectDialog')).to_contain_text('保留 1 句旧取景')
    page.locator('#confirmProject').click()
    expect(page.locator('#notice')).to_be_hidden(timeout=30000)
    expect(q('#recheckBuild')).to_be_visible()
    shot('restored','#recheckCard')
    q('#batchCurve').select_option('smooth')
    expect(q('#recheckCard')).to_be_hidden()
    q('#batchUndo').click()
    expect(q('#recheckBuild')).to_be_visible()
    q('#recheckBuild').click()
    shot('build','#handoffBox')
    html=download('#handoffConfirm','Cloud-Pass-restored.html')
    v=b.new_page()
    v.on('pageerror',lambda e:issues.append(str(e)))
    v.on('request',lambda r:issues.append(r.url) if r.url.startswith(('http:','https:')) else None)
    v.goto(html.as_uri())
    expect(v.locator('#pinTarget')).to_be_enabled()
    expect(v.locator('#pinNumber')).to_have_text('第 131 帧')
    v.locator('#resume').set_input_files(EX/'Cloud-Pass-recheck.json')
    expect(v.locator('#pass')).to_have_attribute('aria-pressed','true')
    assert json.loads(v.locator('#payload').text_content())['comparison']=={'anchor':131,'stacked':False}
    v.close()
    q('#receiptFile').set_input_files(EX/'Cloud-Pass-recheck.json')
    q('#handoffConfirm').click()
    expect(q('#reviewTotal')).to_have_text('2 / 2 已核对')
    expect(q('#recheckCard')).to_be_hidden()
    q('#batchSaveProject').click()
    expect(q('#baseKeep')).to_be_checked()
    final=download('#movieConfirm','Cloud-Pass-final.takekit')
    assert project(final,11)['baselines']==refs
    q('#receiptUndo').click()
    expect(q('#recheckBuild')).to_be_visible()
    q=page.locator
    load(final)
    expect(q('#reviewTotal')).to_have_text('2 / 2 已核对')
    expect(q('#recheckCard')).to_be_hidden()
    q('#reviewMark').click()
    expect(q('#recheckBuild')).to_be_visible()
    assert not issues,issues
    page.close()
    print('PASS stale timestamp rollback, Studio restart, path undo, new review page, confirmed v11 reload, mark pending')

if __name__=='__main__':
    with TemporaryDirectory() as root,sync_playwright() as p:
        b=p.chromium.launch(channel='chrome',headless=True,args=['--mute-audio'])
        try:test(b,Path(root))
        finally:b.close()
