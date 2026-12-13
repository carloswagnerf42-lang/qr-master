"use client";

import React, { useState, useEffect } from "react";
import { Download, Share2, PlusSquare, X, Smartphone, CheckCircle2 } from "lucide-react";

export function PwaInstallBanner() {
  const [isStandalone, setIsStandalone] = useState(false);
  const [isIos, setIsIos] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    // Verifica se já está instalado como PWA (standalone)
    const isStandaloneMode =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as any).standalone === true;
    setIsStandalone(isStandaloneMode);

    // Detecção de iOS Safari
    const ua = window.navigator.userAgent.toLowerCase();
    const isAppleDevice = /iphone|ipad|ipod/.test(ua);
    setIsIos(isAppleDevice);

    // Evento de instalação em navegadores Chromium (Android / Desktop)
    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    };
  }, []);

  if (isStandalone || dismissed) {
    return null;
  }

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === "accepted") {
        setDeferredPrompt(null);
      }
    }
  };

  return (
    <div className="rounded-2xl bg-gradient-to-r from-indigo-950/80 via-slate-900 to-indigo-950/80 border border-indigo-800/60 p-4 sm:p-5 shadow-lg text-slate-200">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-indigo-600/20 text-indigo-400 border border-indigo-500/30 shrink-0">
            <Smartphone className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h4 className="text-sm font-bold text-white flex items-center gap-2">
              <span>Instalar QR MASTER no Celular</span>
              <span className="px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 text-[10px] font-semibold">
                Recomendado
              </span>
            </h4>
            <p className="text-xs text-slate-300 leading-relaxed">
              {isIos ? (
                <span>
                  No iPhone, para receber notificações da campainha com som quando a tela estiver bloqueada: toque no botão{" "}
                  <strong className="text-white inline-flex items-center gap-0.5 mx-1 font-semibold">
                    <Share2 className="w-3.5 h-3.5 inline text-indigo-400" /> Compartilhar
                  </strong>{" "}
                  do Safari e selecione{" "}
                  <strong className="text-white inline-flex items-center gap-0.5 mx-1 font-semibold">
                    <PlusSquare className="w-3.5 h-3.5 inline text-indigo-400" /> Adicionar à Tela de Início
                  </strong>
                  .
                </span>
              ) : (
                <span>
                  Instale o aplicativo direto da tela do navegador para atender visitantes instantaneamente e receber chamadas em segundo plano.
                </span>
              )}
            </p>

            {!isIos && deferredPrompt && (
              <button
                onClick={handleInstallClick}
                className="mt-2.5 px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-all inline-flex items-center gap-1.5 shadow-md shadow-indigo-600/30"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Instalar Aplicativo Agora</span>
              </button>
            )}
          </div>
        </div>

        <button
          onClick={() => setDismissed(true)}
          className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition-all"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
