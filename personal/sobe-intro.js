(() => {
  'use strict';
  let active;
  const cancel = () => active?.('cancel');
  const svg = path => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;
  const skip = '<button class="skip" data-skip>Pular</button>';
  const splash = `<div class="s-splash"><div class="trail"></div>
    <div class="arrow">${svg('M12 20V5M5 11.5L12 4.5l7 7')}</div>
    <div class="flood"></div>
    <div class="word"><b>Open Health<i>${svg('M7 17L17 7M8 7h9v9')}</i></b><p>teus alunos, pra cima.</p></div>
    ${skip}</div>`;

  function slides({ total, trained, urgentSample: sample }) {
    return [
      [total, total === 1 ? 'aluno' : 'alunos', 'Toda a tua turma num lugar só.',
        'Treinos, check-ins e anamnese. Sem planilha, sem caçar no WhatsApp.'],
      [trained, 'de ' + total, trained == null ? 'Acompanha a semana da turma.' :
        (trained === 1 ? 'treinou' : 'treinaram') + ' nesta semana.',
        'Cada barra mostra quanto falta pra bater a meta de treinos da semana.'],
      [1, 'toque', sample ? 'pra chamar quem sumiu.' : 'pra dar o próximo passo.',
        sample ? `${sample.name} tá há ${sample.days} ${sample.days === 1 ? 'dia' : 'dias'} sem treinar. Que tal mandar uma mensagem?` :
          'Abre a ficha de um aluno pra ver o histórico ou adiciona alguém novo à turma.']
    ];
  }

  async function play(root, opts) {
    cancel();
    const key = 'sobe:intro:v1:' + opts.trainerId;
    try {
      if (!opts.force && localStorage.getItem(key) === '1') return 'seen';
    } catch { /* Storage may be unavailable in private browsing. */ }

    const steps = slides(opts);
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const controller = new AbortController();
    const options = { signal: controller.signal };
    root.setAttribute('aria-label', 'Boas-vindas ao Open Health');
    root.innerHTML = splash;
    root.showModal();

    return new Promise(resolve => {
      let step = 0;
      const timer = setTimeout(next, motion.matches ? 500 : 2900);
      function finish(result) {
        if (active !== finish) return;
        active = null;
        clearTimeout(timer);
        controller.abort();
        if (result !== 'cancel') {
          try { localStorage.setItem(key, '1'); } catch { /* Optional persistence. */ }
        }
        root.close();
        root.replaceChildren();
        resolve(result);
      }
      function next() {
        if (step === steps.length) return finish('done');
        const [n, unit, heading, copy] = steps[step++];
        const old = root.lastElementChild;
        if (old.previousElementSibling) old.previousElementSibling.remove();
        old.querySelectorAll('button').forEach(button => {
          button.removeAttribute('data-next');
          button.removeAttribute('data-skip');
        });
        old.inert = true;
        const slide = document.createElement('section');
        slide.className = 's-onb c' + step;
        slide.innerHTML = `<div class="onb-top">
          <span class="prog" aria-label="Passo ${step} de 3">${steps.map((_, i) =>
            `<i class="${i + 1 === step ? 'on' : ''}"></i>`).join('')}</span>${skip}</div>
          <div class="big" style="--digits:${String(n ?? 0).length}">
            <span class="count">${n ?? '—'}</span><small>${unit}</small></div>
          <h1 class="onb-h">${heading}</h1><p class="onb-p"></p>
          <div class="onb-bot"><span>${step === 3 ? 'Bora começar' : step + ' de 3'}</span>
            <button class="go" data-next aria-label="${step === 3 ? 'Bora começar' : 'Continuar'}">${svg('M5 12h14M13 6l6 6-6 6')}</button>
          </div>`;
        slide.querySelector('p').textContent = copy;
        if (n != null) slide.querySelector('.count').dataset.n = n;
        root.append(slide);
        slide.querySelector('button.go').focus({ preventScroll: true });
        window.SobeHome?.count(slide);
        if (motion.matches) old.remove();
        else slide.addEventListener('animationend', e => {
          if (e.target === slide) old.remove();
        }, options);
      }
      active = finish;
      root.addEventListener('click', e => {
        if (e.target.closest('[data-skip]')) finish('skip');
        else if (e.target.closest('[data-next]')) next();
      }, options);
      root.addEventListener('keydown', e => {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        finish('skip');
      }, options);
      root.addEventListener('cancel', e => {
        e.preventDefault();
        finish('skip');
      }, options);
      root.addEventListener('close', () => {
        if (!root.open) finish('cancel');
      }, options);
    });
  }
  window.SobeIntro = { play, cancel };
})();
