"""Teste de ponta a ponta da visão do personal (Playwright).
Uso: com o servidor Go rodando (cd server && go run .), rode
     python3 personal/e2e_personal.py [pasta_das_capturas] [url_base]
Cria um personal falso, faz o onboarding, registra 2 alunos, faz o login de um aluno
pelo aluno.html, gera atividade de demo, importa a anamnese de exemplo (CSV estilo
Google Forms) e abre o perfil. Tira capturas em 390x844 e 1280x800."""
import asyncio, sys, os, time
from playwright.async_api import async_playwright

OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp/personal-shots'
BASE = (sys.argv[2] if len(sys.argv) > 2 else 'http://localhost:8787').rstrip('/') + '/personal/'
CSV = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'samples', 'anamnese-google-forms.csv'), encoding='utf-8').read()
fails = []
def check(cond, msg):
    print(('OK  ' if cond else 'FALHOU ') + msg)
    if not cond: fails.append(msg)

async def run(p, w, h, tag):
    stamp = str(int(time.time() * 1000))[-8:]
    alunos = [('Marina Souza', 'marina.souza@exemplo.com'), ('João Pereira', 'joao.pereira@exemplo.com')]
    # e-mails únicos por rodada, mas o CSV usa os e-mails fixos: troca no CSV também
    uniq = {e: e.replace('@', f'+{tag}{stamp}@') for _, e in alunos}
    csv = CSV
    for a, b in uniq.items(): csv = csv.replace(a, b)
    b = await p.chromium.launch()
    ctx = await b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2 if w < 500 else 1)
    pg = await ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    async def shot(n, full=True):
        await asyncio.sleep(.7); await pg.screenshot(path=f'{OUT}/{tag}-{n}.png', full_page=full)

    await pg.goto(BASE + '#/criar'); await asyncio.sleep(.6)
    await shot('01-criar-conta', False)
    await pg.fill('#email', f'personal{tag}{stamp}@exemplo.com'); await pg.fill('#pass', 'senha123')
    await pg.click('#authForm [type=submit]'); await pg.wait_for_selector('#meForm')
    check('#/bem-vindo' in pg.url, f'[{tag}] cadastro leva ao onboarding')
    await pg.fill('#mName', 'Carla Mendes'); await pg.fill('#mCref', '012345-G/RS')
    await shot('02-onboarding', False)
    await pg.click('#meForm [type=submit]'); await pg.wait_for_selector('.calm')
    await shot('03-painel-vazio')
    check('Adicionar aluno' in await pg.inner_text('.calm'), f'[{tag}] sem alunos: tela calma com chamada pra adicionar')

    for name, email in alunos:
        if await pg.locator('#again').count(): await pg.click('#again')
        else: await pg.goto(BASE + '#/novo')
        await pg.wait_for_selector('#stForm')
        await pg.fill('#sName', name); await pg.fill('#sEmail', uniq[email]); await pg.fill('#sPhone', '(51) 99876-5432')
        await pg.fill('#sGoal', 'Hipertrofia' if 'Marina' in name else 'Emagrecimento'); await pg.fill('#sBirth', '1994-04-12')
        if name.startswith('Marina'): await shot('04-registrar-aluno', False)
        await pg.click('#stForm [type=submit]'); await pg.wait_for_selector('.done')
        check('Convite enviado' in await pg.inner_text('.done'), f'[{tag}] convite enviado para {name}')
        if name.startswith('Marina'):
            await shot('05-convite-enviado')
            code = (await pg.inner_text('#code')).strip()
            sid = (await pg.get_attribute('.actions a.btn.pri', 'href')).split('/')[-1]

    # aluno entra pelo aluno.html
    ap = await ctx.new_page()
    await ap.goto(BASE + 'aluno.html'); await asyncio.sleep(.5)
    await ap.fill('#aEmail', uniq['marina.souza@exemplo.com']); await ap.fill('#aCode', code)
    await ap.screenshot(path=f'{OUT}/{tag}-06-aluno-login.png')
    await ap.click('#alunoForm [type=submit]'); await ap.wait_for_selector('.check')
    check('Pronto' in await ap.inner_text('#alunoBox'), f'[{tag}] aluno entrou com o código')
    await ap.click('#wkBtn'); await asyncio.sleep(.6)
    check('registrado' in await ap.inner_text('#wkBtn'), f'[{tag}] aluno registrou treino')
    await asyncio.sleep(.4); await ap.screenshot(path=f'{OUT}/{tag}-07-aluno-ok.png'); await ap.close()

    await pg.goto(BASE + '#/'); await pg.wait_for_selector('.crm-row')
    check(await pg.locator('.crm-row').count() == 2, f'[{tag}] painel lista 2 alunos')
    await shot('08-painel')

    # perfil, demo e importação
    await pg.goto(BASE + '#/aluno/' + sid); await pg.wait_for_selector('#moreBtn')
    check((await pg.inner_text('.pc-mini')).strip().endswith('1'), f'[{tag}] perfil conta o login do aluno')
    check(await pg.locator('.tab').count() == 6, f'[{tag}] perfil tem 6 abas')
    await pg.click('#moreBtn'); await pg.click('#seedBtn'); await pg.wait_for_selector('.tabpane[data-pane="resumo"] .hc.l2, .tabpane[data-pane="resumo"] .hc.l3, .tabpane[data-pane="resumo"] .hc.l4', state='attached', timeout=8000)
    await pg.click('.tab[data-tab=resumo]'); check('resumo' in pg.url or '/aluno/' in pg.url, f'[{tag}] aba resumo')
    await pg.click('.tab[data-tab=treino]'); check(pg.url.endswith('/treino'), f'[{tag}] aba treino fica no hash')
    await shot('11b-aba-treino', False)
    await pg.click('.tab[data-tab=anamnese]'); check(pg.url.endswith('/anamnese'), f'[{tag}] aba anamnese fica no hash')
    await pg.click('#impBtn'); await pg.fill('#csvText', csv); await asyncio.sleep(.3)
    await shot('09-importar-csv', False)
    await pg.click('#doImp'); await pg.wait_for_selector('.result')
    res = await pg.inner_text('.result')
    check('2' in res, f'[{tag}] importou 2 anamneses: {res!r}')
    await shot('10-importado', False)
    await pg.click('#doImp'); await pg.wait_for_selector('.qa-i')
    check('joelho' in (await pg.inner_text('#anCard')).lower(), f'[{tag}] anamnese aparece no perfil')
    check(await pg.locator('.an-sec').count() >= 5, f'[{tag}] anamnese agrupada por seções do formulário')
    check(await pg.locator('.alert').count() == 1 and 'Intensidade da dor' in await pg.inner_text('.alert'), f'[{tag}] alerta de saúde no topo')
    await pg.evaluate('window.scrollTo(0,0)'); await shot('11-perfil-topo', False)
    await shot('12-perfil-inteiro')
    # edição manual
    await pg.click('#edBtn'); await pg.wait_for_selector('#edForm')
    await shot('13-editar-anamnese', False)
    sec4 = pg.locator('.ed-sec:has-text("Histórico de saúde")'); await sec4.scroll_into_view_if_needed()
    await pg.locator('.ef:has-text("Existe alguma informação importante") textarea').fill('Prefere treinar cedo')
    await pg.locator('fieldset:has-text("Possui alguma condição de saúde diagnosticada") label.opt:has-text("Sim")').click()
    await shot('13b-editar-anamnese-saude', False)
    await pg.click('#saveAn'); await asyncio.sleep(1.2)
    txt = await pg.inner_text('#anCard')
    check('Prefere treinar cedo' in await pg.inner_text('#anCard') or await pg.locator('.qa-a:has-text("Prefere treinar cedo")').count() > 0, f'[{tag}] edição manual salva')
    check('condição de saúde' in await pg.inner_text('.alert'), f'[{tag}] alerta atualiza com o novo "Sim"')
    check(await pg.locator('.tl-ev').count() > 3, f'[{tag}] linha do tempo com eventos')
    await pg.goto(BASE + '#/'); await pg.wait_for_selector('.crm-row'); await shot('14-painel-final')
    await pg.goto(BASE + '#/anamnese'); await pg.wait_for_selector('.opt-row'); await shot('15-configure-anamnese')
    check(await pg.locator('.opt-row').count() == 4, f'[{tag}] configure sua anamnese com 4 opções')
    await pg.goto(BASE + '#/biblioteca'); await pg.wait_for_selector('#libList > *', timeout=8000); await asyncio.sleep(.5); await shot('16-biblioteca')
    n_ex = await pg.locator('.ex-row').count(); print(f'     biblioteca: {n_ex} exercícios')
    check(not errs, f'[{tag}] sem erros de JS: {errs}')
    await b.close()

async def main():
    os.makedirs(OUT, exist_ok=True)
    async with async_playwright() as p:
        await run(p, 390, 844, 'm')
        await run(p, 1280, 800, 'd')
    print('\n' + ('TUDO OK' if not fails else f'{len(fails)} FALHA(S)'))
    sys.exit(1 if fails else 0)

asyncio.run(main())
