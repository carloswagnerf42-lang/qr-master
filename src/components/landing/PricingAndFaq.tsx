"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import {
  Check,
  X,
  Sparkles,
  ArrowRight,
  HelpCircle,
  ChevronDown,
  MessageCircle,
  ShieldCheck,
  CreditCard,
  Clock,
} from "lucide-react";
import { calculateAnnualDiscountPercent } from "@/lib/permissions";
import {
  BillingCycleCode,
  PlanCode,
  readBillingCyclePreference,
  saveBillingCyclePreference,
  savePendingPlanSelection,
} from "@/lib/plan-catalog";
import {
  trackBillingCycleToggle,
  trackPlanSelect,
  trackPricingView,
} from "@/lib/analytics";

export function PricingAndFaq() {
  const [billingCycle, setBillingCycle] = useState<BillingCycleCode>("month");
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(null);
  const pricingRef = useRef<HTMLElement | null>(null);
  const pricingTrackedRef = useRef(false);

  const proDiscount = calculateAnnualDiscountPercent(19.9, 99.0);
  const bizDiscount = calculateAnnualDiscountPercent(29.9, 199.0);
  const maxDiscount = Math.max(proDiscount, bizDiscount);

  // Restaura preferência mensal/anual ao navegar de volta da tela de cadastro
  useEffect(() => {
    try {
      const searchParams = new URLSearchParams(window.location.search);
      const urlCycle = searchParams.get("cycle");
      if (urlCycle === "year" || urlCycle === "annual") {
        setBillingCycle("year");
        saveBillingCyclePreference("year");
        return;
      }
      if (urlCycle === "month" || urlCycle === "monthly") {
        setBillingCycle("month");
        saveBillingCyclePreference("month");
        return;
      }
      const saved = readBillingCyclePreference();
      if (saved === "year" || saved === "month") {
        setBillingCycle(saved);
      }
    } catch {}
  }, []);

  // Medição de visualização da seção de planos
  useEffect(() => {
    const el = pricingRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting) && !pricingTrackedRef.current) {
          pricingTrackedRef.current = true;
          trackPricingView();
        }
      },
      { threshold: 0.2 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const handleCycleChange = (nextCycle: BillingCycleCode) => {
    setBillingCycle(nextCycle);
    saveBillingCyclePreference(nextCycle);
    trackBillingCycleToggle(nextCycle === "year" ? "annual" : "monthly");
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("qrmaster:engagement"));
    }
  };

  const handleSelectPlan = (plan: PlanCode, cycle: BillingCycleCode) => {
    savePendingPlanSelection(plan, cycle);
    saveBillingCyclePreference(cycle);
    trackPlanSelect({
      plan_tier: plan.toLowerCase() as "free" | "pro" | "business",
      billing_cycle: cycle === "year" ? "annual" : "monthly",
      source: "landing_pricing",
    });
  };

  const toggleFaq = (index: number) => {
    setOpenFaqIndex((prev) => (prev === index ? null : index));
  };

  const comparisonRows = [
    {
      label: "QR Codes inclusos",
      free: "1 dinâmico + 5 estáticos ativos",
      pro: "Até 15 novos QR Codes/mês",
      business: "Criação ilimitada",
    },
    {
      label: "Scans (leituras)",
      free: "✓ Ilimitados",
      pro: "✓ Ilimitados",
      business: "✓ Ilimitados",
    },
    {
      label: "QR Code Dinâmico (link editável)",
      free: "✓ 1 gratuito",
      pro: "✓ Sim (até 15/mês)",
      business: "✓ Ilimitado",
    },
    {
      label: "Métricas & Analytics",
      free: "Básico (scans e horários)",
      pro: "✓ Completo",
      business: "✓ Completo",
    },
    {
      label: "Módulo de Campanhas",
      free: "—",
      pro: "✓ Sim",
      business: "✓ Sim",
    },
    {
      label: "Campainha Inteligente (vídeo + push)",
      free: "—",
      pro: "✓ Inclusa",
      business: "✓ Inclusa",
    },
    {
      label: "Logotipo Central Personalizado",
      free: "—",
      pro: "✓ Sim",
      business: "✓ Sim",
    },
    {
      label: "Exportação PNG, SVG e PDF",
      free: "Somente PNG",
      pro: "✓ PNG, SVG e PDF",
      business: "✓ PNG, SVG e PDF",
    },
    {
      label: "Exportação em lote",
      free: "—",
      pro: "—",
      business: "✓ Sim",
    },
    {
      label: "Suporte prioritário",
      free: "—",
      pro: "Padrão",
      business: "✓ Prioritário",
    },
    {
      label: "Validade dos QR Codes Estáticos",
      free: "Permanente",
      pro: "Permanente",
      business: "Permanente",
    },
  ];

  const faqItems = [
    {
      question: "Preciso instalar algum aplicativo para escanear?",
      answer:
        "Não. Qualquer pessoa com câmera nativa do Android ou iPhone (ou leitor padrão do celular) consegue escanear seus QR Codes normalmente sem instalar nenhum aplicativo.",
    },
    {
      question: "O QR Code funciona para Pix, Wi-Fi, cardápio, WhatsApp e página de links?",
      answer:
        "Sim. O QR MASTER gera QR Codes prontos para URL/cardápio, Pix copia e cola, acesso rápido a Wi-Fi, WhatsApp com mensagem pronta, cartão de visitas (vCard) e página de múltiplos links.",
    },
    {
      question: "Posso trocar o link depois de imprimir?",
      answer:
        "Sim, nos QR Codes dinâmicos. O FREE já inclui 1 QR Code dinâmico gratuito com destino editável para você testar, e nos planos PRO e BUSINESS você pode editar seus destinos quando quiser sem reimprimir.",
    },
    {
      question: "Existe limite de leituras?",
      answer:
        "Não. Os scans são ilimitados em todos os planos (FREE, PRO e BUSINESS). O limite aplica-se apenas à criação de QR Codes conforme as regras do seu plano.",
    },
    {
      question: "Como funciona o limite de 15 QR Codes do PRO?",
      answer:
        "O plano PRO permite criar até 15 novos QR Codes por janela mensal (dinâmicos ou estáticos). A cota renova mensalmente, inclusive no plano anual, não acumula de um mês para o outro e a exclusão de um QR Code não devolve cota usada no mesmo mês.",
    },
    {
      question: "O QR dinâmico gratuito tem prazo?",
      answer:
        "Não é um teste com data para acabar. O plano FREE inclui 1 QR Code dinâmico ativo com destino editável e scans ilimitados, além de 5 QR Codes estáticos ativos (sujeito às regras antiabuso nos Termos).",
    },
    {
      question: "O que acontece se eu não renovar?",
      answer:
        "QR Codes estáticos continuam funcionando normalmente. No downgrade para o plano FREE, você escolhe 1 QR Code dinâmico comum para continuar ativo como o gratuito; os demais QR dinâmicos pausam o redirecionamento sem expor dados da sua conta e voltam a funcionar automaticamente ao reativar, sem precisar reimprimir. A Campainha Inteligente, exclusiva dos planos PRO e BUSINESS, também pausa novas chamadas em caso de vencimento ou downgrade sem apagar suas configurações e volta automaticamente ao renovar.",
    },
    {
      question: "A Campainha Inteligente está disponível em quais planos?",
      answer:
        "A Campainha Inteligente (atendimento por vídeo em tempo real, notificações Push e cadastro de moradores) é exclusiva dos planos pagos PRO e BUSINESS e nunca fica liberada no plano FREE. Em caso de downgrade ou vencimento para o FREE, novas chamadas públicas são pausadas sem apagar dados nem histórico, sendo reativadas automaticamente ao voltar para PRO ou BUSINESS.",
    },
    {
      question: "A cobrança renova automaticamente?",
      answer:
        "Não. O pagamento é pré-pago pelo período mensal ou anual escolhido, sem renovação automática nem surpresas. Enviamos avisos antes do vencimento e você decide se deseja renovar no painel.",
    },
    {
      question: "Vocês oferecem garantia?",
      answer:
        "Sim. Você tem garantia de 7 dias após o pagamento. O pedido pode ser feito pelo painel, pelo e-mail qrmasterdigital@gmail.com ou pelo WhatsApp de suporte. Após conferência, realizamos o reembolso manualmente no Mercado Pago em até 2 dias úteis, seguindo os prazos do Pix ou cartão.",
    },
    {
      question: "Quais formas de pagamento são aceitas?",
      answer:
        "Aceitamos Pix e cartão de crédito processados com segurança pelo Mercado Pago.",
    },
    {
      question: "Como instalo o QR MASTER no celular?",
      answer:
        'No Android (Chrome), toque no menu de opções e escolha "Instalar aplicativo" ou "Adicionar à tela inicial". No iPhone (Safari), toque em Compartilhar e depois em "Adicionar à Tela de Início".',
    },
  ];

  return (
    <>
      {/* ================================================================ */}
      {/* SEÇÃO 1: PLANOS E PREÇOS                                         */}
      {/* ================================================================ */}
      <section
        ref={pricingRef}
        id="pricing"
        className="py-20 sm:py-24 px-4 sm:px-6 border-t border-slate-800/80 bg-slate-950 relative"
      >
        <div className="max-w-6xl mx-auto space-y-10">
          {/* Cabeçalho de Preços */}
          <div className="text-center max-w-2xl mx-auto space-y-4">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-indigo-300 text-xs font-bold tracking-wide uppercase">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Transparência de Preços</span>
            </div>
            <h2 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight">
              Planos claros para começar grátis e escalar quando precisar
            </h2>
            <p className="text-xs sm:text-sm text-slate-300">
              Teste de verdade com 1 QR dinâmico + 5 estáticos no FREE ou assine PRO/BUSINESS via Mercado Pago.
            </p>

            {/* Toggle Mensal / Anual */}
            <div className="pt-3 flex items-center justify-center">
              <div className="inline-flex p-1 bg-slate-900 rounded-xl border border-slate-800">
                <button
                  type="button"
                  onClick={() => handleCycleChange("month")}
                  aria-pressed={billingCycle === "month"}
                  className={`px-4 py-2.5 rounded-lg text-xs font-bold transition-all min-h-[44px] ${
                    billingCycle === "month"
                      ? "bg-indigo-600 text-white shadow-sm"
                      : "text-slate-300 hover:text-white"
                  }`}
                >
                  Cobrança Mensal
                </button>
                <button
                  type="button"
                  onClick={() => handleCycleChange("year")}
                  aria-pressed={billingCycle === "year"}
                  className={`px-4 py-2.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all min-h-[44px] ${
                    billingCycle === "year"
                      ? "bg-indigo-600 text-white shadow-sm"
                      : "text-slate-300 hover:text-white"
                  }`}
                >
                  <span>Cobrança Anual</span>
                  {maxDiscount > 0 && (
                    <span className="px-1.5 py-0.5 rounded text-[10px] bg-emerald-500 text-white font-extrabold">
                      Economize até {maxDiscount}%
                    </span>
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Cards de Preços */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8 items-stretch">
            {/* Card 1: FREE */}
            <div className="p-6 sm:p-8 rounded-3xl bg-slate-900/50 border border-slate-800 flex flex-col justify-between space-y-6">
              <div className="space-y-4">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
                    Para Testar de Verdade
                  </span>
                  <h3 className="text-2xl font-extrabold text-white mt-1">Plano FREE</h3>
                  <p className="text-xs text-slate-300 mt-1">
                    Inclui 1 QR dinâmico gratuito e 5 estáticos para começar sem cartão.
                  </p>
                </div>

                <div className="flex items-baseline gap-1 py-2">
                  <span className="text-4xl font-black text-white">R$ 0</span>
                  <span className="text-xs text-slate-300">/mês</span>
                </div>

                <ul className="space-y-2.5 text-xs text-slate-200 pt-2 border-t border-slate-800">
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span><strong>1 QR Code dinâmico</strong> gratuito com destino editável</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span><strong>5 QR Codes estáticos</strong> ativos</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span><strong>Scans ilimitados</strong></span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>Analytics básico (total de scans e horários)</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>Download em PNG em alta resolução</span>
                  </li>
                  <li className="flex items-start gap-2 text-slate-400">
                    <X className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                    <span>Sem logotipo central personalizado</span>
                  </li>
                  <li className="flex items-start gap-2 text-slate-400">
                    <X className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                    <span>Sem Módulo de Campanhas</span>
                  </li>
                  <li className="flex items-start gap-2 text-slate-400">
                    <X className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                    <span>Sem Campainha Inteligente</span>
                  </li>
                  <li className="flex items-start gap-2 text-slate-400">
                    <X className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                    <span>Sem exportação vetorial SVG/PDF</span>
                  </li>
                </ul>
              </div>

              <Link
                href="/register?plan=FREE"
                onClick={() => handleSelectPlan("FREE", "month")}
                className="w-full py-3 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs text-center transition-colors shadow-sm min-h-[44px] flex items-center justify-center"
              >
                Criar conta grátis
              </Link>
            </div>

            {/* Card 2: PRO */}
            <div className="p-6 sm:p-8 rounded-3xl bg-slate-900 border-2 border-indigo-500/80 shadow-2xl shadow-indigo-950/50 flex flex-col justify-between space-y-6 relative">
              <div className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-indigo-600 text-white text-[10px] font-extrabold uppercase tracking-wide shadow-md whitespace-nowrap">
                Plano PRO • Mais Escolhido
              </div>

              <div className="space-y-4">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-indigo-300">
                    Profissionais & Negócios
                  </span>
                  <h3 className="text-2xl font-extrabold text-white mt-1">Plano PRO</h3>
                  <p className="text-xs text-slate-300 mt-1">
                    Para quem precisa de múltiplos QR dinâmicos, campanhas, logo e exportação gráfica.
                  </p>
                </div>

                <div className="py-2">
                  <div className="flex items-baseline gap-1">
                    <span className="text-3xl lg:text-4xl font-black text-white whitespace-nowrap">
                      {billingCycle === "year" ? "R$ 99" : "R$ 19,90"}
                    </span>
                    <span className="text-xs text-slate-300">
                      {billingCycle === "year" ? "/ano" : "/mês"}
                    </span>
                  </div>
                  {billingCycle === "year" ? (
                    <p className="text-xs text-emerald-400 mt-1 font-semibold">
                      Equivalente a R$ 8,25/mês ({proDiscount}% de desconto no anual)
                    </p>
                  ) : (
                    <p className="text-[11px] text-slate-300 mt-1">
                      Ou R$ 99/ano (equivale a R$ 8,25/mês)
                    </p>
                  )}
                </div>

                <ul className="space-y-2.5 text-xs text-slate-200 pt-2 border-t border-slate-800">
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>Até <strong>15 novos QR Codes por mês</strong> (inclusive no anual)</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>QR Codes dinâmicos e estáticos com destino editável</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span><strong>Scans ilimitados</strong></span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span><strong>Analytics completo:</strong> dispositivos, sistemas, horários e evolução</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span><strong>Módulo de Campanhas</strong> e agrupamento</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span><strong>Campainha Inteligente</strong> com vídeo e Push</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>Logotipo personalizado no centro do código</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>Exportação em <strong>PNG, SVG e PDF</strong> para gráfica</span>
                  </li>
                </ul>
              </div>

              <Link
                href={`/register?plan=PRO&cycle=${billingCycle}`}
                onClick={() => handleSelectPlan("PRO", billingCycle)}
                className="w-full py-3.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs text-center shadow-lg shadow-indigo-600/30 transition-all hover:scale-[1.02] flex items-center justify-center gap-2 min-h-[44px]"
              >
                <span>Assinar PRO {billingCycle === "year" ? "Anual" : "Mensal"}</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            {/* Card 3: BUSINESS */}
            <div className="p-6 sm:p-8 rounded-3xl bg-slate-900/50 border border-slate-800 flex flex-col justify-between space-y-6">
              <div className="space-y-4">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-violet-300">
                    Empresas & Agências
                  </span>
                  <h3 className="text-2xl font-extrabold text-white mt-1">Plano BUSINESS</h3>
                  <p className="text-xs text-slate-300 mt-1">
                    Para redes, franquias e equipes que precisam gerar QR Codes sem limites.
                  </p>
                </div>

                <div className="py-2">
                  <div className="flex items-baseline gap-1">
                    <span className="text-3xl lg:text-4xl font-black text-white whitespace-nowrap">
                      {billingCycle === "year" ? "R$ 199" : "R$ 29,90"}
                    </span>
                    <span className="text-xs text-slate-300">
                      {billingCycle === "year" ? "/ano" : "/mês"}
                    </span>
                  </div>
                  {billingCycle === "year" ? (
                    <p className="text-xs text-emerald-400 mt-1 font-semibold">
                      Equivalente a R$ 16,58/mês ({bizDiscount}% de desconto no anual)
                    </p>
                  ) : (
                    <p className="text-[11px] text-slate-300 mt-1">
                      Ou R$ 199/ano (equivale a R$ 16,58/mês)
                    </p>
                  )}
                </div>

                <ul className="space-y-2.5 text-xs text-slate-200 pt-2 border-t border-slate-800">
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span><strong>Geração ilimitada</strong> de QR Codes</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span><strong>Scans ilimitados</strong></span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>Tudo do plano PRO (dinâmicos, analytics, logo, Campanhas e Campainha Inteligente)</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>Exportação em lote</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>Suporte prioritário</span>
                  </li>
                </ul>
              </div>

              <Link
                href={`/register?plan=BUSINESS&cycle=${billingCycle}`}
                onClick={() => handleSelectPlan("BUSINESS", billingCycle)}
                className="w-full py-3.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs text-center transition-colors shadow-sm flex items-center justify-center gap-2 min-h-[44px]"
              >
                <span>Assinar BUSINESS {billingCycle === "year" ? "Anual" : "Mensal"}</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>

          {/* Sinais de Confiança e Regra de Vigência logo abaixo dos planos */}
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-slate-200 font-medium text-center">
              <span className="inline-flex items-center gap-1.5">
                <CreditCard className="w-4 h-4 text-cyan-400 shrink-0" />
                Pix ou cartão pelo Mercado Pago
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-cyan-400 shrink-0" />
                Sem renovação automática
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                Garantia de 7 dias
              </span>
              <span className="inline-flex items-center gap-1.5">
                <MessageCircle className="w-4 h-4 text-emerald-400 shrink-0" />
                Suporte pelo WhatsApp
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-indigo-950/30 border border-indigo-500/20 text-xs text-slate-300 text-center leading-relaxed max-w-4xl mx-auto">
              O QR dinâmico funciona enquanto o plano estiver ativo. Se o período terminar e não for renovado, o redirecionamento para até a reativação — sem precisar reimprimir (no downgrade para o FREE, você escolhe 1 QR dinâmico comum para continuar ativo como o gratuito). A Campainha Inteligente é exclusiva dos planos PRO e BUSINESS e pausa chamadas no FREE, reativando automaticamente ao renovar. QR Codes estáticos continuam funcionando.
            </div>
          </div>
        </div>
      </section>

      {/* ================================================================ */}
      {/* SEÇÃO 2: COMPARAÇÃO DETALHADA (DESKTOP TABLE + MOBILE CARDS)     */}
      {/* ================================================================ */}
      <section className="py-16 sm:py-20 px-4 sm:px-6 border-t border-slate-800/60 bg-slate-900/20">
        <div className="max-w-5xl mx-auto space-y-8">
          <div className="text-center max-w-xl mx-auto space-y-2">
            <h3 className="text-2xl font-extrabold text-white">
              Comparativo de Recursos entre os Planos
            </h3>
            <p className="text-xs text-slate-300">
              Todas as regras exibidas correspondem exatamente aos limites ativos no sistema.
            </p>
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/60 shadow-lg">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-900 text-slate-300 uppercase tracking-wider font-semibold border-b border-slate-800">
                <tr>
                  <th className="py-4 px-5">Recurso</th>
                  <th className="py-4 px-4 text-center">FREE</th>
                  <th className="py-4 px-4 text-center bg-indigo-950/30 text-indigo-300">PRO</th>
                  <th className="py-4 px-4 text-center">BUSINESS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 text-slate-200">
                {comparisonRows.map((row) => (
                  <tr key={row.label}>
                    <td className="py-3.5 px-5 font-semibold text-white">{row.label}</td>
                    <td className="py-3.5 px-4 text-center text-slate-300">{row.free}</td>
                    <td className="py-3.5 px-4 text-center bg-indigo-950/20 font-semibold text-emerald-300">
                      {row.pro}
                    </td>
                    <td className="py-3.5 px-4 text-center font-semibold text-emerald-300">
                      {row.business}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Stacked Cards (360px / 390px / 430px sem overflow) */}
          <div className="grid grid-cols-1 gap-3 md:hidden">
            {comparisonRows.map((row) => (
              <div
                key={row.label}
                className="p-4 rounded-2xl border border-slate-800 bg-slate-900/70 space-y-2.5"
              >
                <div className="text-xs font-bold text-white">{row.label}</div>
                <div className="grid grid-cols-3 gap-2 text-[11px] pt-2 border-t border-slate-800/70">
                  <div>
                    <span className="block text-[10px] uppercase font-bold text-slate-400">FREE</span>
                    <span className="text-slate-200 font-medium">{row.free}</span>
                  </div>
                  <div className="bg-indigo-950/30 rounded-lg p-1.5 -m-1">
                    <span className="block text-[10px] uppercase font-bold text-indigo-300">PRO</span>
                    <span className="text-emerald-300 font-semibold">{row.pro}</span>
                  </div>
                  <div>
                    <span className="block text-[10px] uppercase font-bold text-violet-300">BUSINESS</span>
                    <span className="text-emerald-300 font-semibold">{row.business}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ================================================================ */}
      {/* SEÇÃO 3: PERGUNTAS FREQUENTES (FAQ)                              */}
      {/* ================================================================ */}
      <section id="faq" className="py-16 sm:py-20 px-4 sm:px-6 border-t border-slate-800/60 bg-slate-950">
        <div className="max-w-3xl mx-auto space-y-8">
          <div className="text-center space-y-2">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-900 border border-slate-800 text-slate-300 text-xs font-semibold">
              <HelpCircle className="w-3.5 h-3.5 text-indigo-400" />
              <span>Dúvidas Frequentes</span>
            </div>
            <h3 className="text-2xl sm:text-3xl font-extrabold text-white">
              Perguntas e Respostas
            </h3>
            <p className="text-xs text-slate-300">
              Informações diretas sobre planos, funcionamento, pagamentos e garantia.
            </p>
          </div>

          <div className="space-y-3">
            {faqItems.map((item, index) => {
              const isOpen = openFaqIndex === index;
              return (
                <div
                  key={index}
                  className="rounded-2xl border border-slate-800 bg-slate-900/60 overflow-hidden transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => toggleFaq(index)}
                    aria-expanded={isOpen}
                    className="w-full p-5 text-left flex items-center justify-between gap-4 text-white font-bold text-sm hover:text-indigo-300 transition-colors min-h-[52px]"
                  >
                    <span>{item.question}</span>
                    <ChevronDown
                      className={`w-4 h-4 text-slate-300 shrink-0 transition-transform duration-200 ${
                        isOpen ? "rotate-180 text-indigo-400" : ""
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-5 pb-5 text-xs text-slate-300 leading-relaxed border-t border-slate-800/60 pt-3 animate-in fade-in duration-150">
                      {item.answer}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Contato direto via WhatsApp */}
          <div className="p-6 rounded-2xl border border-slate-800 bg-slate-900/40 text-center space-y-3">
            <h4 className="text-base font-bold text-white">
              Precisa falar com a gente?
            </h4>
            <p className="text-xs text-slate-300">
              Fale com o suporte do QR MASTER pelo WhatsApp ou em qrmasterdigital@gmail.com.
            </p>
            <div className="pt-1">
              <a
                href="https://wa.me/5531985029353?text=Ol%C3%A1!%20Gostaria%20de%20tirar%20uma%20d%C3%BAvida%20sobre%20o%20QR%20MASTER."
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Falar com o QR MASTER pelo WhatsApp"
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-md shadow-emerald-600/20 transition-all hover:scale-[1.02] min-h-[44px]"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Falar pelo WhatsApp</span>
              </a>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
