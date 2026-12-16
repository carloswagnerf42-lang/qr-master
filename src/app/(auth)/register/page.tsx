"use client";

import React, { useState, useEffect, useRef, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Lock,
  Mail,
  User,
  Building,
  ArrowRight,
  Sparkles,
  CheckCircle2,
  Phone,
  ShieldCheck,
} from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { GoogleSignInButton } from "@/components/auth/GoogleSignInButton";
import { LinkGoogleAccountModal } from "@/components/auth/LinkGoogleAccountModal";
import { trackSignUp, trackSignUpStart, trackPlanSelect } from "@/lib/analytics";
import {
  BillingCycleCode,
  PlanCode,
  getPostAuthDestination,
  getSelectedPlanSummary,
  parseBillingCycle,
  parsePlanCode,
  readBillingCyclePreference,
  readPendingPlanSelection,
  saveBillingCyclePreference,
  savePendingPlanSelection,
} from "@/lib/plan-catalog";
import { captureUtmParamsFromUrl, clearStoredUtmParams, getStoredUtmParams } from "@/lib/utm";

function RegisterForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const toast = useToast();

  const urlPlanRaw = searchParams.get("plan");
  const urlCycleRaw = searchParams.get("cycle");

  const [selectedPlan, setSelectedPlan] = useState<PlanCode>(() =>
    urlPlanRaw ? parsePlanCode(urlPlanRaw) : "FREE"
  );
  const [selectedCycle, setSelectedCycle] = useState<BillingCycleCode>(() =>
    urlCycleRaw ? parseBillingCycle(urlCycleRaw) : "month"
  );
  const [showPlanSwitcher, setShowPlanSwitcher] = useState(false);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState("");
  const [phone, setPhone] = useState("");
  const [whatsappConsent, setWhatsappConsent] = useState(false);
  const [whatsappRemindersEnabled, setWhatsappRemindersEnabled] = useState(false);
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [alreadyLoggedRedirecting, setAlreadyLoggedRedirecting] = useState(false);

  const signUpStartTrackedRef = useRef(false);

  const [linkingModal, setLinkingModal] = useState<{
    isOpen: boolean;
    email: string;
    credential: string;
  }>({
    isOpen: false,
    email: "",
    credential: "",
  });

  // Sincroniza URL, sessionStorage e UTMs na entrada e ao voltar/recarregar
  useEffect(() => {
    captureUtmParamsFromUrl();

    if (urlPlanRaw) {
      const nextPlan = parsePlanCode(urlPlanRaw);
      const nextCycle = urlCycleRaw
        ? parseBillingCycle(urlCycleRaw)
        : readBillingCyclePreference() || "month";
      setSelectedPlan(nextPlan);
      setSelectedCycle(nextPlan === "FREE" ? "month" : nextCycle);
      savePendingPlanSelection(nextPlan, nextPlan === "FREE" ? "month" : nextCycle);
      return;
    }

    const stored = readPendingPlanSelection();
    if (stored) {
      setSelectedPlan(stored.plan);
      setSelectedCycle(stored.plan === "FREE" ? "month" : stored.cycle);
      return;
    }

    const cyclePref = readBillingCyclePreference();
    if (cyclePref) {
      setSelectedCycle(cyclePref);
    }
  }, [urlPlanRaw, urlCycleRaw]);

  const planSummary = getSelectedPlanSummary(selectedPlan, selectedCycle);
  const postAuthDestination = getPostAuthDestination(selectedPlan, selectedCycle);

  // Consulta capacidades públicas (ex: se lembretes automáticos via WhatsApp estão habilitados)
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch("/api/plans", { cache: "no-store" });
        if (!active || !res.ok) return;
        const data = await res.json();
        if (active && data?.capabilities) {
          setWhatsappRemindersEnabled(Boolean(data.capabilities.whatsappRemindersEnabled));
        }
      } catch {}
    })();
    return () => {
      active = false;
    };
  }, []);

  // Se já estiver autenticado, pula o cadastro e leva direto para o checkout ou dashboard
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch("/api/auth/me", { cache: "no-store" });
        if (!active || !res.ok) return;
        const data = await res.json();
        if (active && data?.authenticated) {
          setAlreadyLoggedRedirecting(true);
          router.replace(postAuthDestination);
        }
      } catch {}
    })();
    return () => {
      active = false;
    };
  }, [postAuthDestination, router]);

  const updateSelection = (plan: PlanCode, cycle: BillingCycleCode) => {
    const normalizedCycle: BillingCycleCode = plan === "FREE" ? "month" : cycle;
    setSelectedPlan(plan);
    setSelectedCycle(normalizedCycle);
    savePendingPlanSelection(plan, normalizedCycle);
    saveBillingCyclePreference(normalizedCycle);

    trackPlanSelect({
      plan_tier: plan.toLowerCase() as "free" | "pro" | "business",
      billing_cycle: normalizedCycle === "year" ? "annual" : "monthly",
      source: "register_switcher",
    });

    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("plan", plan);
      url.searchParams.set("cycle", normalizedCycle);
      window.history.replaceState({}, "", url.pathname + url.search);
    }
  };

  const ensureSignUpStarted = (method: "email" | "google" = "email") => {
    if (signUpStartTrackedRef.current) return;
    signUpStartTrackedRef.current = true;
    trackSignUpStart({
      plan_tier: selectedPlan.toLowerCase() as "free" | "pro" | "business",
      billing_cycle: selectedCycle === "year" ? "annual" : "monthly",
      method,
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    ensureSignUpStarted("email");
    setLoading(true);

    try {
      const utm = getStoredUtmParams();
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          company,
          phone: phone.trim() || undefined,
          whatsappConsent: whatsappRemindersEnabled && phone.trim() ? whatsappConsent : false,
          password,
          utm,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        toast.error("Erro no cadastro", data.error || "Tente novamente.");
        setLoading(false);
        return;
      }

      clearStoredUtmParams();
      trackSignUp({ method: "email" });

      if (planSummary.isPaid) {
        toast.success("Conta criada!", "Abrindo o checkout do seu plano...");
      } else {
        toast.success("Conta criada com sucesso!", "Redirecionando para o seu dashboard...");
      }

      router.push(postAuthDestination);
      router.refresh();
    } catch {
      toast.error("Erro de conexão", "Não foi possível conectar ao servidor.");
      setLoading(false);
    }
  };

  const loginHref = `/login?plan=${encodeURIComponent(selectedPlan)}&cycle=${encodeURIComponent(
    selectedCycle
  )}`;

  return (
    <div className="min-h-screen flex items-center justify-center p-4 sm:p-6 bg-[#050A16] text-slate-100 relative overflow-hidden">
      <div className="absolute top-0 right-0 -mr-20 -mt-20 w-96 h-96 rounded-full bg-[#006CFF]/15 blur-3xl pointer-events-none" />
      <div className="absolute bottom-0 left-0 -ml-20 -mb-20 w-96 h-96 rounded-full bg-[#00E0FF]/10 blur-3xl pointer-events-none" />

      <div className="w-full max-w-md space-y-5 bg-slate-900/90 backdrop-blur-xl p-5 sm:p-8 rounded-2xl border border-slate-800 shadow-2xl relative z-10">
        <div className="text-center">
          <div className="flex justify-center mb-3">
            <Link href="/" aria-label="Voltar para página inicial do QR MASTER">
              <BrandLogo variant="horizontal" theme="dark" size="md" withSlogan={true} />
            </Link>
          </div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-400/20 text-cyan-300 text-[10px] font-bold tracking-wider uppercase mb-2">
            <Sparkles className="w-3 h-3 text-cyan-400" />
            <span>CONECTA O SEU MUNDO</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-white font-brand">
            {planSummary.headline}
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            {planSummary.isPaid
              ? "Finalize seu cadastro rápido para liberar o pagamento no Mercado Pago."
              : "Comece a gerar e rastrear seus QR Codes em segundos."}
          </p>
        </div>

        {/* Resumo do Plano & Ciclo Selecionado */}
        <div className="rounded-xl border border-cyan-500/30 bg-slate-950/70 p-3.5 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2 text-left">
              <CheckCircle2 className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-bold text-white">
                  {planSummary.plan} {planSummary.isPaid ? (planSummary.cycle === "year" ? "Anual" : "Mensal") : ""} • {planSummary.priceDisplay}
                  <span className="font-normal text-slate-400">
                    {planSummary.isPaid ? planSummary.periodDisplay : ""}
                  </span>
                </p>
                <p className="text-[11px] text-slate-300 leading-relaxed mt-0.5">
                  {planSummary.summary}
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-800/80">
            <button
              type="button"
              onClick={() => setShowPlanSwitcher((prev) => !prev)}
              className="min-h-[36px] px-2.5 py-1 rounded-lg bg-slate-800/80 hover:bg-slate-800 text-[11px] font-semibold text-cyan-300 transition-colors"
            >
              {showPlanSwitcher ? "Fechar opções" : "Trocar de plano"}
            </button>
            <Link
              href={`/#pricing?cycle=${selectedCycle}`}
              className="text-[11px] text-slate-400 hover:text-cyan-300 underline"
            >
              Comparar planos
            </Link>
          </div>

          {showPlanSwitcher && (
            <div className="pt-2 space-y-2.5 border-t border-slate-800/80">
              <div className="grid grid-cols-3 gap-1.5">
                {(["FREE", "PRO", "BUSINESS"] as PlanCode[]).map((planOption) => (
                  <button
                    key={planOption}
                    type="button"
                    onClick={() => updateSelection(planOption, selectedCycle)}
                    className={`min-h-[40px] px-2 py-1.5 rounded-lg text-[11px] font-bold border transition-all ${
                      selectedPlan === planOption
                        ? "bg-[#0084FF] border-[#0084FF] text-white"
                        : "bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500"
                    }`}
                  >
                    {planOption}
                  </button>
                ))}
              </div>
              {selectedPlan !== "FREE" && (
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => updateSelection(selectedPlan, "month")}
                    className={`min-h-[40px] px-2 py-1.5 rounded-lg text-[11px] font-semibold border transition-all ${
                      selectedCycle === "month"
                        ? "bg-cyan-500/20 border-cyan-400 text-cyan-200"
                        : "bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    Mensal ({selectedPlan === "PRO" ? "R$ 19,90" : "R$ 29,90"})
                  </button>
                  <button
                    type="button"
                    onClick={() => updateSelection(selectedPlan, "year")}
                    className={`min-h-[40px] px-2 py-1.5 rounded-lg text-[11px] font-semibold border transition-all ${
                      selectedCycle === "year"
                        ? "bg-cyan-500/20 border-cyan-400 text-cyan-200"
                        : "bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    Anual ({selectedPlan === "PRO" ? "R$ 99/ano" : "R$ 199/ano"})
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {alreadyLoggedRedirecting && (
          <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3 py-2.5 text-xs text-emerald-300 text-center">
            Você já está logado. Redirecionando para continuar...
          </div>
        )}

        {/* Botão de Cadastro com Google */}
        <div className="space-y-3.5" onClick={() => ensureSignUpStarted("google")}>
          <GoogleSignInButton
            text="signup_with"
            disabled={loading || alreadyLoggedRedirecting}
            nextPath={postAuthDestination}
          />

          <div className="relative flex items-center justify-center">
            <div className="w-full border-t border-slate-800" />
            <span className="absolute px-3 bg-[#0c1427] text-[10px] uppercase tracking-wider font-semibold text-slate-500">
              ou cadastre-se com seu e-mail
            </span>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              Nome Completo
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                <User className="w-4 h-4" />
              </div>
              <input
                type="text"
                required
                value={name}
                onFocus={() => ensureSignUpStarted("email")}
                onChange={(e) => setName(e.target.value)}
                className="w-full min-h-[44px] pl-10 pr-4 py-2.5 rounded-xl border border-slate-700 bg-slate-800 text-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0084FF] transition-colors"
                placeholder="Ex: Carlos Silva"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              E-mail Comercial
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                <Mail className="w-4 h-4" />
              </div>
              <input
                type="email"
                required
                value={email}
                onFocus={() => ensureSignUpStarted("email")}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full min-h-[44px] pl-10 pr-4 py-2.5 rounded-xl border border-slate-700 bg-slate-800 text-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0084FF] transition-colors"
                placeholder="carlos@empresa.com"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Empresa / Projeto (Opcional)
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                  <Building className="w-4 h-4" />
                </div>
                <input
                  type="text"
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  className="w-full min-h-[44px] pl-10 pr-3 py-2.5 rounded-xl border border-slate-700 bg-slate-800 text-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0084FF] transition-colors"
                  placeholder="Nome da empresa"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                WhatsApp (Opcional)
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                  <Phone className="w-4 h-4" />
                </div>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full min-h-[44px] pl-10 pr-3 py-2.5 rounded-xl border border-slate-700 bg-slate-800 text-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0084FF] transition-colors"
                  placeholder="(31) 99999-9999"
                />
              </div>
            </div>
          </div>

          {whatsappRemindersEnabled && phone.trim().length > 0 && (
            <label className="flex items-start gap-2.5 rounded-xl border border-slate-800 bg-slate-950/60 p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={whatsappConsent}
                onChange={(e) => setWhatsappConsent(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-600 bg-slate-800 text-[#0084FF] focus:ring-[#0084FF]"
              />
              <span className="text-[11px] text-slate-300 leading-relaxed">
                Autorizo receber avisos de vencimento do plano pelo WhatsApp (opcional, sem renovação automática).
              </span>
            </label>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              Senha (mínimo 6 caracteres)
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                <Lock className="w-4 h-4" />
              </div>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full min-h-[44px] pl-10 pr-4 py-2.5 rounded-xl border border-slate-700 bg-slate-800 text-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0084FF] transition-colors"
                placeholder="••••••••"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading || alreadyLoggedRedirecting}
            className="w-full min-h-[48px] py-3 px-4 rounded-xl bg-gradient-to-r from-[#006CFF] to-[#0084FF] hover:from-[#006CFF] hover:to-[#00E0FF] text-white font-bold text-sm shadow-md shadow-blue-500/25 flex items-center justify-center gap-2 transition-all active:scale-[0.99] disabled:opacity-50 mt-2"
          >
            {loading ? (
              <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            ) : (
              <>
                <span>{planSummary.ctaLabel}</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>

          <p className="text-[11px] text-slate-400 text-center leading-relaxed flex items-center justify-center gap-1.5 pt-1">
            <ShieldCheck className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span>
              Ao criar sua conta, você concorda com os{" "}
              <Link href="/terms" className="text-cyan-400 hover:underline">
                Termos de Uso
              </Link>{" "}
              e a{" "}
              <Link href="/privacy" className="text-cyan-400 hover:underline">
                Política de Privacidade
              </Link>
              .
            </span>
          </p>
        </form>

        <div className="text-center pt-2 border-t border-slate-800 text-xs text-slate-400">
          Já possui uma conta?{" "}
          <Link href={loginHref} className="font-semibold text-cyan-400 hover:text-cyan-300 hover:underline">
            Fazer login
          </Link>
        </div>
      </div>

      {/* Modal de confirmação para vincular Google a conta existente (Cenário C) */}
      <LinkGoogleAccountModal
        isOpen={linkingModal.isOpen}
        email={linkingModal.email}
        credential={linkingModal.credential}
        onClose={() => setLinkingModal((prev) => ({ ...prev, isOpen: false }))}
        onSuccess={() => {
          setLinkingModal((prev) => ({ ...prev, isOpen: false }));
          router.push(postAuthDestination);
          router.refresh();
        }}
      />
    </div>
  );
}

export default function RegisterPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#050A16] flex items-center justify-center text-xs text-slate-400">
          Carregando cadastro...
        </div>
      }
    >
      <RegisterForm />
    </Suspense>
  );
}
