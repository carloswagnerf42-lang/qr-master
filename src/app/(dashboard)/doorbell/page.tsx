"use client";

import React, { useState, useEffect } from "react";
import {
  Bell,
  Plus,
  Trash2,
  Download,
  ExternalLink,
  ShieldCheck,
  Smartphone,
  Users,
  Clock,
  PhoneCall,
  PhoneMissed,
  PhoneOff,
  Settings,
  QrCode,
  Sparkles,
  Save,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Copy,
  Lock,
  ArrowRight,
} from "lucide-react";
import Link from "next/link";
import { Header } from "@/components/layout/Header";
import { QRCodeRenderer } from "@/components/qr/QRCodeRenderer";
import { useQuota } from "@/contexts/QuotaContext";
import { useToast } from "@/components/ui/Toast";
import { PwaInstallBanner } from "@/components/doorbell/PwaInstallBanner";
import { PushNotificationToggle } from "@/components/doorbell/PushNotificationToggle";
import { IncomingCallModal } from "@/components/doorbell/IncomingCallModal";
import { getAppUrl } from "@/lib/app-url";

export default function DoorbellDashboardPage() {
  const { requireCreationQuota, refreshQuota, openUpgradeModal, planName } = useQuota();
  const { success, error } = useToast();

  const [loading, setLoading] = useState(true);
  const [doorbell, setDoorbell] = useState<any>(null);
  const [planAccess, setPlanAccess] = useState<{
    allowed: boolean;
    planName: string;
    requiredPlan: string;
    reason?: string | null;
  }>({
    allowed: planName === "PRO" || planName === "BUSINESS",
    planName,
    requiredPlan: "PRO",
    reason: null,
  });
  const [incomingCall, setIncomingCall] = useState<any>(null);
  const [autoAnswerCall, setAutoAnswerCall] = useState(false);

  // Formulário de Criação / Edição
  const [formName, setFormName] = useState("Minha Residência");
  const [formEntrance, setFormEntrance] = useState("Entrada Principal");
  const [formWelcome, setFormWelcome] = useState("Toque a campainha para ser atendido por vídeo.");
  const [formIsActive, setFormIsActive] = useState(true);
  const [formQuietStart, setFormQuietStart] = useState("");
  const [formQuietEnd, setFormQuietEnd] = useState("");
  const [savingSettings, setSavingSettings] = useState(false);

  // Moradores
  const [newResidentName, setNewResidentName] = useState("");
  const [newResidentEmail, setNewResidentEmail] = useState("");
  const [addingResident, setAddingResident] = useState(false);

  useEffect(() => {
    const params = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
    const callIdFromUrl = params?.get("callId") || undefined;
    const shouldAutoAnswer = params?.get("action") === "answer";
    loadDoorbellData(callIdFromUrl, shouldAutoAnswer);

    if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
      const handleSwMessage = (event: MessageEvent) => {
        if (event.data?.type === "DOORBELL_CALL_NOTIFICATION") {
          loadDoorbellData(
            event.data.callId || undefined,
            event.data.action === "answer"
          );
        }
      };
      navigator.serviceWorker.addEventListener("message", handleSwMessage);
      return () => {
        navigator.serviceWorker.removeEventListener("message", handleSwMessage);
      };
    }
  }, []);

  // Polling para detecção de chamada recebida enquanto o painel estiver aberto
  useEffect(() => {
    if (!doorbell?.id) return;

    const interval = setInterval(async () => {
      try {
        const res = await fetch("/api/doorbell");
        if (res.ok) {
          const data = await res.json();
          if (data.doorbell) {
            setDoorbell(data.doorbell);
            // Verifica se há alguma chamada RINGING recente (últimos 45s)
            const active = data.doorbell.calls?.find(
              (c: any) =>
                c.status === "RINGING" &&
                Date.now() - new Date(c.startedAt).getTime() < 45000
            );
            if (active && (!incomingCall || incomingCall.id !== active.id)) {
              setIncomingCall(active);
            }
          }
        }
      } catch {}
    }, 3000);

    return () => clearInterval(interval);
  }, [doorbell?.id, incomingCall]);

  async function loadDoorbellData(targetCallId?: string, shouldAutoAnswer = false) {
    try {
      const res = await fetch("/api/doorbell");
      if (res.ok) {
        const data = await res.json();
        if (data.planAccess) {
          setPlanAccess(data.planAccess);
        }
        if (data.doorbell) {
          setDoorbell(data.doorbell);
          setFormName(data.doorbell.name || "");
          setFormEntrance(data.doorbell.entrance || "");
          setFormWelcome(data.doorbell.welcomeMessage || "");
          setFormIsActive(data.doorbell.isActive ?? true);
          setFormQuietStart(data.doorbell.quietHoursStart || "");
          setFormQuietEnd(data.doorbell.quietHoursEnd || "");

          if (targetCallId) {
            const matchedCall = data.doorbell.calls?.find(
              (c: any) => c.id === targetCallId && c.status === "RINGING"
            );
            if (matchedCall) {
              setAutoAnswerCall(shouldAutoAnswer);
              setIncomingCall(matchedCall);
            }
            if (typeof window !== "undefined" && window.location.search.includes("callId=")) {
              window.history.replaceState({}, "", "/doorbell");
            }
          } else {
            const active = data.doorbell.calls?.find(
              (c: any) =>
                c.status === "RINGING" &&
                Date.now() - new Date(c.startedAt).getTime() < 45000
            );
            if (active && !incomingCall) {
              setAutoAnswerCall(false);
              setIncomingCall(active);
            }
          }
        }
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }

  // Criação da Campainha (Exclusiva PRO/BUSINESS; consome 1 criação da cota do plano)
  async function handleCreateDoorbell() {
    if (!planAccess.allowed) {
      openUpgradeModal("SMART_DOORBELL");
      return;
    }
    if (!requireCreationQuota()) return;

    try {
      setSavingSettings(true);
      const res = await fetch("/api/doorbell", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: formName,
          entrance: formEntrance,
          welcomeMessage: formWelcome,
          quietHoursStart: formQuietStart || null,
          quietHoursEnd: formQuietEnd || null,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        if (data.code === "UPGRADE_REQUIRED") {
          openUpgradeModal("SMART_DOORBELL");
          return;
        }
        throw new Error(data.error || "Erro ao criar campainha.");
      }

      success("Campainha Inteligente criada com sucesso!");
      setDoorbell(data.doorbell);
      refreshQuota();
    } catch (err: any) {
      error(err.message || "Erro ao criar campainha.");
    } finally {
      setSavingSettings(false);
    }
  }

  // Atualização de Configurações (0 cota consumida)
  async function handleUpdateSettings() {
    if (!doorbell) return;

    try {
      setSavingSettings(true);
      const res = await fetch("/api/doorbell", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: doorbell.id,
          name: formName,
          entrance: formEntrance,
          welcomeMessage: formWelcome,
          isActive: formIsActive,
          quietHoursStart: formQuietStart || null,
          quietHoursEnd: formQuietEnd || null,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Erro ao atualizar configurações.");
      }

      success("Configurações atualizadas com sucesso!");
      loadDoorbellData();
    } catch (err: any) {
      error(err.message || "Erro ao atualizar.");
    } finally {
      setSavingSettings(false);
    }
  }

  // Adicionar Morador (0 cota consumida)
  async function handleAddResident() {
    if (!doorbell || !newResidentName || !newResidentEmail) return;

    try {
      setAddingResident(true);
      const res = await fetch("/api/doorbell/residents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newResidentName,
          email: newResidentEmail,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Erro ao cadastrar morador.");
      }

      success("Morador cadastrado com sucesso!");
      setNewResidentName("");
      setNewResidentEmail("");
      loadDoorbellData();
    } catch (err: any) {
      error(err.message || "Erro ao adicionar morador.");
    } finally {
      setAddingResident(false);
    }
  }

  // Remover Morador
  async function handleDeleteResident(residentId: string) {
    if (!confirm("Deseja realmente remover este morador da campainha?")) return;

    try {
      const res = await fetch(`/api/doorbell/residents?id=${residentId}`, {
        method: "DELETE",
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Erro ao remover morador.");
      }

      success("Morador removido.");
      loadDoorbellData();
    } catch (err: any) {
      error(err.message || "Erro ao remover.");
    }
  }

  const appUrl = typeof window !== "undefined" ? window.location.origin : "";
  const publicDoorbellUrl = doorbell ? `${appUrl}/doorbell/${doorbell.slug}` : "";

  return (
    <div>
      <Header
        title="Minha Campainha Inteligente"
        subtitle="Receba visitantes por videochamada diretamente no seu celular sem precisar de interfone ou fiação"
      />

      {/* Modal de Chamada Recebida */}
      {incomingCall && doorbell && (
        <IncomingCallModal
          callId={incomingCall.id}
          doorbellName={doorbell.name}
          entrance={doorbell.entrance}
          autoAnswer={autoAnswerCall}
          onClose={() => {
            setIncomingCall(null);
            setAutoAnswerCall(false);
            loadDoorbellData();
          }}
        />
      )}

      <div className="p-4 sm:p-8 max-w-7xl mx-auto space-y-6">
        {loading ? (
          <div className="py-20 text-center text-sm text-slate-400 flex items-center justify-center gap-2">
            <Loader2 className="w-5 h-5 animate-spin text-indigo-500" />
            <span>Carregando sua campainha...</span>
          </div>
        ) : !doorbell && !planAccess.allowed ? (
          /* Gate Comercial: Plano FREE não pode criar Campainha Inteligente */
          <div className="max-w-2xl mx-auto rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 sm:p-10 shadow-xl space-y-6 text-center">
            <div className="w-16 h-16 rounded-3xl bg-indigo-600/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 flex items-center justify-center mx-auto shadow-inner">
              <Lock className="w-8 h-8" />
            </div>

            <div className="space-y-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-indigo-600 dark:text-indigo-300 text-[11px] font-extrabold uppercase tracking-wider">
                <Sparkles className="w-3.5 h-3.5" />
                Recurso Exclusivo PRO & BUSINESS
              </span>
              <h2 className="text-2xl font-bold text-slate-900 dark:text-white">
                Campainha Inteligente com Vídeo e Push
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-lg mx-auto leading-relaxed">
                A Campainha Inteligente por QR Code está disponível exclusivamente nos planos pagos <strong>PRO</strong> e <strong>BUSINESS</strong>. Seu plano atual (<strong>{planAccess.planName}</strong>) continua com 1 QR dinâmico comum + 5 QR Codes estáticos ativos.
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-left space-y-2 text-xs text-slate-600 dark:text-slate-300">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>Chamadas em áudio e vídeo direto do celular do visitante</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>Notificações Push para múltiplos moradores sem custo adicional</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>Horário de silêncio, anti-trote e histórico completo de chamadas</span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
              <Link
                href="/settings?tab=plan"
                className="w-full sm:w-auto py-3.5 px-6 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-sm shadow-lg shadow-indigo-600/30 transition-all flex items-center justify-center gap-2"
              >
                <Sparkles className="w-4 h-4" />
                <span>Fazer Upgrade para PRO ou BUSINESS</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <button
                type="button"
                onClick={() => openUpgradeModal("SMART_DOORBELL")}
                className="w-full sm:w-auto py-3 px-5 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold transition-colors"
              >
                Ver detalhes dos planos
              </button>
            </div>
          </div>
        ) : !doorbell ? (
          /* Tela de Primeiro Acesso: Criar Campainha (PRO / BUSINESS) */
          <div className="max-w-2xl mx-auto rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 sm:p-10 shadow-xl space-y-6">
            <div className="text-center space-y-3">
              <div className="w-16 h-16 rounded-3xl bg-indigo-600/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 flex items-center justify-center mx-auto shadow-inner">
                <Bell className="w-8 h-8" />
              </div>
              <h2 className="text-2xl font-bold text-slate-900 dark:text-white">
                Ative sua Campainha Inteligente
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Transforme qualquer entrada em um interfone digital com vídeo. Cole o QR Code no seu portão e atenda visitantes pelo celular.
              </p>
            </div>

            <div className="space-y-4 pt-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Nome da Residência ou Empresa
                </label>
                <input
                  type="text"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="Ex: Residencial Jardins ou Minha Casa"
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Identificação da Entrada
                </label>
                <input
                  type="text"
                  value={formEntrance}
                  onChange={(e) => setFormEntrance(e.target.value)}
                  placeholder="Ex: Portão Social, Recepção, Bloco B"
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Mensagem de Boas-Vindas ao Visitante
                </label>
                <input
                  type="text"
                  value={formWelcome}
                  onChange={(e) => setFormWelcome(e.target.value)}
                  placeholder="Ex: Toque a campainha para ser atendido por vídeo no celular do morador."
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                />
              </div>

              <div className="p-4 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/40 text-xs text-indigo-700 dark:text-indigo-300">
                <span className="font-bold">Plano PRO &amp; BUSINESS:</span> Criar a campainha consome 1 criação da cota mensal do seu plano pago (até 15/mês no PRO ou ilimitado no BUSINESS). O cadastro de moradores e chamadas não consomem novas cotas.
              </div>

              <button
                onClick={handleCreateDoorbell}
                disabled={savingSettings}
                className="w-full py-3.5 px-6 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-sm shadow-lg shadow-indigo-600/30 transition-all flex items-center justify-center gap-2"
              >
                {savingSettings ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                <span>Gerar Campainha Inteligente</span>
              </button>
            </div>
          </div>
        ) : (
          /* Painel de Gestão da Campainha Ativa (ou Pausada por Downgrade/Vencimento) */
          <div className="space-y-6">
            {!planAccess.allowed && (
              <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/60 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0 mt-0.5">
                    <AlertTriangle className="w-5 h-5" />
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300">
                        Chamadas Pausadas • Plano {planAccess.planName}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Campainha bloqueada para novas chamadas públicas
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      A Campainha Inteligente é exclusiva dos planos pagos <strong>PRO</strong> e <strong>BUSINESS</strong>. Suas configurações, QR Code da entrada, moradores e histórico foram preservados sem exclusão. Ao renovar ou assinar PRO/BUSINESS, as chamadas voltam a funcionar automaticamente sem precisar recriar.
                    </p>
                  </div>
                </div>
                <Link
                  href="/settings?tab=plan"
                  className="shrink-0 py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow-md shadow-indigo-600/20 transition-all flex items-center justify-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Reativar no PRO / BUSINESS</span>
                </Link>
              </div>
            )}

            {/* Banner PWA para Dispositivos Móveis / iPhone */}
            <PwaInstallBanner />

            {/* Toggle de Subscrição Web Push */}
            <PushNotificationToggle />

            {/* Grid Principal: QR Code Impressão + Configurações */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Card 1: QR Code para Impressão */}
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 flex flex-col justify-between space-y-4">
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                      QR Code da Entrada
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        doorbell.isActive && planAccess.allowed
                          ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                          : "bg-amber-500/10 text-amber-600 dark:text-amber-400"
                      }`}
                    >
                      {!planAccess.allowed
                        ? "Pausada (PRO/BUSINESS)"
                        : doorbell.isActive
                          ? "Operacional"
                          : "Pausada"}
                    </span>
                  </div>

                  <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                    {doorbell.name}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {doorbell.entrance}
                  </p>

                  <div className="py-6 flex justify-center">
                    <div className="p-4 rounded-2xl bg-white border border-slate-200 dark:border-slate-700 shadow-md">
                      <QRCodeRenderer
                        value={doorbell.qrCode?.destination || publicDoorbellUrl}
                        size={180}
                        styleConfig={JSON.parse(doorbell.qrCode?.styleConfig || "{}")}
                      />
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-center">
                    <span className="text-[11px] text-slate-400 font-mono select-all truncate block">
                      {publicDoorbellUrl}
                    </span>
                  </div>
                </div>

                <div className="space-y-2 pt-2">
                  <a
                    href={publicDoorbellUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="w-full py-2.5 px-4 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold transition-all flex items-center justify-center gap-2"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Testar Tela do Visitante</span>
                  </a>
                </div>
              </div>

              {/* Card 2: Configurações Gerais da Campainha */}
              <div className="lg:col-span-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5">
                <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800/80 pb-4">
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      Configurações Operacionais
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Horários de funcionamento e mensagem personalizada
                    </p>
                  </div>

                  {/* Interruptor Ativar/Desativar */}
                  <label className="flex items-center gap-2 cursor-pointer">
                    <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      {formIsActive ? "Campainha Ativa" : "Desativada"}
                    </span>
                    <input
                      type="checkbox"
                      checked={formIsActive}
                      onChange={(e) => setFormIsActive(e.target.checked)}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-slate-200 dark:bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500 relative"></div>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Nome da Campainha
                    </label>
                    <input
                      type="text"
                      value={formName}
                      onChange={(e) => setFormName(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white text-xs outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Nome da Entrada
                    </label>
                    <input
                      type="text"
                      value={formEntrance}
                      onChange={(e) => setFormEntrance(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white text-xs outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Mensagem de Recepção
                  </label>
                  <input
                    type="text"
                    value={formWelcome}
                    onChange={(e) => setFormWelcome(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white text-xs outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80">
                  <h4 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5 mb-2">
                    <Clock className="w-3.5 h-3.5 text-indigo-500" />
                    <span>Horário de Silêncio (Não perturbe)</span>
                  </h4>
                  <div className="grid grid-cols-2 gap-4 max-w-sm">
                    <div>
                      <span className="text-[10px] text-slate-400 block mb-1">Início (HH:mm)</span>
                      <input
                        type="time"
                        value={formQuietStart}
                        onChange={(e) => setFormQuietStart(e.target.value)}
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white text-xs outline-none"
                      />
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block mb-1">Fim (HH:mm)</span>
                      <input
                        type="time"
                        value={formQuietEnd}
                        onChange={(e) => setFormQuietEnd(e.target.value)}
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white text-xs outline-none"
                      />
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1.5">
                    Durante este período, visitantes verão aviso de silêncio e a campainha não tocará nos seus aparelhos.
                  </p>
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    onClick={handleUpdateSettings}
                    disabled={savingSettings}
                    className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-all flex items-center gap-2 shadow-md shadow-indigo-600/20"
                  >
                    {savingSettings ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                    <span>Salvar Alterações</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Seção 2: Moradores Cadastrados */}
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800/80 pb-3">
                <div className="flex items-center gap-2">
                  <Users className="w-5 h-5 text-indigo-500" />
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Moradores Autorizados
                  </h3>
                </div>
                <span className="text-xs text-slate-400">
                  {doorbell.residents?.length || 0} cadastrado(s)
                </span>
              </div>

              {/* Tabela de Moradores */}
              <div className="divide-y divide-slate-100 dark:divide-slate-800/60">
                {doorbell.residents?.map((res: any) => (
                  <div key={res.id} className="py-3 flex items-center justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-slate-900 dark:text-white">
                          {res.name}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 text-[10px] font-bold">
                          {res.role === "OWNER" ? "Proprietário" : "Morador"}
                        </span>
                      </div>
                      <span className="text-[11px] text-slate-400 block mt-0.5">
                        {res.email} &bull; {res.devices?.length || 0} aparelho(s) registrado(s)
                      </span>
                    </div>

                    {res.role !== "OWNER" && (
                      <button
                        onClick={() => handleDeleteResident(res.id)}
                        className="text-slate-400 hover:text-red-500 p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-all"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              {/* Formulário de Adicionar Morador (0 Cota Consumida) */}
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80">
                <h4 className="text-xs font-bold text-slate-900 dark:text-white mb-2">
                  Cadastrar Novo Morador (Sem custo de cota)
                </h4>
                <div className="flex flex-col sm:flex-row gap-3">
                  <input
                    type="text"
                    placeholder="Nome do morador"
                    value={newResidentName}
                    onChange={(e) => setNewResidentName(e.target.value)}
                    className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white text-xs outline-none focus:ring-2 focus:ring-indigo-500 flex-1"
                  />
                  <input
                    type="email"
                    placeholder="E-mail"
                    value={newResidentEmail}
                    onChange={(e) => setNewResidentEmail(e.target.value)}
                    className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white text-xs outline-none focus:ring-2 focus:ring-indigo-500 flex-1"
                  />
                  <button
                    onClick={handleAddResident}
                    disabled={addingResident || !newResidentName || !newResidentEmail}
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-all shrink-0 flex items-center justify-center gap-1.5 shadow-md shadow-indigo-600/20 disabled:opacity-50"
                  >
                    {addingResident ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                    <span>Adicionar Morador</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Seção 3: Histórico de Chamadas */}
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800/80 pb-3">
                <div className="flex items-center gap-2">
                  <PhoneCall className="w-5 h-5 text-indigo-500" />
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Histórico Recente de Chamadas
                  </h3>
                </div>
                <span className="text-xs text-slate-400">
                  {doorbell.calls?.length || 0} registro(s)
                </span>
              </div>

              {!doorbell.calls || doorbell.calls.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  Nenhuma chamada registrada até o momento.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-400">
                        <th className="py-2.5 font-semibold">Status</th>
                        <th className="py-2.5 font-semibold">Data & Hora</th>
                        <th className="py-2.5 font-semibold">Atendido Por</th>
                        <th className="py-2.5 font-semibold">Duração</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                      {doorbell.calls.map((call: any) => (
                        <tr key={call.id}>
                          <td className="py-3">
                            {call.status === "ANSWERED" ||
                            (call.status === "ENDED" && (call.answeredAt || call.answeredBy || call.durationSeconds > 0)) ? (
                              <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold inline-flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3" />
                                <span>Atendida</span>
                              </span>
                            ) : call.status === "MISSED" ? (
                              <span className="px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 text-[10px] font-bold inline-flex items-center gap-1">
                                <PhoneMissed className="w-3 h-3" />
                                <span>Perdida</span>
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full bg-red-500/10 text-red-600 dark:text-red-400 text-[10px] font-bold inline-flex items-center gap-1">
                                <PhoneOff className="w-3 h-3" />
                                <span>Recusada</span>
                              </span>
                            )}
                          </td>
                          <td className="py-3 text-slate-600 dark:text-slate-300">
                            {new Date(call.createdAt).toLocaleString("pt-BR")}
                          </td>
                          <td className="py-3 text-slate-600 dark:text-slate-300">
                            {call.answeredBy?.name || "—"}
                          </td>
                          <td className="py-3 text-slate-500 font-mono">
                            {call.durationSeconds ? `${call.durationSeconds}s` : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
