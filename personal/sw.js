/* Service worker da visão do personal: só notificações push (sem cache). */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data && e.data.text() }; }
  const title = d.titulo || d.title || 'Open Health';
  e.waitUntil(self.registration.showNotification(title, { body: d.texto || d.body || d.mensagem || '', icon: '/personal/icon-sobe.svg', badge: '/personal/icon-sobe.svg', tag: d.id ? 'n' + d.id : undefined, data: { url: d.url || (d.student_id ? '/personal/#/aluno/' + d.student_id : '/personal/') } }));
});
function caminhoInterno(url) {
  if (typeof url !== 'string' || !url.startsWith('/personal/')) return '/personal/';
  const destino = new URL(url, self.location.origin);
  return destino.pathname.startsWith('/personal/') ? url : '/personal/';
}

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = caminhoInterno(e.notification.data?.url);
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async janelas => {
    const aberta = janelas.find(j => new URL(j.url).pathname.startsWith('/personal/'));
    if (!aberta) return self.clients.openWindow(url);
    const destino = await aberta.navigate(url);
    return (destino || aberta).focus();
  }));
});
