/* Service worker da visão do personal: só notificações push (sem cache). */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data && e.data.text() }; }
  const title = d.titulo || d.title || 'rep·tracker';
  e.waitUntil(self.registration.showNotification(title, { body: d.texto || d.body || d.mensagem || '', icon: '/icon-192.png', badge: '/icon-192.png', tag: d.id ? 'n' + d.id : undefined, data: { url: d.url || (d.student_id ? '/personal/#/aluno/' + d.student_id : '/personal/') } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close(); const url = (e.notification.data && e.notification.data.url) || '/personal/';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => { const c = cs.find(x => x.url.includes('/personal/')); if (c) { c.navigate(url); return c.focus(); } return self.clients.openWindow(url); }));
});
