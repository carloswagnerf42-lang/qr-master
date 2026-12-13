// QR MASTER — Service Worker para Web Push & PWA (Campainha Inteligente)

const CACHE_NAME = "qrmaster-v1";

self.addEventListener("install", (event) => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

// Recepção de Notificações Web Push
self.addEventListener("push", (event) => {
  let data = {
    title: "🔔 Campainha Tocando!",
    body: "Um visitante está tocando na sua entrada.",
    url: "/doorbell",
    tag: "doorbell-call",
  };

  if (event.data) {
    try {
      data = { ...data, ...event.data.json() };
    } catch {
      data.body = event.data.text();
    }
  }

  const options = {
    body: data.body,
    icon: "/brand/favicon-192.png",
    badge: "/brand/favicon-192.png",
    tag: data.tag || "doorbell-call",
    renotify: true,
    requireInteraction: true, // Mantém notificação visível até o morador interagir
    vibrate: [300, 100, 300, 100, 400],
    data: {
      url: data.url || "/doorbell",
    },
    actions: [
      { action: "answer", title: "Atender" },
      { action: "dismiss", title: "Recusar" },
    ],
  };

  event.waitUntil(self.registration.showNotification(data.title, options));
});

// Abertura da janela ao clicar na notificação
self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const targetUrl = event.notification.data?.url || "/doorbell";

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      // Se houver uma aba aberta, foca nela e navega para a URL
      for (const client of clientList) {
        if (client.url.includes("/doorbell") && "focus" in client) {
          return client.focus();
        }
      }
      // Caso contrário, abre uma nova janela
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
