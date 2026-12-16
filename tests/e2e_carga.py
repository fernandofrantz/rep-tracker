"""E2E do controle de carga: na aba Treino do aluno, "Subir pra X" aplica a sugestão na ficha.
Uso: servidor Go rodando com o treinador demo (-seed-demo), sem REP_DEV_ROUTES:
     python3 tests/e2e_carga.py [url_base] [pasta_das_capturas]"""
import asyncio, sys, os
from playwright.async_api import async_playwright

BASE = (sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8788').rstrip('/') + '/personal/'
OUT = sys.argv[2] if len(sys.argv) > 2 else '/tmp/carga-shots'
fails = []
def check(cond, msg):
    print(('OK  ' if cond else 'FALHOU ') + msg)
    if not cond: fails.append(msg)

async def main():
    os.makedirs(OUT, exist_ok=True)
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await (await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2)).new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        api = lambda path: pg.evaluate("""async p => (await fetch('/api/v1' + p, { headers: { Authorization: 'Bearer ' + localStorage.getItem('pv_token') } })).json()""", path)
        await pg.goto(BASE + '#/entrar')
        await pg.fill('#email', 'demo@personal.com'); await pg.fill('#pass', 'segredo1'); await pg.click('#authForm [type=submit]')
        await pg.wait_for_selector('.crm-row')
        sts = await api('/students'); sts = sts.get('students', sts) if isinstance(sts, dict) else sts
        alvo = None
        for s in sts:
            sg = await api('/students/%s/sugestoes-carga' % s['id'])
            subir = [x for x in sg.get('sugestoes') or [] if x['acao'] == 'subir']
            if sg.get('plan_id') and subir: alvo = (s, sg, subir[0]); break
        check(alvo is not None, 'algum aluno demo tem sugestão de subir carga')
        if alvo:
            s, sg, x = alvo
            await pg.goto(BASE + '#/aluno/%s/treino' % s['id']); await pg.wait_for_load_state('networkidle')
            btn = pg.locator('.sg-ap', has_text=x['carga_sugerida']).first
            await btn.wait_for()
            check(('Subir pra ' + x['carga_sugerida']) in await btn.inner_text(), 'botão mostra a carga nova: ' + await btn.inner_text())
            await pg.screenshot(path=f'{OUT}/01-sugestao.png', full_page=True)
            await btn.click(); await pg.wait_for_selector('#toast:not([hidden])')
            check(x['carga_sugerida'] in await pg.inner_text('#toast'), 'toast confirma a carga')
            plan = await api('/plans/%s' % sg['plan_id'])
            ex = plan['days'][x['dia_index']]['exercises'][x['exercicio_index']]
            check(ex['load'] == x['carga_sugerida'], 'ficha ficou com %s (era %s)' % (ex['load'], x['carga_atual']))
            await pg.wait_for_load_state('networkidle'); await asyncio.sleep(.8)
            await pg.screenshot(path=f'{OUT}/02-aplicada.png', full_page=True)
            tl = await api('/students/%s/activity?days=2' % s['id'])
            check(any(e.get('kind') == 'load_change' for e in tl.get('events', [])), 'linha do tempo registra "Carga alterada"')
        check(not errs, 'sem erros de JavaScript: ' + '; '.join(errs))
        await b.close()
    print(f'\n{len(fails)} falha(s)'); sys.exit(1 if fails else 0)

asyncio.run(main())
