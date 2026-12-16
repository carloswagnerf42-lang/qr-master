export type PlanCode = "FREE" | "PRO" | "BUSINESS";
export type BillingCycleCode = "month" | "year";

export interface SelectedPlanSummary {
  plan: PlanCode;
  cycle: BillingCycleCode;
  isPaid: boolean;
  headline: string;
  summary: string;
  ctaLabel: string;
  priceValue: number;
  priceDisplay: string;
  periodDisplay: string;
}

const PLAN_SELECTION_STORAGE_KEY = "qrmaster_selected_plan_v1";
const BILLING_CYCLE_STORAGE_KEY = "qrmaster_billing_cycle_v1";

export function parsePlanCode(raw?: string | null): PlanCode {
  const upper = (raw || "").toUpperCase().trim();
  if (upper === "PRO") return "PRO";
  if (upper === "BUSINESS") return "BUSINESS";
  return "FREE";
}

export function parseBillingCycle(raw?: string | null): BillingCycleCode {
  const lower = (raw || "").toLowerCase().trim();
  if (lower === "year" || lower === "annual" || lower === "anual") return "year";
  return "month";
}

export function getSelectedPlanSummary(
  rawPlan?: string | null,
  rawCycle?: string | null
): SelectedPlanSummary {
  const plan = parsePlanCode(rawPlan);
  const cycle = plan === "FREE" ? "month" : parseBillingCycle(rawCycle);

  if (plan === "PRO") {
    if (cycle === "year") {
      return {
        plan: "PRO",
        cycle: "year",
        isPaid: true,
        headline: "Assinar Plano PRO Anual",
        summary:
          "Plano PRO anual — R$ 99/ano (equivale a R$ 8,25/mês) • Passo 1 de 2: criar conta • Passo 2: pagamento com Pix ou cartão pelo Mercado Pago",
        ctaLabel: "Continuar para o pagamento",
        priceValue: 99,
        priceDisplay: "R$ 99,00",
        periodDisplay: "/ano",
      };
    }
    return {
      plan: "PRO",
      cycle: "month",
      isPaid: true,
      headline: "Assinar Plano PRO Mensal",
      summary:
        "Plano PRO mensal — R$ 19,90/mês • Passo 1 de 2: criar conta • Passo 2: pagamento com Pix ou cartão pelo Mercado Pago",
      ctaLabel: "Continuar para o pagamento",
      priceValue: 19.9,
      priceDisplay: "R$ 19,90",
      periodDisplay: "/mês",
    };
  }

  if (plan === "BUSINESS") {
    if (cycle === "year") {
      return {
        plan: "BUSINESS",
        cycle: "year",
        isPaid: true,
        headline: "Assinar Plano BUSINESS Anual",
        summary:
          "Plano BUSINESS anual — R$ 199/ano (equivale a R$ 16,58/mês) • Passo 1 de 2: criar conta • Passo 2: pagamento com Pix ou cartão pelo Mercado Pago",
        ctaLabel: "Continuar para o pagamento",
        priceValue: 199,
        priceDisplay: "R$ 199,00",
        periodDisplay: "/ano",
      };
    }
    return {
      plan: "BUSINESS",
      cycle: "month",
      isPaid: true,
      headline: "Assinar Plano BUSINESS Mensal",
      summary:
        "Plano BUSINESS mensal — R$ 29,90/mês • Passo 1 de 2: criar conta • Passo 2: pagamento com Pix ou cartão pelo Mercado Pago",
      ctaLabel: "Continuar para o pagamento",
      priceValue: 29.9,
      priceDisplay: "R$ 29,90",
      periodDisplay: "/mês",
    };
  }

  return {
    plan: "FREE",
    cycle: "month",
    isPaid: false,
    headline: "Criar conta gratuita",
    summary: "Plano FREE — R$ 0 • 1 QR dinâmico + 5 estáticos • Sem cartão",
    ctaLabel: "Criar conta grátis",
    priceValue: 0,
    priceDisplay: "R$ 0",
    periodDisplay: "/mês",
  };
}

export function savePendingPlanSelection(plan: PlanCode, cycle: BillingCycleCode): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      PLAN_SELECTION_STORAGE_KEY,
      JSON.stringify({ plan, cycle })
    );
  } catch {}
}

export function readPendingPlanSelection(): { plan: PlanCode; cycle: BillingCycleCode } | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(PLAN_SELECTION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return {
      plan: parsePlanCode(parsed?.plan),
      cycle: parseBillingCycle(parsed?.cycle),
    };
  } catch {
    return null;
  }
}

export function clearPendingPlanSelection(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(PLAN_SELECTION_STORAGE_KEY);
  } catch {}
}

export function saveBillingCyclePreference(cycle: BillingCycleCode): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(BILLING_CYCLE_STORAGE_KEY, cycle);
  } catch {}
}

export function readBillingCyclePreference(): BillingCycleCode | null {
  if (typeof window === "undefined") return null;
  try {
    const val = window.sessionStorage.getItem(BILLING_CYCLE_STORAGE_KEY);
    if (val === "year" || val === "month") return val;
    return null;
  } catch {
    return null;
  }
}

export function getPostAuthDestination(
  rawPlan?: string | null,
  rawCycle?: string | null
): string {
  const plan = parsePlanCode(rawPlan);
  const cycle = plan === "FREE" ? "month" : parseBillingCycle(rawCycle);
  if (plan === "PRO" || plan === "BUSINESS") {
    return `/settings?tab=plan&plan=${plan}&cycle=${cycle}&autoCheckout=1`;
  }
  return "/dashboard";
}
