// QR MASTER — Service Worker PWA (instalação rápida no celular)
// Observação: não realiza cache offline agressivo para não comprometer redirecionamentos dinâmicos ou dados em tempo real.

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});
