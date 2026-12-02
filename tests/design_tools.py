from playwright.sync_api import sync_playwright
errs=[]; done=[]
with sync_playwright() as p:
    b=p.chromium.launch()
    c=b.new_context(); pg=c.new_page(); pg.goto('http://localhost:8765/index.html#design'); pg.wait_for_timeout(1500)
    tools = pg.evaluate("[...document.querySelectorAll('#ribbon [data-tool]')].map(b=>b.dataset.tool)"); c.close()
    for t in tools:
        c=b.new_context(viewport={'width':1366,'height':800}); pg=c.new_page()
        pg.on('pageerror',lambda e,t=t:errs.append((t,str(e)[:220])))
        pg.on('console',lambda m,t=t: m.type=='error' and 'api/ping' not in m.text and '404' not in m.text and errs.append((t,'console:'+m.text[:200])))
        pg.on('dialog', lambda d: d.dismiss())
        try:
            pg.goto('http://localhost:8765/index.html#design'); pg.wait_for_timeout(1500)
            pg.locator(f'#ribbon [data-tool="{t}"]').first.click(timeout=3000); pg.wait_for_timeout(400)
            if t not in ('imp','i3d','facade','plan','pdoors','rect','nrect','box','corner','sky'):
                bb=pg.evaluate("()=>{let m=null,a=0;for(const s of document.querySelectorAll('#main svg')){const r=s.getBoundingClientRect();if(r.width*r.height>a){a=r.width*r.height;m={x:r.x,y:r.y,width:r.width,height:r.height}}}return m}")
                if bb: pg.mouse.click(bb['x']+bb['width']*0.42, bb['y']+bb['height']*0.42); pg.wait_for_timeout(350)
            if t=='slide2':
                pass
            dlg = pg.evaluate("()=>{const d=document.querySelector('dialog[open]'); return d? d.textContent.trim().slice(0,30):''}")
            done.append((t,dlg))
        except Exception as e: errs.append((t,'FAIL '+str(e)[:120]))
        c.close()
    print('done',len(done),'of',len(tools)); print([d for d in done if d[1]])
    print('ERRORS',len(errs))
    for e in errs[:40]: print('  ',e)
    b.close()
