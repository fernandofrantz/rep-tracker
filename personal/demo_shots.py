"""Capturas da conta demo (demo@personal.com / segredo1) na visão do personal.
Uso: python3 personal/demo_shots.py [pasta] [url_base]  (servidor rodando com a demo semeada)"""
import asyncio, sys, os
from playwright.async_api import async_playwright
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp/personal-demo'
BASE = (sys.argv[2] if len(sys.argv) > 2 else 'http://localhost:8787').rstrip('/') + '/personal/'
async def run(p, w, h, tag, ai):
    b = await p.chromium.launch(); ctx = await b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2 if w < 500 else 1)
    pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto(BASE + '#/entrar'); await pg.fill('#email', 'demo@personal.com'); await pg.fill('#pass', 'segredo1')
    await pg.click('#authForm [type=submit]'); await pg.wait_for_selector('.crm-row'); await asyncio.sleep(1.2)
    await pg.screenshot(path=f'{OUT}/{tag}-demo-painel.png', full_page=True)
    async def overflow(where):
        ow = await pg.evaluate('document.documentElement.scrollWidth - innerWidth')
        if ow > 1: print(f'  ESTOURO horizontal em {where}: {ow}px')
    await overflow('painel')
    await pg.click('#bellBtn'); await asyncio.sleep(.8); await pg.screenshot(path=f'{OUT}/{tag}-demo-notificacoes.png'); await pg.keyboard.press('Escape')
    await pg.keyboard.press('Tab'); await pg.keyboard.press('Tab'); await pg.keyboard.press('Tab'); await asyncio.sleep(.3); await pg.screenshot(path=f'{OUT}/{tag}-demo-foco-teclado.png')
    names = await pg.eval_on_selector_all('.crm-row', 'rs => rs.map(r => [r.querySelector(".st-name").textContent, r.getAttribute("href")])')
    print(tag, [n for n, _ in names])
    for want in ['Lucas', 'Pedro', 'Juliana']:
        href = next((hh for n, hh in names if n.startswith(want)), None)
        if not href: print('sem', want); continue
        await pg.goto(BASE + href); await pg.wait_for_selector('#insCard'); await asyncio.sleep(1.2)
        await pg.screenshot(path=f'{OUT}/{tag}-demo-{want.lower()}-topo.png'); await overflow(want)
        await pg.screenshot(path=f'{OUT}/{tag}-demo-{want.lower()}.png', full_page=True)
        if ai and want == 'Lucas':
            await pg.click('#aiBtn'); await asyncio.sleep(.6); await pg.locator('#insCard').screenshot(path=f'{OUT}/{tag}-demo-lucas-ia-carregando.png')
            await pg.wait_for_selector('.ai:not(.loading)', timeout=90000); await asyncio.sleep(.5)
            await pg.locator('#insCard').screenshot(path=f'{OUT}/{tag}-demo-lucas-ia.png'); print('IA:', (await pg.inner_text('.ai'))[:300])
    await pg.goto(BASE + '#/anamnese'); await pg.wait_for_selector('.opt-row'); await asyncio.sleep(.8)
    await pg.screenshot(path=f'{OUT}/{tag}-demo-anamnese.png', full_page=True)
    print(tag, 'erros JS:', errs); await b.close()
async def main():
    os.makedirs(OUT, exist_ok=True)
    async with async_playwright() as p:
        await run(p, 390, 844, 'm', len(sys.argv) < 4); await run(p, 1280, 800, 'd', False)
asyncio.run(main())
