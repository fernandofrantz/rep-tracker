"""Câmera ao vivo com um vídeo no lugar da câmera (Chromium fake device).
Uso: ffmpeg -i video.webm -vf fps=15 -pix_fmt yuv420p /tmp/v.y4m; python3 tests/live.py /tmp/v.y4m /tmp/saida
No navegador sem GPU o modelo roda devagar e o vídeo volta ao início em loop: serve para ver a tela, não para medir contagem."""
import asyncio, json, sys
from playwright.async_api import async_playwright
SRC = sys.argv[1]; OUT = sys.argv[2]
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--enable-unsafe-swiftshader','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream',f'--use-file-for-fake-video-capture={SRC}'])
        ctx = await b.new_context(viewport={'width':390,'height':844}, device_scale_factor=2, permissions=['camera'])
        pg = await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:8766/index.html?debug')
        for i in range(60):
            if 'pronto' in (await pg.text_content('#mstat')): break
            await asyncio.sleep(1)
        await pg.fill('#loginName','Teste'); await pg.click('#loginForm button[type=submit]'); await asyncio.sleep(.5)
        if await pg.is_visible('#modOk'): await pg.click('#modOk')
        await pg.evaluate("RT.startCamera('auto')")
        for k in range(14):
            await asyncio.sleep(5)
            await pg.screenshot(path=f'{OUT}_{k}.png')
            info = await pg.evaluate("(()=>{const c=window.__rt&&window.__rt.coach; return {msg:document.getElementById('msg').textContent, cnt:document.getElementById('cnt').textContent, evals:c?c.evals.length:-1, scores:c?c.evals.map(e=>e.score):[], panel:document.getElementById('coachPanel').innerText.slice(0,80).replace(/\\n/g,' | ')}})()")
            print(k, json.dumps(info, ensure_ascii=False), flush=True)
        await pg.click('#goBtn'); await asyncio.sleep(1.5)
        await pg.screenshot(path=f'{OUT}_review.png', full_page=True)
        print('errors', errs[:3]); await b.close()
asyncio.run(main())
