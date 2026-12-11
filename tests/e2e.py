"""Teste de ponta a ponta da interface (Playwright).
Uso: python3 -m http.server 8766 (na raiz do repo) e depois
     python3 tests/e2e.py [pasta_das_capturas] [tema: light|dark]
Semeia dados de exemplo (tests/seed.js), percorre os fluxos principais e tira capturas."""
import asyncio, sys, json, os
from playwright.async_api import async_playwright
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp/shots'
THEME = sys.argv[2] if len(sys.argv) > 2 else 'dark'
SEED = open(os.path.join(os.path.dirname(__file__), 'seed.js')).read()
URL = 'http://localhost:8766/index.html'
fails = []
def check(cond, msg):
    print(('OK  ' if cond else 'FALHOU ') + msg)
    if not cond: fails.append(msg)

async def main():
    os.makedirs(OUT, exist_ok=True)
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--enable-unsafe-swiftshader'])
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        async def shot(n, full=True): await asyncio.sleep(.35); await pg.screenshot(path=f'{OUT}/{n}.png', full_page=full)
        close = lambda: pg.click('#sheet', position={'x': 10, 'y': 10})
        tabs = lambda: pg.eval_on_selector_all('#tabs button', 'bs => bs.map(b => b.dataset.t)')

        # 1) pessoa nova: pergunta o que acompanhar
        await pg.goto(URL); await asyncio.sleep(.8)
        await pg.evaluate("localStorage.clear(); localStorage.setItem('rt_theme', %s)" % json.dumps(THEME)); await pg.reload(); await asyncio.sleep(.8)
        await pg.fill('#loginName', 'Teste'); await pg.click('#loginForm button[type=submit]'); await asyncio.sleep(.8)
        check(await pg.is_visible('[data-mod=nutri]'), 'pessoa nova vê "O que você quer acompanhar?"')
        await shot('modulos-boas-vindas', False)
        await pg.click('label:has([data-mod=nutri])'); await pg.click('label:has([data-mod=agua])'); await asyncio.sleep(.2)
        check(await tabs() == ['hoje', 'treino', 'evo', 'perfil'], 'sem nutrição: aba Nutrição some')
        await pg.click('#modOk'); await asyncio.sleep(.3)
        check(not await pg.is_visible('[data-a="w+"]'), 'sem água: card de água some do Hoje')
        await shot('hoje-so-treino')
        # só nutrição
        await pg.click('#tabs [data-t=perfil]'); await asyncio.sleep(.2)
        await pg.click('label:has([data-mod=nutri])'); await pg.click('label:has([data-mod=treino])'); await asyncio.sleep(.2)
        check(await pg.is_disabled('[data-mod=camera]'), 'câmera fica desabilitada sem treino')
        await pg.click('label:has([data-mod=corpo])'); await asyncio.sleep(.2)
        await pg.click('label:has([data-mod=nutri])'); await asyncio.sleep(.2)
        check(await pg.is_checked('[data-mod=nutri]'), 'não deixa desligar a última área')
        check(await tabs() == ['hoje', 'nutri', 'perfil'], 'só nutrição: abas Hoje, Nutrição, Perfil')
        await shot('perfil-modulos')
        await pg.click('#tabs [data-t=hoje]'); await shot('hoje-so-nutricao')

        # 2) dados de exemplo, tudo ligado
        await pg.evaluate('(' + SEED.replace('THEME', json.dumps(THEME)) + ')()'); await pg.reload(); await asyncio.sleep(1.2)
        check(await tabs() == ['hoje', 'treino', 'nutri', 'evo', 'perfil'], 'usuário antigo: todas as abas')
        check(not await pg.is_visible('[data-mod=nutri]'), 'usuário com dados não recebe a pergunta')
        for t in ['hoje', 'treino', 'nutri', 'evo', 'perfil']:
            await pg.click(f'#tabs [data-t={t}]'); await shot(t)
        # Evolução › Corpo
        await pg.click('#tabs [data-t=evo]'); await pg.click('[data-et=corpo]'); await asyncio.sleep(.4); await shot('evo-corpo')
        await pg.click('#bwAdd'); await pg.fill('#nIn', '81,4'); await pg.click('#nOk'); await asyncio.sleep(.3)
        check('81,4' in await pg.inner_text('#evoBody'), 'registra peso no Corpo')
        await pg.click('#bwH'); await pg.fill('#nIn', '178'); await pg.click('#nOk'); await asyncio.sleep(.3)
        check('IMC' in await pg.inner_text('#evoBody'), 'altura calcula o IMC')
        # Hoje: atalho do peso abre Corpo
        await pg.click('#tabs [data-t=hoje]'); await pg.click('[data-a=body]'); await asyncio.sleep(.3)
        check(await pg.is_visible('#bwAdd'), 'KPI de peso leva a Evolução › Corpo')
        # Nutrição: refeição extra e pular refeição
        await pg.click('#tabs [data-t=nutri]'); await pg.click('[data-skip=jantar]'); await asyncio.sleep(.2)
        check(await pg.is_visible('[data-unskip=jantar]'), 'pular jantar')
        await pg.click('#nAddMeal'); await pg.click('[data-n="Pré-treino"]'); await asyncio.sleep(.3)
        check('Pré-treino' in await pg.inner_text('#v-nutri'), 'adiciona refeição Pré-treino')
        await shot('nutri-extras')
        # Treino: botão único e câmera dentro do treino
        await pg.click('#tabs [data-t=treino]'); await pg.click('#tGo'); await asyncio.sleep(.4)
        check(await pg.is_visible('#wkCam'), 'câmera dentro do treino')
        await pg.click('#wkCam'); await asyncio.sleep(.3); await shot('treino-camera-menu', False); await close(); await asyncio.sleep(.2)
        await pg.click('#wkMin'); await asyncio.sleep(.3)
        # Calistenia
        await pg.click('#tCal'); await asyncio.sleep(.3)
        check(await pg.is_visible('[data-cam=backlever]') and await pg.is_visible('[data-cam="parada-mao"]'), 'Calistenia: back lever e parada de mão')
        await shot('calistenia', False); await close(); await asyncio.sleep(.3)
        # Programa ditado
        await pg.click('#tNew'); await pg.click('[data-k=voice]')
        await pg.fill('#pvT', 'Treino A: supino 4x10 60kg, crucifixo 3x12\nTreino B: agachamento 4 por 8, leg press 3x12')
        await asyncio.sleep(.2); await shot('programa-ditado', False)
        check(not await pg.is_disabled('#pvOk'), 'programa ditado reconhecido')
        await pg.click('#pvOk'); await asyncio.sleep(.3); await shot('programa-revisao', False)
        # Perfil: metas, câmera, desligar câmera
        await pg.goto(URL); await asyncio.sleep(1); await pg.click('#tabs [data-t=perfil]')
        await pg.click('#pfGoals'); await asyncio.sleep(.2); await shot('perfil-metas', False); await close(); await asyncio.sleep(.2)
        await pg.click('#pfCam'); await asyncio.sleep(.2); await shot('perfil-camera', False); await pg.click('#cOk'); await asyncio.sleep(.2)
        await pg.click('label:has([data-mod=camera])'); await asyncio.sleep(.2)
        check(not await pg.is_visible('#pfCam'), 'desligar câmera tira o ajuste do Perfil')
        await pg.click('#tabs [data-t=treino]'); await pg.click('#tGo'); await asyncio.sleep(.4)
        check(not await pg.is_visible('#wkCam'), 'sem câmera: botão some do treino')
        # concluir um treino do programa (com recorde) e voltar
        await pg.goto(URL); await asyncio.sleep(1)
        await pg.evaluate("localStorage.removeItem('rt_wk_draft')"); await pg.goto(URL); await asyncio.sleep(1)
        await pg.click('[data-a=prog]'); await asyncio.sleep(.4)
        await pg.click('.wk-item[data-i="0"] [data-s="0"] .ck'); await asyncio.sleep(.2)
        if await pg.is_visible('#rSkip'): await pg.click('#rSkip')
        n0 = await pg.evaluate("JSON.parse(localStorage.rt_db).users.u1.workouts.length")
        await pg.click('#wkDone'); await asyncio.sleep(.5); await shot('treino-concluido', False)
        n1 = await pg.evaluate("JSON.parse(localStorage.rt_db).users.u1.workouts.length")
        check(n1 == n0 + 1, 'concluir treino salva no histórico')
        # coach
        await pg.goto(URL); await asyncio.sleep(1)
        await pg.evaluate("(()=>{const d=JSON.parse(localStorage.rt_db);d.lastUser='c1';localStorage.rt_db=JSON.stringify(d)})()"); await pg.reload(); await asyncio.sleep(1)
        check(await tabs() == ['alunos', 'programas', 'treino', 'perfil'], 'coach: abas Alunos, Treinos, Meu treino, Perfil')
        check(not await pg.is_visible('[data-mod=nutri]'), 'coach não recebe a pergunta inicial')
        await pg.click('[data-al="u1"]'); await asyncio.sleep(.4); await shot('coach-aluno', False); await pg.click('#alX')
        await pg.click('#tabs [data-t=programas]'); await pg.click('#cpNew'); await pg.click('[data-k=tpl]'); await asyncio.sleep(.2); await shot('coach-modelos', False)
        print('erros de página:', errs); check(not errs, 'sem erros de JavaScript')
        await b.close()
    print('\n%d falha(s)' % len(fails)); sys.exit(1 if fails else 0)
asyncio.run(main())
