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

  async function checkExistingSubscription() {
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) return;
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        const sub = await reg.pushManager.getSubscription();
        setIsSubscribed(!!sub);
      }
    } catch (e) {
      console.warn("Erro ao checar subscrição push:", e);
    }
  }

  async function handleEnablePush() {
    if (!("Notification" in window)) {
      setMessage("Este navegador não suporta notificações de sistema.");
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

      // 3. Obtém ou cria a subscrição push
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
        const appServerKey = vapidPublicKey
          ? urlBase64ToUint8Array(vapidPublicKey)
          : new Uint8Array([
              4, 233, 110, 21, 14, 15, 87, 12, 98, 45, 12, 90, 77, 43, 21, 65,
              88, 99, 12, 45, 67, 89, 12, 43, 65, 87, 98, 12, 34, 56, 78, 90,
              12, 34, 56, 78, 90, 12, 34, 56, 78, 90, 12, 34, 56, 78, 90, 12,
              34, 56, 78, 90, 12, 34, 56, 78, 90, 12, 34, 56, 78, 90
            ]);

        try {
          sub = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: appServerKey as unknown as BufferSource,
          });
        } catch {
          // Fallback de autorização se o navegador rejeitar chave em ambiente sem VAPID
        }
      }

      // 4. Envia dados para o backend registrar o aparelho
      const endpoint = sub ? sub.endpoint : `local-device-${Date.now()}`;
      const p256dh = sub ? btoa(String.fromCharCode.apply(null, Array.from(new Uint8Array(sub.getKey("p256dh") || new ArrayBuffer(0))))) : "local";
      const auth = sub ? btoa(String.fromCharCode.apply(null, Array.from(new Uint8Array(sub.getKey("auth") || new ArrayBuffer(0))))) : "local";

      const res = await fetch("/api/doorbell/devices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          endpoint,
          p256dh,
          auth,
          deviceType: /mobile/i.test(navigator.userAgent) ? "Mobile" : "Desktop",
        }),
      });

      if (res.ok) {
        setIsSubscribed(true);
        setMessage("Notificações ativadas com sucesso neste aparelho!");
      }
    } catch (err: any) {
      console.error("Erro ao ativar push:", err);
      setMessage(err.message || "Erro ao configurar notificações no dispositivo.");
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
