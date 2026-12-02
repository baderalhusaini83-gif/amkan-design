import json, sys
from playwright.sync_api import sync_playwright
SKIP = {'close','restore','imp','backup','share','print','logout','pdel','del','delete','exp','reset','clear','wipe'}
res = {}
def run(lang='ar', theme='light', vw=(1366,800)):
    errs=[]; out=[]
    with sync_playwright() as p:
        b=p.chromium.launch(); c=b.new_context(viewport={'width':vw[0],'height':vw[1]}, accept_downloads=True); pg=c.new_page()
        pg.on('pageerror',lambda e:errs.append(('PAGEERR', cur[0], str(e)[:200])))
        pg.on('console',lambda m: m.type=='error' and errs.append(('CONSOLE', cur[0], m.text[:200])))
        pg.on('dialog', lambda d: d.dismiss())
        cur=['load']
        pg.goto('http://localhost:8765/index.html'); pg.wait_for_timeout(2500)
        if lang=='en': pg.evaluate("()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='EN'); b&&b.click()}"); pg.wait_for_timeout(800)
        if theme=='dark': pg.evaluate("()=>{const b=[...document.querySelectorAll('button')].find(x=>/الليلي|Dark/i.test(x.textContent)); b&&b.click()}"); pg.wait_for_timeout(300)
        tabs = pg.evaluate("[...document.querySelectorAll('#tabs button')].filter(b=>!b.hidden).map(b=>b.dataset.t)")
        for t in tabs:
            cur[0]=t; pg.click(f'#tabs [data-t="{t}"]'); pg.wait_for_timeout(400)
            acts = pg.evaluate("[...document.querySelectorAll('#ribbon [data-act]')].map(b=>b.dataset.act)")
            for a in acts:
                if a in SKIP: continue
                cur[0]=f'{t}:{a}'
                try:
                    pg.click(f'#tabs [data-t="{t}"]'); pg.wait_for_timeout(150)
                    el=pg.locator(f'#ribbon [data-act="{a}"]').first
                    if not el.is_visible(): continue
                    el.click(timeout=3000); pg.wait_for_timeout(450)
                    dlg = pg.evaluate("()=>{const d=document.querySelector('dialog[open]'); return d? (d.querySelector('h1,h2,h3,.wt,b')||d).textContent.trim().slice(0,40):''}")
                    out.append((t,a,dlg))
                    pg.evaluate("()=>document.querySelectorAll('dialog[open]').forEach(d=>d.close())"); pg.wait_for_timeout(150)
                except Exception as e: errs.append(('CLICKFAIL',cur[0],str(e)[:120]))
        pg.screenshot(path=f'/tmp/qa/crawl-{lang}-{theme}-{vw[0]}.png')
        b.close()
    return errs,out
for args in [('ar','light',(1366,800)),('en','light',(1366,800)),('ar','dark',(1366,800)),('ar','light',(390,840))]:
    e,o=run(*args); print('==',args,'actions',len(o),'errors',len(e))
    for x in e[:25]: print('  ',x)
json.dump(o,open('/tmp/qa/acts.json','w'),ensure_ascii=False)
