"""Bateria de vídeos com o coach: contagem, nota, checagens e números de cada repetição.
Uso: python3 -m http.server 8766 (na raiz) e python3 tests/videos.py video1.webm [video2.webm ...]
O Chromium do Playwright não lê H.264: converta para WebM (VP9)."""
import asyncio, json, sys, time
from playwright.async_api import async_playwright
GET='''() => (window.__rt.last||[]).map(s=>({ex:s.ex,n:s.reps.length,trace:!!s.trace,hold:s.hold?{variant:s.hold.variant,dur:+s.hold.dur.toFixed(1),score:s.hold.score,by:s.hold.by,checks:s.hold.checks.map(c=>c.label+'='+c.value+':'+(c.st||'-')).join(' | '),cue:s.hold.cue}:null,
  reps:s.reps.map(r=>({t:+r.start.toFixed(1),min:Math.round(r.min),score:r.qa&&r.qa.score,view:r.qa&&r.qa.view,cue:r.qa&&r.qa.cue,
   checks:r.qa&&r.qa.checks.map(c=>c.label.slice(0,10)+'='+c.value+':'+(c.st||'-')).join(' | '),nums:r.qa&&Object.fromEntries(Object.entries(r.qa.nums).map(([k,v])=>[k,v==null?null:+(+v).toFixed(2)]))}))}))'''
async def one(b,f,shot):
    pg=await (await b.new_context(viewport={'width':390,'height':844},device_scale_factor=2)).new_page()
    errs=[];pg.on('pageerror',lambda e:errs.append(str(e)))
    await pg.goto('http://localhost:8766/index.html?debug')
    for i in range(60):
        if 'pronto' in (await pg.text_content('#mstat')): break
        await asyncio.sleep(1)
    await pg.fill('#loginName','Teste'); await pg.click('#loginForm button[type=submit]'); await asyncio.sleep(.5)
    if await pg.is_visible('#modOk'): await pg.click('#modOk')
    t0=time.time(); await pg.set_input_files('#file',f); k=0
    while True:
        st=await pg.text_content('#vstat')
        if await pg.is_visible('#saveAll') or 'Nenhuma série' in st: break
        if shot and k in (6,9,12): await pg.screenshot(path=f'/tmp/cv_{f.split("/")[-1]}_{k}.png')
        k+=1; await asyncio.sleep(1.5)
    r=await pg.evaluate(GET); name=f.split('/')[-1]
    print('##', name, round(time.time()-t0),'s errors', errs[:2], flush=True)
    for s in r:
        print(' set', s['ex'], s['n'], 'trace', s['trace'], json.dumps(s['hold'], ensure_ascii=False) if s.get('hold') else '')
        for x in s['reps']: print('  ', json.dumps(x, ensure_ascii=False))
    if shot: await pg.screenshot(path=f'/tmp/cr_{name}.png', full_page=True)
    await pg.context.close()
async def main(files):
    async with async_playwright() as p:
        b=await p.chromium.launch(args=['--enable-unsafe-swiftshader'])
        for f in files: await one(b,f,True)
        await b.close()
asyncio.run(main(sys.argv[1:]))
