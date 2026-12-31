/**
 * DailyFlow — Service Worker
 * Menampilkan notifikasi browser (Web Notification API) meski halaman tidak fokus.
 * Untuk pengiriman saat browser benar-benar tertutup, hubungkan ke Web Push API
 * + backend job queue (BullMQ/Redis) sesuai PRD 7.2.
 */
self.addEventListener('install', (event) => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'SHOW_NOTIFICATION') {
    event.waitUntil(
      self.registration.showNotification(data.title, {
        body: data.body,
        tag: data.tag || 'dailyflow-reminder',
        icon: './icon.svg',
        badge: './icon.svg',
        requireInteraction: false
      })
    );
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      const existing = clients.find((c) => c.url.includes('index.html') || c.url.endsWith('/'));
      if (existing) return existing.focus();
      return self.clients.openWindow('./index.html');
    })
  );
});
