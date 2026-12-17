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
      callId: data.callId || null,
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

  const rawUrl = event.notification.data?.url || "/doorbell";
  const callId = event.notification.data?.callId || null;

  if (event.action === "dismiss" && callId) {
    event.waitUntil(
      fetch(`/api/doorbell/calls/${encodeURIComponent(callId)}/end`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "DECLINED" }),
      }).catch(() => {})
    );
    return;
  }

  const targetUrl =
    event.action === "answer" && rawUrl.includes("?")
      ? `${rawUrl}&action=answer`
      : event.action === "answer"
      ? `${rawUrl}?action=answer`
      : rawUrl;

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (clientList) => {
      // Se houver uma janela aberta na origem do QR MASTER, foca e envia a chamada imediatamente
      for (const client of clientList) {
        if ("focus" in client) {
          try {
            if ("navigate" in client && client.url !== new URL(targetUrl, self.location.origin).href) {
              await client.navigate(targetUrl);
            }
          } catch {}
          try {
            client.postMessage({
              type: "DOORBELL_CALL_NOTIFICATION",
              callId,
              url: targetUrl,
              action: event.action || "open",
            });
          } catch {}
          return client.focus();
        }
      }
      // Caso contrário (app fechado/tela bloqueada), abre nova janela direto na chamada
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
