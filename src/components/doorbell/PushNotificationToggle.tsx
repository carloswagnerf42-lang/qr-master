"use client";

import React, { useState, useEffect } from "react";
import { Bell, BellRing, BellOff, CheckCircle2, AlertTriangle, Loader2 } from "lucide-react";
import { urlBase64ToUint8Array } from "@/lib/doorbell/vapid";

export function PushNotificationToggle() {
  const [permission, setPermission] = useState<NotificationPermission>("default");
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string>("");

  useEffect(() => {
    if (typeof window !== "undefined" && "Notification" in window) {
      setPermission(Notification.permission);
      checkExistingSubscription();
    }
  }, []);

  function encodePushKey(keyBuffer: ArrayBuffer | null): string {
    if (!keyBuffer) return "";
    const bytes = new Uint8Array(keyBuffer);
    let binary = "";
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  }

  async function syncSubscriptionWithBackend(sub: PushSubscription): Promise<boolean> {
    const p256dh = encodePushKey(sub.getKey("p256dh"));
    const auth = encodePushKey(sub.getKey("auth"));
    if (!sub.endpoint || !p256dh || !auth) return false;

    const res = await fetch("/api/doorbell/devices", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        endpoint: sub.endpoint,
        p256dh,
        auth,
        deviceType: /mobile|iphone|ipad|android/i.test(navigator.userAgent) ? "Mobile" : "Desktop",
      }),
    });
    return res.ok;
  }

  async function checkExistingSubscription() {
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) return;
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        const sub = await reg.pushManager.getSubscription();
        if (sub) {
          const synced = await syncSubscriptionWithBackend(sub).catch(() => false);
          setIsSubscribed(synced);
          return;
        }
      }
      setIsSubscribed(false);
    } catch (e) {
      console.warn("Erro ao checar subscrição push:", e);
    }
  }

  async function handleEnablePush() {
    const ua = typeof navigator !== "undefined" ? navigator.userAgent.toLowerCase() : "";
    const isIos = /iphone|ipad|ipod/.test(ua);
    const isStandalone =
      typeof window !== "undefined" &&
      (window.matchMedia("(display-mode: standalone)").matches || (window.navigator as any).standalone === true);

    if (isIos && !isStandalone) {
      setMessage("No iPhone, adicione o site à Tela de Início (Compartilhar → Adicionar à Tela de Início) e abra pelo ícone para ativar notificações.");
      return;
    }

    if (!("Notification" in window) || !("PushManager" in window) || !("serviceWorker" in navigator)) {
      setMessage("Este navegador não suporta Web Push.");
      return;
    }

    try {
      setLoading(true);
      setMessage("");

      // 1. Solicita permissão explícita
      const perm = await Notification.requestPermission();
      setPermission(perm);

      if (perm !== "granted") {
        setMessage("Permissão de notificação negada no navegador.");
        return;
      }

      // 2. Registra o Service Worker caso ainda não esteja ativo
      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;

      // 3. Obtém ou cria a subscrição push com VAPID oficial
      const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      if (!vapidPublicKey) {
        setMessage("Chave pública VAPID não configurada no servidor.");
        return;
      }

      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        const appServerKey = urlBase64ToUint8Array(vapidPublicKey);
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: appServerKey as unknown as BufferSource,
        });
      }

      // 4. Envia dados reais (ECDH P-256 + auth) para o backend registrar o aparelho
      const ok = await syncSubscriptionWithBackend(sub);
      if (ok) {
        setIsSubscribed(true);
        setMessage("Notificações ativadas com sucesso neste aparelho!");
      } else {
        setMessage("Não foi possível registrar o dispositivo na campainha.");
      }
    } catch (err: any) {
      console.error("Erro ao ativar push:", err);
      setMessage(err?.message || "Erro ao configurar notificações no dispositivo.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 rounded-xl bg-slate-900 border border-slate-800">
      <div className="flex items-center gap-3">
        <div
          className={`p-2.5 rounded-xl border ${
            isSubscribed
              ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
              : "bg-slate-800 text-slate-400 border-slate-700"
          }`}
        >
          {isSubscribed ? <BellRing className="w-5 h-5 text-emerald-400 animate-pulse" /> : <BellOff className="w-5 h-5" />}
        </div>
        <div>
          <h4 className="text-sm font-semibold text-white flex items-center gap-2">
            <span>Notificações da Campainha</span>
            {isSubscribed ? (
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">
                Ativo neste dispositivo
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded-full bg-slate-800 text-slate-400 text-[10px] font-semibold">
                Inativo
              </span>
            )}
          </h4>
          <p className="text-xs text-slate-400 mt-0.5">
            Toque o sinal de campainha e receba alertas imediatos de visitantes.
          </p>
          {message && (
            <p className={`text-xs mt-1 ${isSubscribed ? "text-emerald-400" : "text-amber-400"}`}>
              {message}
            </p>
          )}
        </div>
      </div>

      <button
        onClick={handleEnablePush}
        disabled={loading || isSubscribed}
        className={`px-4 py-2 rounded-xl text-xs font-bold transition-all shrink-0 flex items-center gap-2 ${
          isSubscribed
            ? "bg-slate-800 text-slate-400 cursor-default"
            : "bg-indigo-600 hover:bg-indigo-500 text-white shadow-md shadow-indigo-600/30"
        }`}
      >
        {loading ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : isSubscribed ? (
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
        ) : (
          <Bell className="w-3.5 h-3.5" />
        )}
        <span>{isSubscribed ? "Dispositivo Conectado" : "Ativar neste Aparelho"}</span>
      </button>
    </div>
  );
}
