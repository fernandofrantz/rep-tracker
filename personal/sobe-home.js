(() => {
  'use strict';
  const instances = new WeakMap();
  const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => entities[c]);
  const arrow = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 19 19 5M6 5h13v13"/></svg>';

  function count(root) {
    const nodes = [...root.querySelectorAll('[data-n]')].filter(el => {
      const n = Number(el.dataset.n);
      if (!Number.isFinite(n)) return false;
      el.textContent = n;
      return n > 1;
    });
    if (!nodes.length || reduced()) return;
    const start = performance.now();
    function tick(now) {
      const k = Math.min(1, Math.max(0, now - start) / 700);
      let active = false;
      for (const el of nodes) {
        if (!el.isConnected) continue;
        active = true;
        el.textContent = Math.round(el.dataset.n * (1 - (1 - k) ** 3));
      }
      if (active && k < 1) requestAnimationFrame(tick);
    }
    tick(start);
  }

  function hero({ greeting, trained, total, rows }) {
    const bars = rows.map(({ name, initials, week, goal }, i) => {
      const ratio = goal > 0 ? Math.max(0, Math.min(1, week / goal)) : 0;
      const label = esc(name) + ' · ' + (week ?? '—') + '/' + (goal ?? '—');
      return `<div role="img" title="${label}" aria-label="${label}">
        <i class="${ratio ? '' : 'z'}" style="--ratio:${ratio};--i:${Math.min(i, 12)}"></i>
        <span>${esc(initials)}</span></div>`;
    }).join('');
    return `<h1 class="hi">${esc(greeting)}</h1>
      <div class="n" style="--digits:${String(total).length}">${trained == null ? '—' : `<span data-n="${trained}">${trained}</span>`}<small>/${total}</small></div>
      <div class="t">${trained == null ? 'sem dados nesta semana' : (trained === 1 ? 'treinou' : 'treinaram') + ' nesta semana'}</div>
      <div class="s-sky">${bars}</div>`;
  }

  function actions(cards) {
    if (!cards.length) return '';
    return `<div class="sh"><h2>Agora</h2><span>${cards.length} ${cards.length === 1 ? 'ação' : 'ações'}</span></div>
      <div class="s-deck">${cards.map(a => `
        <article class="s-card ${esc(a.tone)}">
          <span class="k">${esc(a.label)}</span><h3>${esc(a.title)}</h3>
          <div class="row2"><span>${esc(a.sub)}</span>
            <a class="s-action" href="${esc(a.hash)}" data-action="${esc(a.key)}">${esc(a.cta)}${arrow}</a>
          </div>
        </article>`).join('')}</div>`;
  }

  function list({ rows, visibleIds, query }) {
    const byId = new Map(rows.map(r => [r.id, r]));
    return visibleIds.map(id => byId.get(id)).filter(Boolean).map((r, i) => {
      const pct = r.adh == null ? '—' : r.adh + '%';
      return `<a class="crm-row s-pill ${esc(r.state)}" data-open="${esc(r.id)}" href="#/aluno/${encodeURIComponent(r.id)}">
        <i class="fill" style="--w:${Math.min(100, Math.max(0, r.adh ?? 0))}%;--i:${Math.min(i, 10)}"></i>
        <span class="av">${esc(r.initials)}</span>
        <span class="who"><b class="st-name">${esc(r.name)}</b><span class="say">${esc(r.say)}</span></span>
        <span class="pct${r.adh == null ? ' none' : ''}">${esc(pct)}</span></a>`;
    }).join('') || `<div class="empty">Nenhum aluno encontrado.
      <button class="btn sm" id="clrQ">${query ? 'Limpar busca' : 'Ver todos'}</button></div>`;
  }

  const filters = { todos: 'Todos', ativos: 'Ativos', risco: 'Em risco', pend: 'Pendentes' };
  const layout = `<section class="s-hero"></section><section class="s-now"></section>
    <section class="s-class">
      <div class="sh"><div><h2>Turma</h2><span class="s-avg"></span></div>
        <a class="btn pri sm" id="newBtn" href="#/novo">Novo aluno ${arrow}</a></div>
      <div class="s-filters">${Object.entries(filters).map(([key, label]) =>
        `<button class="stat" data-f="${key}">${label} <b></b></button>`).join('')}</div>
      <div class="s-search"></div><div id="list" class="list"></div>
    </section>
    <details class="quick-more"><summary>Semana e atalhos</summary>
      <div id="weekBox"></div><nav><a href="#/treinos">Meus treinos</a>
      <a href="#/biblioteca">Biblioteca</a><a href="#/anamnese">Anamnese</a></nav>
    </details>`;
  const calm = `<section class="calm rise"><span class="brand-mark"></span>
    <h1>Tua turma começa aqui.</h1><p>Adiciona teu primeiro aluno pra acompanhar os treinos da semana.</p>
    <a class="btn pri" id="newBtn" href="#/novo">Adicionar aluno</a>
    <a class="btn ghost" href="#/treinos">Ver meus treinos</a></section>`;

  function update(root, vm) {
    const state = instances.get(root);
    if (!state) return;
    const empty = vm.total === 0;
    if (state.empty !== empty) {
      state.empty = empty;
      state.parts = {};
      root.innerHTML = empty ? calm : layout;
    }
    if (empty) return;
    function patch(selector, html) {
      if (state.parts[selector] === html) return;
      state.parts[selector] = html;
      const node = root.querySelector(selector);
      node.innerHTML = html;
      if (selector === '.s-hero') count(node);
    }
    patch('.s-hero', hero(vm));
    patch('.s-now', actions(vm.actions));
    patch('.s-avg', vm.avg == null ? '' : vm.avg + '% de aderência');
    for (const button of root.querySelectorAll('.stat')) {
      const key = button.dataset.f;
      const pressed = String(key === vm.filter);
      if (button.getAttribute('aria-pressed') !== pressed) button.setAttribute('aria-pressed', pressed);
      const b = button.querySelector('b');
      if (b.textContent !== String(vm.counts[key])) b.textContent = vm.counts[key];
    }
    patch('.s-search', vm.total > 4 ? '<input id="q" type="search" placeholder="Buscar aluno" aria-label="Buscar aluno">' : '');
    const q = root.querySelector('#q');
    if (q && q.value !== vm.query) q.value = vm.query;
    patch('#list', list(vm));
  }

  function mount(root, vm, events) {
    unmount(root);
    const controller = new AbortController();
    const options = { signal: controller.signal };
    instances.set(root, { controller });
    root.addEventListener('input', e => {
      if (e.target.id === 'q') events.search(e.target.value);
    }, options);
    root.addEventListener('click', e => {
      const el = e.target.closest('[data-f],#clrQ,a.s-action');
      if (!el || e.defaultPrevented) return;
      if (el.dataset.f) return events.filter(el.dataset.f);
      if (el.id === 'clrQ') {
        const input = root.querySelector('#q');
        if (!input?.value) return events.filter('todos');
        input.value = '';
        input.focus();
        return events.search('');
      }
      if (e.button || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault();
      events.action(el.dataset.action);
    }, options);
    update(root, vm);
  }

  function unmount(root) {
    const state = instances.get(root);
    if (!state) return;
    state.controller.abort();
    instances.delete(root);
    root.replaceChildren();
  }

  let current;
  async function transition(dir, id, commit) {
    if (!document.startViewTransition || reduced()) {
      await commit();
      return;
    }
    current?.cleanup();
    const html = document.documentElement;
    const selector = id == null ? null : `[data-open="${CSS.escape(String(id))}"]`;
    let marked, previous;
    function mark() {
      marked = selector && document.querySelector(selector);
      if (!marked) return;
      previous = marked.style.viewTransitionName;
      marked.style.viewTransitionName = 'card';
    }
    function restore() {
      if (marked) marked.style.viewTransitionName = previous;
    }
    function cleanup() {
      if (current !== run) return;
      restore();
      delete html.dataset.dir;
      current = null;
    }
    const run = { cleanup };
    current = run;
    html.dataset.dir = dir;
    mark();
    let invoked = false;
    try {
      const vt = document.startViewTransition(async () => {
        invoked = true;
        await commit();
        if (current === run) {
          restore();
          mark();
        }
      });
      await vt.finished;
    } catch (error) {
      if (invoked) throw error;
      await commit();
    } finally {
      cleanup();
    }
  }

  window.SobeHome = { mount, update, unmount, transition, count };
})();
