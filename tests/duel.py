"""Check the real single-throw UI and its settlement against the visible dice."""
from pathlib import Path
import sys
import tempfile
from playwright.sync_api import sync_playwright
from openpyxl import load_workbook

root=Path(__file__).resolve().parents[1]
out=Path(tempfile.mkdtemp(prefix='dice-match-'))
print(out)
url=sys.argv[1] if len(sys.argv)>1 else (root/'docs/lab.html').as_uri()
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='chrome')
    page=browser.new_page(viewport={'width':1330,'height':980},accept_downloads=True)
    page.set_default_timeout(70000)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(url+'?mode=duel')
    q=page.locator
    q('#duel').wait_for()
    assert q('#number').inner_text()=='2'
    assert q('#mine').inner_text()==q('#theirs').inner_text()=='$500'
    assert q('#autoPick').is_visible()
    q('[aria-label="我方押小"]').click()
    assert q('#roll').inner_text()=='确认并投掷'
    q('#roll').click()
    assert q('#autoPick').inner_text() in ('押小','押大')
    q('tbody tr').first.wait_for()
    print('Automatic',q('#verdict').inner_text())
    assert '电脑押' in q('tbody tr small').first.inner_text()
    q('#restart').click()
    q('#newMatch [value=clear]').click()
    q('#mine',has_text='$500').wait_for()
    q('#clear').click()
    q('#confirm [value=clear]').click()
    q('#empty').wait_for()
    q('#opponent').click()
    q('[aria-label="我方押大"]').click()
    q('#roll').click()
    assert q('#notice').is_visible() and q('#repeat').is_disabled()
    q('[aria-label="对家押小"]').click()
    page.screenshot(path=out/'bets.png')
    q('#roll').click()
    assert q('[aria-label="对家押大"]').is_disabled()
    q('tbody tr').first.wait_for()
    faces=[int(x) for x in q('tbody tr:first-child span').all_text_contents()]
    delta=0 if sum(faces)==7 else 50 if sum(faces)>7 else -50
    print('outcome',faces,q('#verdict').inner_text(),q('#mine').inner_text(),q('#theirs').inner_text())
    assert q('#mine').inner_text()=='$'+str(500+delta)
    assert q('#theirs').inner_text()=='$'+str(500-delta)
    page.reload()
    q('#duel').wait_for()
    assert q('#mine').inner_text()=='$'+str(500+delta)
    q('#opponent').click()
    q('[aria-label="我方押小"]').click()
    q('[aria-label="对家押小"]').click()
    q('#roll').click()
    q('tbody tr').nth(1).wait_for()
    assert q('#mine').inner_text()=='$'+str(500+delta)
    with page.expect_download() as dl: q('#export').click()
    dl.value.save_as(out/'bets.xlsx')
    rows=list(load_workbook(out/'bets.xlsx',data_only=True).worksheets[0].values)
    assert rows[1][-4:]==(50,delta,500+delta,500-delta)
    assert rows[2][-4:]==(50,0,500+delta,500-delta)
    q('#restart').click()
    q('#newMatch [value=clear]').click()
    q('#newMatch').wait_for(state='hidden')
    q('#mine',has_text='$500').wait_for()
    page.set_viewport_size({'width':390,'height':844})
    page.wait_for_timeout(350)
    page.screenshot(path=out/'mobile.png')
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    q('#duelMode').click()
    assert q('#number').inner_text()=='6' and not q('#duel').is_visible()
    assert not errors,errors
    print('PASS')
    browser.close()
