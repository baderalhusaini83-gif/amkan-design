from playwright.sync_api import sync_playwright
import json, collections
cnt=collections.Counter(); where={}
JS="""()=>{const out=[];const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let n;while(n=w.nextNode()){const p=n.parentNode;if(!p||/SCRIPT|STYLE|TEXTAREA/.test(p.nodeName)||p.closest('[data-noi18n]'))continue;const r=p.getBoundingClientRect&&p.getBoundingClientRect();if(!r||!r.width)continue;const t=n.nodeValue.trim();if(/[\\u0600-\\u06FF]/.test(t))out.push(t)}
for(const e of document.querySelectorAll('[title],[placeholder]'))for(const a of ['title','placeholder']){const v=e.getAttribute(a);if(v&&/[\\u0600-\\u06FF]/.test(v))out.push('@'+a+': '+v)}return out}"""
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1366,'height':900})
    pg.goto('http://localhost:8765/index.html'); pg.wait_for_timeout(2500)
    pg.evaluate("()=>window.I18N.set('en')"); pg.wait_for_timeout(500)
    def grab(tag):
        for t in pg.evaluate(JS): cnt[t]+=1; where.setdefault(t,tag)
    for t,acts in [('project',['plist','clients','reports','dash','follow','pay','hist','conv']),('design',[]),('print',['shapes','quote','compare','contract']),('store',['cut','glass','po']),('settings',['srules','lib','cs','erp','sys','rules','users']),('help',['help'])]:
        pg.evaluate("()=>document.querySelectorAll('dialog[open]').forEach(d=>d.close())"); pg.click(f'#tabs [data-t="{t}"]'); pg.wait_for_timeout(400); grab(t)
        for a in acts:
            try:
                pg.evaluate("()=>document.querySelectorAll('dialog[open]').forEach(d=>d.close())")
                pg.locator(f'#ribbon [data-act="{a}"]').first.click(timeout=2000); pg.wait_for_timeout(600); grab(t+':'+a); pg.evaluate("()=>document.querySelectorAll('dialog[open]').forEach(d=>d.close())")
            except Exception as e: pass
    b.close()
L=sorted(cnt.items(), key=lambda x:-x[1])
json.dump([(k,v,where[k]) for k,v in L],open('/tmp/qa/arleft.json','w'),ensure_ascii=False)
print(len(L))
