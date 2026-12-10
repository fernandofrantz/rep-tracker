// Serve os arquivos do modelo de pose (embutidos em models.js) direto da memória,
// interceptando fetch e XMLHttpRequest usados pelo pose.js.
{
  const B = {};
  for (const k in window.__B) {
    const s = atob(window.__B[k]), u = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
    B[k] = u.buffer;
  }
  delete window.__B;
  const nm = u => String(u).split('?')[0].split('/').pop();
  const rf = window.fetch.bind(window);
  window.fetch = (u, ...r) => B[nm(u)] ? Promise.resolve(new Response(B[nm(u)].slice(0))) : rf(u, ...r);
  const RX = window.XMLHttpRequest;
  window.XMLHttpRequest = function () {
    const x = new RX(); let f = null; const o = x.open, s = x.send;
    x.open = function (m, u, ...a) { if (B[nm(u)]) { f = nm(u); return } return o.call(x, m, u, ...a) };
    x.send = function (b) {
      if (f) {
        Object.defineProperty(x, 'status', { value: 200 });
        Object.defineProperty(x, 'response', { value: B[f].slice(0) });
        setTimeout(() => x.onload && x.onload({}), 0); return;
      }
      return s.call(x, b);
    };
    return x;
  };
}
