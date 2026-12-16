"use client";

import React, { useEffect, useState } from "react";
import { Download, Smartphone, Share2, PlusSquare, X } from "lucide-react";
import { captureUtmParamsFromUrl } from "@/lib/utm";

const PWA_DISMISS_KEY = "qrmaster_pwa_prompt_dismissed_at";

export function PwaRegistration() {
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [isEngaged, setIsEngaged] = useState(false);
  const [isStandalone, setIsStandalone] = useState(true);
  const [isIos, setIsIos] = useState(false);
  const [dismissed, setDismissed] = useState(true);

  useEffect(() => {
    // 1. Captura e preserva UTMs da visita até o cadastro
    captureUtmParamsFromUrl();

    // 2. Registra Service Worker PWA (sem promessa offline artificial)
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }

    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as any).standalone === true;
    setIsStandalone(standalone);

    const ua = window.navigator.userAgent.toLowerCase();
    const isApple = /iphone|ipad|ipod/.test(ua);
    setIsIos(isApple);

    try {
      const dismissedAt = window.localStorage.getItem(PWA_DISMISS_KEY);
      if (dismissedAt) {
        const diffDays = (Date.now() - Number(dismissedAt)) / (1000 * 60 * 60 * 24);
        setDismissed(diffDays < 14);
      } else {
        setDismissed(false);
      }
    } catch {
      setDismissed(false);
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
      (window as any).__qr_master_pwa_prompt = e;
    };

    const handleScroll = () => {
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      if (docHeight > 0 && window.scrollY / docHeight >= 0.4) {
        setIsEngaged(true);
      }
    };

    const handleEngagement = () => {
      setIsEngaged(true);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("qrmaster:engagement", handleEngagement);

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("qrmaster:engagement", handleEngagement);
    };
  }, []);

  const handleDismiss = () => {
    setDismissed(true);
    try {
      window.localStorage.setItem(PWA_DISMISS_KEY, String(Date.now()));
    } catch {}
  };

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === "accepted") {
      setDeferredPrompt(null);
      setDismissed(true);
    }
  };

  // Exibe convite discreto apenas após engajamento, nunca como pop-up imediato para visitante frio
  const canShowPrompt = !isStandalone && !dismissed && isEngaged && (Boolean(deferredPrompt) || isIos);

  if (!canShowPrompt) return null;

  return (
    <div
      role="region"
      aria-label="Instalar QR MASTER no celular"
      className="fixed bottom-4 right-4 left-4 sm:left-auto sm:max-w-sm z-40 p-4 rounded-2xl bg-slate-900/95 border border-cyan-500/30 shadow-2xl backdrop-blur-xl text-slate-100 animate-in fade-in slide-in-from-bottom-4 duration-300"
    >
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-500/30 text-cyan-400 flex items-center justify-center shrink-0">
          <Smartphone className="w-5 h-5" />
        </div>
        <div className="flex-1 min-w-0 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-bold text-white">Instale o QR MASTER no celular</h4>
            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Fechar convite de instalação"
              className="p-1.5 -m-1 text-slate-400 hover:text-white rounded-lg min-w-[36px] min-h-[36px] flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {isIos ? (
            <p className="text-[11px] text-slate-300 leading-relaxed">
              No Safari do iPhone, toque em{" "}
              <strong className="text-white inline-flex items-center gap-0.5">
                <Share2 className="w-3 h-3 text-cyan-400" /> Compartilhar
              </strong>{" "}
              e depois em{" "}
              <strong className="text-white inline-flex items-center gap-0.5">
                <PlusSquare className="w-3 h-3 text-cyan-400" /> Adicionar à Tela de Início
              </strong>
              .
            </p>
          ) : (
            <>
              <p className="text-[11px] text-slate-300 leading-relaxed">
                Acesse seu painel, edite QR Codes dinâmicos e acompanhe scans direto da tela inicial.
              </p>
              <button
                type="button"
                onClick={handleInstall}
                className="w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 hover:from-blue-500 hover:to-cyan-400 text-white font-bold text-xs flex items-center justify-center gap-1.5 min-h-[44px]"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Instalar aplicativo</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
