"""Optional integration checks. Requires Python Playwright, local Chrome and openpyxl."""
from pathlib import Path
from playwright.sync_api import sync_playwright
from openpyxl import load_workbook
import sys
import tempfile

root = Path(__file__).resolve().parents[1]
out = Path(sys.argv[1]) if len(sys.argv)>1 else Path(tempfile.mkdtemp())
out.mkdir(parents=True, exist_ok=True)

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome')
    page = browser.new_page(viewport={'width':1360,'height':920},accept_downloads=True, offline=True)
    errors, network = [], []
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('request',lambda r:network.append(r.url) if r.url.startswith(('http:','https:')) else None)
    page.on('console',lambda m:print(m.type,m.text[:180]) if m.type=='error' else None)
    page.add_init_script("""
      const reject = () => {throw new Error('Forbidden randomness or network API')}
      Math.random = reject
      Crypto.prototype.getRandomValues = reject
      Crypto.prototype.randomUUID = reject
      window.fetch = reject
    """)
    page.set_default_timeout(65000)
    page.goto((root/'index.html').as_uri())
    def shot(name):
        page.screenshot(path=out/(name+'.png'))
    def wait_phase(text):
        page.evaluate("""text => new Promise((resolve,reject)=>{
          const badge=document.querySelector('#altitude')
          const timer=setTimeout(()=>reject(Error(badge.innerText)),25000)
          const observer=new MutationObserver(()=>{
            if (badge.textContent.includes(text)) {
              observer.disconnect()
              clearTimeout(timer)
              resolve()
            }
          })
          observer.observe(badge,{childList:true})
        })""",text)
    def wait(n):
        page.locator('tbody tr').nth(n-1).wait_for()
    def roll():
        page.locator('#roll').click()
    def values():
        return [int(s) for s in page.locator('tbody tr:first-child td span').all_text_contents()]
    page.wait_for_timeout(500)
    shot('desktop')
    assert page.locator('#number').inner_text()=='6' and not errors,errors
    page.locator('#about').click()
    assert page.locator('#params li').count()==6
    shot('parameters')
    page.keyboard.press('Escape')
    roll()
    wait_phase('摇晃 10 / 50')
    assert not page.locator('tbody tr').count()
    shot('shake')
    wait_phase('50 / 50 · 开门')
    page.wait_for_timeout(210)
    shot('fall')
    wait(1)
    first=values()
    print('Offline roll:',first)
    shot('result')
    page.locator('#view').click()
    page.locator('tbody tr:first-child td span').first.hover()
    assert page.locator('#tag').inner_text()==f'第 1 组 · {first[0]} 点'
    shot('overhead')
    page.locator('#view').click()
    page.mouse.move(600,350)
    page.mouse.down()
    page.mouse.move(720,300,steps=4)
    page.mouse.up()
    shot('orbit')
    assert values()==first
    page.mouse.dblclick(700,300)
    page.locator('#roll').blur()
    page.keyboard.down('Space')
    page.wait_for_timeout(440)
    shot('hold')
    page.keyboard.up('Space')
    wait(2)
    second=values()
    print('Held roll:',second)
    page.locator('#repeat').check()
    wait(3)
    third=values()
    wait(4)
    fourth=values()
    assert page.locator('#progress').inner_text()=='本次已记录 2 轮'
    roll()
    page.locator('#roll',has_text='投掷骰子').wait_for()
    page.wait_for_timeout(1100)
    assert page.locator('tbody tr').count()==4 and not page.locator('#repeat').is_checked()
    print('Continuous mode:',third,fourth)
    with page.expect_download() as dl:
        page.locator('#export').click()
    path=out/'投掷实测.xlsx'
    dl.value.save_as(path)
    book=load_workbook(path,data_only=True)
    assert book.sheetnames==['投掷记录','骰子参数']
    rows=list(book.worksheets[0].values)[1:]
    assert len(rows)==4
    for row,expected in zip(rows,[first,second,third,fourth]):
        assert row[2]==6 and list(row[3:9])==expected and row[9]==sum(expected)
        assert row[10]==1 and 1.3<=row[11]<=2.5
        assert row[12:]==('离线',50,6)
    assert rows[1][11]>1.6
    params=list(book.worksheets[1].values)[1:]
    assert len(params)==6 and all(row[1]==5 for row in params)
    assert len(set(row[4:] for row in params))==6
    print('Excel OK', [r[9:] for r in rows])
    page.reload()
    wait(4)
    page.locator('#repeat').check()
    page.wait_for_timeout(440)
    page.keyboard.press('Space')
    wait(5)
    assert not page.locator('#repeat').is_checked()
    page.locator('#repeat').check()
    page.locator('#repeat').uncheck()
    wait(6)
    page.wait_for_timeout(1100)
    assert not page.locator('#repeat').is_checked()
    page.locator('#clear').click()
    page.locator('#confirm [value=cancel]').click()
    assert page.locator('tbody tr').count()==6
    page.locator('#clear').click()
    page.locator('#confirm [value=clear]').click()
    page.locator('#empty').wait_for()
    page.set_viewport_size({'width':390,'height':844})
    page.wait_for_timeout(300)
    shot('mobile')
    page.locator('#plus').click()
    assert page.locator('#number').inner_text()=='7'
    roll()
    wait_phase('摇晃 12 / 50')
    shot('mobile-shake')
    wait(1)
    assert len(values())==7
    shot('mobile-result')
    page.locator('#minus').click()
    for width,height in [(320,640),(768,960),(1280,720)]:
        page.set_viewport_size({'width':width,'height':height})
        page.wait_for_timeout(140)
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    assert not network and not errors,(network,errors)
    print('Offline browser checks passed',out)
    browser.close()
