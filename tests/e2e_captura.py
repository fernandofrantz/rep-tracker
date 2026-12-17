"""E2E da captura pela câmera no app do aluno (aluno/captura.js + protótipo em iframe com ?embed=aluno).
Uso: servidor Go rodando (cópia do banco, sem REP_DEV_ROUTES) e vídeos de agachamento em WebM/VP9:
     python3 tests/e2e_captura.py <url_base> <email_do_aluno> <codigo> <agachamento.webm> [agachamento.y4m] [pasta_das_capturas]
O aluno precisa ter na ficha ativa um dia com "Agachamento…". Com o .y4m, também abre a câmera ao vivo
(Chromium com câmera falsa) e confere que ela abre e fecha voltando pro app do aluno."""
import asyncio, sys, os, json
from playwright.async_api import async_playwright

BASE = sys.argv[1].rstrip('/'); EMAIL = sys.argv[2]; CODE = sys.argv[3]; VIDEO = sys.argv[4]
Y4M = sys.argv[5] if len(sys.argv) > 5 and sys.argv[5].endswith('.y4m') else None
OUT = sys.argv[-1] if len(sys.argv) > 5 and not sys.argv[-1].endswith('.y4m') else '/tmp/captura-shots'
fails = []; missing = []
def track(pg):
    pg.on('response', lambda r: missing.append(r.url) if r.status >= 400 and '/api/' not in r.url else None)
def check(cond, msg):
    print(('OK  ' if cond else 'FALHOU ') + msg, flush=True)
    if not cond: fails.append(msg)

async def login(pg):
    await pg.goto(BASE + '/aluno/?debug'); await pg.evaluate('localStorage.clear()'); await pg.reload()
    await pg.fill('#em', EMAIL); await pg.fill('#cd', CODE); await pg.click('#lf button[type=submit]')
    await pg.wait_for_selector('#plan', timeout=15000)
    # escolhe o dia da ficha que tem agachamento
    for tab in await pg.query_selector_all('#plan .tab'):
        await tab.click(); await asyncio.sleep(.2)
        if await pg.query_selector('[data-cam]'): break
    return await pg.query_selector('[data-cam]')

async def main():
    os.makedirs(OUT, exist_ok=True)
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--enable-unsafe-swiftshader'])
        pg = await (await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2)).new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e))); track(pg)
        api = lambda path: pg.evaluate("""async p => (await fetch('/api/v1' + p, { headers: { Authorization: 'Bearer ' + localStorage.getItem('rt_aluno_token') } })).json()""", path)

        btn = await login(pg)
        check(btn is not None, 'exercício com agachamento tem o botão Câmera')
        names = await pg.eval_on_selector_all('.ex', 'els => els.map(e => [e.querySelector(".ex-row").innerText.split("\\n")[0], !!e.querySelector("[data-cam]")])')
        print('   exercícios do dia:', names)
        check(any(not c for _, c in names) or len(names) == 1, 'exercício sem motor na câmera não mostra o botão')
        i = int(await btn.get_attribute('data-cam'))
        await pg.screenshot(path=OUT + '/1-ficha.png')

        # vídeo gravado → resumo do protótipo → séries voltam pro exercício
        await btn.click(); await pg.wait_for_selector('#camSheet')
        await asyncio.sleep(.8); await pg.screenshot(path=OUT + '/2-folha.png')
        await pg.set_input_files('#camFile', VIDEO)
        await pg.wait_for_selector('iframe.camf', timeout=5000)
        fr = pg.frame_locator('iframe.camf')
        await fr.locator('#saveAll').wait_for(state='visible', timeout=600000)
        frame = [f for f in pg.frames if 'embed=aluno' in f.url][0]
        sets = await frame.evaluate('(window.__rt.last || []).filter(s => !s.skip).map(s => ({ ex: s.ex, n: s.reps.length }))')
        print('   séries no vídeo:', sets)
        check(len(sets) >= 1 and all(s['ex'] == 'squat' for s in sets), 'vídeo de agachamento vira séries de agachamento')
        check((await fr.locator('#saveAll').inner_text()).startswith('Adicionar ao treino'), 'resumo oferece "Adicionar ao treino"')
        check(await frame.evaluate("localStorage.getItem('rt_db_aluno') !== null && localStorage.getItem('rt_db') === null"), 'protótipo embutido usa perfil local próprio (rt_db_aluno)')
        await asyncio.sleep(.8); await pg.screenshot(path=OUT + '/3-resumo.png')
        await fr.locator('#saveAll').click()
        await pg.wait_for_selector('iframe.camf', state='detached', timeout=5000)
        ex = pg.locator('.ex[data-ex="%d"]' % i)
        check('on' in (await ex.get_attribute('class')), 'exercício fica marcado como feito')
        sd = await ex.locator('input[data-f=sets_done]').input_value(); rp = await ex.locator('input[data-f=reps]').input_value()
        check(sd == str(len(sets)), 'séries feitas = séries contadas (%s)' % sd)
        check(rp == str(min(s['n'] for s in sets)), 'reps = menor série contada (%s)' % rp)
        await asyncio.sleep(.8); await pg.screenshot(path=OUT + '/4-contado.png')

        # iniciar treino e finalizar: a contagem da câmera fica no histórico
        await pg.click('#reg'); await pg.wait_for_selector('#sessClock', timeout=8000)
        check(await pg.locator('.ex[data-ex="%d"]' % i).get_attribute('class') == 'ex on', 'contagem continua depois de iniciar o treino')
        await pg.click('#reg'); await pg.wait_for_selector('.big-check', timeout=15000)
        await asyncio.sleep(.8); await pg.screenshot(path=OUT + '/5-registrado.png')
        me = await api('/student/me')
        last = next(e for e in me['activity']['events'] if e['kind'] == 'workout')
        done = (last.get('detail') or {}).get('exercises_done') or []
        cam = next((d.get('cam') for d in done if d.get('cam')), None)
        print('   registrado:', json.dumps(done, ensure_ascii=False)[:300])
        check(cam is not None and len(cam['reps']) == len(sets), 'treino registrado guarda a contagem da câmera')

        # Meu corpo: equilíbrio muscular e recordes (vindos da aba Evolução do protótipo)
        await pg.click('.sheet .box button'); await pg.wait_for_selector('#corpo .bodymap', timeout=5000)
        day = await pg.eval_on_selector('#plan .tab[aria-selected=true]', 'b => b.dataset.day')
        check(await pg.locator('#corpo .musc').count() == 10, 'Meu corpo mostra o mapa e os 10 grupos musculares')
        await pg.click('#corpo [data-cd="30"]')
        check(await pg.get_attribute('#corpo [data-cd="30"]', 'aria-selected') == 'true', 'alterna 7/30 dias')
        await pg.click('#corpo [data-cv=rec]')
        check(await pg.locator('#corpo .rec').count() >= 1, 'Recordes lista a maior carga por exercício')
        check(await pg.eval_on_selector('#plan .tab[aria-selected=true]', 'b => b.dataset.day') == day, 'abas do Meu corpo não mexem no dia da ficha')
        await pg.screenshot(path=OUT + '/5b-corpo.png', full_page=True)
        await b.close()

        if Y4M:
            b = await p.chromium.launch(args=['--enable-unsafe-swiftshader', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=' + Y4M])
            pg = await (await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, permissions=['camera'])).new_page()
            pg.on('pageerror', lambda e: errs.append(str(e))); track(pg)
            btn = await login(pg)
            await btn.click(); await pg.click('#camLive')
            fr = pg.frame_locator('iframe.camf')
            await fr.locator('#cam').wait_for(state='visible', timeout=15000)
            check(await fr.locator('#exSel').input_value() == 'squat', 'câmera ao vivo abre já no agachamento')
            frame = [f for f in pg.frames if 'embed=aluno' in f.url][0]
            ok = False
            for _ in range(40):
                await asyncio.sleep(1)
                if await frame.evaluate("(() => { const v = document.getElementById('video'); return !!(v && v.srcObject && v.videoWidth) })()"): ok = True; break
            check(ok, 'câmera ao vivo recebe imagem dentro do app do aluno')
            await asyncio.sleep(8); await pg.screenshot(path=OUT + '/6-ao-vivo.png')
            await fr.locator('#closeCam').click(); await asyncio.sleep(1)
            if await pg.query_selector('iframe.camf'):
                await fr.locator('#closeVid').click()  # contou séries: resumo → Voltar
            await pg.wait_for_selector('iframe.camf', state='detached', timeout=5000)
            check(await pg.is_visible('#plan'), 'fechar a câmera volta pro treino do aluno')
            await b.close()
        check(not errs, 'sem erro de JavaScript (%s)' % errs[:2])
        check(not missing, 'nenhum arquivo faltando no servidor (%s)' % missing[:3])
    print('\n' + ('TUDO OK' if not fails else 'FALHAS: %d' % len(fails)))
    sys.exit(1 if fails else 0)

asyncio.run(main())
