"""E2E da visão do personal: estado vazio calmo, Meus treinos com o editor da biblioteca,
modelo aplicado ao registrar aluno e edição de frequência/divisão na ficha (issue #1).
Uso: com o servidor Go rodando (sem REP_DEV_ROUTES), rode
     python3 tests/e2e_modelos.py [url_base] [pasta_das_capturas]"""
import asyncio, sys, os, time, json
from playwright.async_api import async_playwright

BASE = (sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8788').rstrip('/') + '/personal/'
OUT = sys.argv[2] if len(sys.argv) > 2 else '/tmp/modelos-shots'
fails = []
def check(cond, msg):
    print(('OK  ' if cond else 'FALHOU ') + msg)
    if not cond: fails.append(msg)

async def main():
    os.makedirs(OUT, exist_ok=True)
    stamp = str(int(time.time() * 1000))[-8:]
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
        pg = await ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        async def shot(n): await asyncio.sleep(.5); await pg.screenshot(path=f'{OUT}/{n}.png', full_page=True)
        async def api(path):
            return await pg.evaluate("""async p => { const r = await fetch('/api/v1' + p, { headers: { Authorization: 'Bearer ' + localStorage.getItem('pv_token') } }); return r.json(); }""", path)

        # cadastro + onboarding
        await pg.goto(BASE + '#/criar')
        await pg.fill('#email', f'modelos{stamp}@exemplo.com'); await pg.fill('#pass', 'senha123')
        await pg.click('#authForm [type=submit]'); await pg.wait_for_selector('#meForm')
        await pg.fill('#mName', 'Carla Mendes'); await pg.click('#meForm [type=submit]')

        # 0 alunos: tela calma, sem painel
        await pg.wait_for_selector('.calm')
        calm = await pg.inner_text('.calm')
        check('Adicionar aluno' in calm and 'Ver meus treinos' in calm, '0 alunos: "Adicionar aluno" e "Ver meus treinos"')
        check(await pg.locator('.stats, .filters, #weekBox').count() == 0, '0 alunos: sem números, filtros nem relatório')
        await shot('01-vazio')

        # Meus treinos: 4 modelos padrão
        await pg.click('.calm a[href="#/treinos"]'); await pg.wait_for_selector('.tpl-card')
        check(await pg.locator('.tpl-card').count() == 4, 'Meus treinos começa com os 4 modelos padrão')

        # novo modelo com a biblioteca
        await pg.click('#tplNew'); await pg.wait_for_selector('#tplF')
        await pg.fill('#tTitle', 'PPL teste')
        await pg.select_option('#tSplit', 'PPL')
        check(await pg.input_value('#dn0') == 'Push' and await pg.input_value('#dn2') == 'Legs', 'divisão PPL nomeia os dias')
        q0 = pg.locator('.dx-q[data-d="0"]')
        await q0.fill('supino reto'); await pg.wait_for_selector('.dx-res[data-d="0"] .dx-hit')
        hit = (await pg.inner_text('.dx-res[data-d="0"] .dx-hit >> nth=0')).split('\n')[0]
        check('Supino' in hit, 'busca na biblioteca acha o supino: ' + hit)
        await pg.click('.dx-res[data-d="0"] .dx-hit >> nth=0')
        check(await pg.evaluate("document.activeElement.matches('.dx-q[data-d=\"0\"]')"), 'foco volta pra busca depois de adicionar')
        await pg.fill('.dx-sets[data-d="0"][data-x="0"]', '4'); await pg.fill('.dx-reps[data-d="0"][data-x="0"]', '8-10'); await pg.fill('.dx-load[data-d="0"][data-x="0"]', '30 kg')
        await q0.fill('Crucifixo inventado'); await pg.wait_for_selector('.dx-res[data-d="0"] .dx-hit')
        await pg.click('.dx-res[data-d="0"] .dx-hit:has-text("Adicionar")')
        check(await pg.locator('.tpl-day >> nth=0').locator('.dx-row').count() == 2, 'dia Push com 2 exercícios (biblioteca + livre)')
        await pg.click('.dx-del[data-d="0"][data-x="1"]')
        check(await pg.locator('.tpl-day >> nth=0').locator('.dx-row').count() == 1, 'remover exercício tira a linha')
        check(await pg.input_value('.dx-reps[data-d="0"][data-x="0"]') == '8-10', 'remover não perde o que foi digitado')
        await pg.locator('.dx-q[data-d="1"]').fill('puxada'); await pg.wait_for_selector('.dx-res[data-d="1"] .dx-hit')
        await pg.click('.dx-res[data-d="1"] .dx-hit >> nth=0')
        await shot('02-editor')
        await pg.click('#tplF [type=submit]'); await pg.wait_for_selector('#sheet', state='hidden')
        await pg.wait_for_selector('.tpl-card:has-text("PPL teste")')
        tpls = await api('/plan-templates'); t = next(x for x in tpls if x['title'] == 'PPL teste')
        e0 = t['days'][0]['exercises'][0]
        check(t['frequency'] == 3 and t['split'] == 'PPL' and len(t['days']) == 3, 'modelo salvo com 3x PPL')
        check(e0['sets'] == 4 and e0['reps'] == '8-10' and e0['load'] == '30 kg' and 'Supino' in e0['name'], 'exercício salvo com séries, reps e carga: ' + json.dumps(e0, ensure_ascii=False))
        check(len(t['days'][1]['exercises']) == 1 and len(t['days'][2]['exercises']) == 0, 'dias Pull e Legs como montados')

        # registrar aluno começando por esse modelo
        await pg.goto(BASE + '#/novo'); await pg.wait_for_selector('#stForm')
        await pg.fill('#sName', 'Marina Souza'); await pg.fill('#sEmail', f'marina+{stamp}@exemplo.com')
        await pg.wait_for_selector(f'input[name=tplPick][value="{t["id"]}"]')
        await pg.check(f'input[name=tplPick][value="{t["id"]}"]')
        await pg.click('#stForm [type=submit]'); await pg.wait_for_selector('.done')
        sid = (await pg.get_attribute('.actions a.btn.pri', 'href')).split('/')[-1]

        # ficha mostra e edita frequência/divisão
        await pg.goto(BASE + '#/aluno/' + sid + '/treino'); await pg.wait_for_load_state('networkidle'); await pg.wait_for_selector('#plansCard .fedit')
        summ = await pg.inner_text('#plansCard summary')
        check('3x por semana' in summ and 'PPL' in summ, 'ficha mostra a rotina do modelo: ' + summ.replace('\n', ' '))
        await pg.click('#plansCard .fedit'); await pg.wait_for_selector('#tplF')
        check(await pg.locator('#tplF .dx-row').count() == 2, 'editor da ficha abre com os exercícios dela')
        await pg.select_option('#tFreq', '4')
        check(await pg.locator('.tpl-day').count() == 4, 'mudar pra 4x acrescenta um dia')
        await pg.select_option('#tFreq', '2')
        check(await pg.locator('.tpl-day').count() == 2, 'baixar pra 2x só tira dia vazio')
        await pg.select_option('#tFreq', '4')
        await pg.locator('.dx-q[data-d="3"]').fill('agachamento'); await pg.wait_for_selector('.dx-res[data-d="3"] .dx-hit')
        await pg.click('.dx-res[data-d="3"] .dx-hit >> nth=0')
        await shot('03-ficha-editor')
        await pg.click('#tplF [type=submit]'); await pg.wait_for_selector('#sheet', state='hidden')
        plans = await api('/students/' + sid + '/plans')
        pl = plans[0]
        check(pl['frequency'] == 4 and pl['split'] == 'PPL' and len(pl['days']) == 4 and len(pl['days'][3]['exercises']) == 1, 'ficha salva com 4x e o dia novo')
        tpls = await api('/plan-templates'); t2 = next(x for x in tpls if x['id'] == t['id'])
        check(t2['frequency'] == 3 and len(t2['days']) == 3, 'editar a ficha não mexe no modelo')
        await pg.wait_for_selector('#plansCard summary:has-text("4x por semana")')
        await shot('04-ficha')

        # painel com 1 aluno: stats filtram, sem linha duplicada de filtros
        await pg.goto(BASE + '#/'); await pg.wait_for_selector('.crm-row')
        check(await pg.locator('.filters').count() == 0, 'painel sem a linha de filtros repetida')
        await pg.click('.stat[data-f="pend"]')
        check(await pg.get_attribute('.stat[data-f="pend"]', 'aria-pressed') == 'true', 'número de pendências filtra a lista')
        await pg.click('.stat[data-f="pend"]')
        check(await pg.get_attribute('.stat[data-f="pend"]', 'aria-pressed') == 'false', 'tocar de novo volta pra todos')
        await shot('05-painel')

        check(not errs, 'sem erros de JavaScript: ' + '; '.join(errs))
        await b.close()
    print(f'\n{len(fails)} falha(s)')
    sys.exit(1 if fails else 0)

asyncio.run(main())
