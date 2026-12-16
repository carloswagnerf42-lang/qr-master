"use client";

import React, { useEffect, useState } from "react";
import { Smartphone, Download, Share2, PlusSquare, MoreVertical, CheckCircle2 } from "lucide-react";

export function PwaInstallSection() {
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as any).standalone === true;
    setInstalled(standalone);

    const existing = (window as any).__qr_master_pwa_prompt;
    if (existing) {
      setDeferredPrompt(existing);
    }

    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };

    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  const handleInstallAndroid = async () => {
    const prompt = deferredPrompt || (window as any).__qr_master_pwa_prompt;
    if (!prompt) return;
    prompt.prompt();
    const { outcome } = await prompt.userChoice;
    if (outcome === "accepted") {
      setDeferredPrompt(null);
      setInstalled(true);
    }
  };

  return (
    <section id="pwa" className="py-16 sm:py-20 px-4 sm:px-6 border-t border-slate-800/80 bg-slate-900/30">
      <div className="max-w-5xl mx-auto space-y-10">
        <div className="text-center max-w-2xl mx-auto space-y-3">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/20 text-cyan-400 text-xs font-bold uppercase">
            <Smartphone className="w-3.5 h-3.5" />
            <span>Acesso Rápido no Celular</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
            Instale o QR MASTER no celular
          </h2>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            Tenha um atalho direto na tela inicial do seu smartphone para abrir o painel em 1 toque, criar ou editar links de QR Codes dinâmicos e acompanhar seus scans em tempo real (requer conexão com a internet).
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Android */}
          <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
                  <Smartphone className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-white">Android (Google Chrome)</h3>
                  <p className="text-xs text-slate-400">Instalação direta pelo navegador</p>
                </div>
              </div>
              {installed && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-400 text-[11px] font-bold">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Instalado
                </span>
              )}
            </div>

            <ol className="space-y-2.5 text-xs text-slate-300 leading-relaxed">
              <li className="flex items-start gap-2">
                <span className="w-5 h-5 rounded-full bg-slate-800 text-cyan-400 font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                  1
                </span>
                <span>
                  Abra <strong>qrmasterdigital.com</strong> no Google Chrome do Android.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="w-5 h-5 rounded-full bg-slate-800 text-cyan-400 font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                  2
                </span>
                <span>
                  Toque no menu{" "}
                  <strong className="text-white inline-flex items-center gap-0.5">
                    <MoreVertical className="w-3.5 h-3.5 text-cyan-400" /> (três pontinhos)
                  </strong>{" "}
                  no canto superior direito.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="w-5 h-5 rounded-full bg-slate-800 text-cyan-400 font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                  3
                </span>
                <span>
                  Selecione <strong className="text-white">Instalar aplicativo</strong> ou{" "}
                  <strong className="text-white">Adicionar à tela inicial</strong> e confirme.
                </span>
              </li>
            </ol>

            {deferredPrompt && !installed && (
              <button
                type="button"
                onClick={handleInstallAndroid}
                className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-2 transition-colors min-h-[44px]"
              >
                <Download className="w-4 h-4" />
                <span>Instalar QR MASTER no Android</span>
              </button>
            )}
          </div>

          {/* iPhone (iOS) */}
          <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 flex items-center justify-center shrink-0">
                <Smartphone className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-base text-white">iPhone (Safari)</h3>
                <p className="text-xs text-slate-400">Adicionar à Tela de Início</p>
              </div>
            </div>

            <ol className="space-y-2.5 text-xs text-slate-300 leading-relaxed">
              <li className="flex items-start gap-2">
                <span className="w-5 h-5 rounded-full bg-slate-800 text-indigo-400 font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                  1
                </span>
                <span>
                  Acesse <strong>qrmasterdigital.com</strong> usando o navegador <strong>Safari</strong> no iPhone.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="w-5 h-5 rounded-full bg-slate-800 text-indigo-400 font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                  2
                </span>
                <span>
                  Toque no botão{" "}
                  <strong className="text-white inline-flex items-center gap-0.5">
                    <Share2 className="w-3.5 h-3.5 text-indigo-400" /> Compartilhar
                  </strong>{" "}
                  na barra inferior do Safari.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="w-5 h-5 rounded-full bg-slate-800 text-indigo-400 font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                  3
                </span>
                <span>
                  Role as opções e toque em{" "}
                  <strong className="text-white inline-flex items-center gap-0.5">
                    <PlusSquare className="w-3.5 h-3.5 text-indigo-400" /> Adicionar à Tela de Início
                  </strong>{" "}
                  e toque em <strong>Adicionar</strong>.
                </span>
              </li>
            </ol>
          </div>
        </div>
      </div>
    </section>
  );
}
