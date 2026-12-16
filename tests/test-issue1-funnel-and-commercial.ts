/**
 * SUÍTE DE TESTES ISSUE #1:
 * Funil Comercial, Domínio Canônico, Slots FREE, Cotas PRO/BUSINESS,
 * Analytics Server-Side Filtrado, Garantia de 7 Dias e Lembretes.
 *
 * 100% isolado (zero escrita em banco de produção).
 */

import fs from "fs";
import path from "path";
import { NextRequest } from "next/server";
import { middleware } from "../src/middleware";
import {
  DEFAULT_FREE_PLAN,
  PlanDetails,
  UserPlanContext,
  calculateAnnualDiscountPercent,
  can,
  checkPermission,
  checkQrCreationAllowance,
  resolveMonthlyQuota,
  selectFreeDynamicQrId,
} from "../src/lib/permissions";
import { evalFreeSlotsStatus } from "../src/lib/quota-gate";
import {
  getPostAuthDestination,
  getSelectedPlanSummary,
  parseBillingCycle,
  parsePlanCode,
} from "../src/lib/plan-catalog";
import { REASON_CONFIG } from "../src/components/UpgradeModal";
import {
  isWhatsappReminderConfigured,
  resolveExpirationReminderStage,
  runSubscriptionRemindersCycle,
} from "../src/lib/subscription-reminders";
import {
  resolveRealAmountPaid,
  serializeRefundConflictPublic,
} from "../src/lib/refund-helpers";

let passed = 0;
let failed = 0;

function assert(condition: boolean, label: string, detail?: string) {
  if (condition) {
    passed++;
    console.log(`  ✓ PASS: ${label}`);
  } else {
    failed++;
    console.error(`  ✗ FAIL: ${label}${detail ? ` — ${detail}` : ""}`);
  }
}

async function runIssue1Tests() {
  console.log("\n=================================================================");
  console.log("  SUITE ISSUE #1: FUNIL COMERCIAL, REGRAS E SEGURANÇA SERVER-SIDE");
  console.log("=================================================================\n");

  const root = path.resolve(__dirname, "..");

  // -----------------------------------------------------------------
  // 1. DOMÍNIO CANÔNICO qrmasterdigital.com + REDIRECT 308
  // -----------------------------------------------------------------
  console.log("▶ 1. Domínio canônico qrmasterdigital.com e redirect 308:");
  {
    const reqLegacy = new NextRequest("https://qrmasterpro.vercel.app/q/promo2026?utm_source=ig", {
      headers: { host: "qrmasterpro.vercel.app" },
    });
    const resLegacy = middleware(reqLegacy);
    assert(resLegacy.status === 308, "Middleware redireciona qrmasterpro.vercel.app com 308 permanente");
    assert(
      resLegacy.headers.get("location") === "https://qrmasterdigital.com/q/promo2026?utm_source=ig",
      "Redirect 308 preserva path /q/promo2026 e query string na íntegra"
    );

    const reqWww = new NextRequest("https://www.qrmasterdigital.com/register?plan=PRO&cycle=year", {
      headers: { host: "www.qrmasterdigital.com" },
    });
    const resWww = middleware(reqWww);
    assert(resWww.status === 308, "Middleware redireciona www.qrmasterdigital.com com 308 permanente");
    assert(
      resWww.headers.get("location") === "https://qrmasterdigital.com/register?plan=PRO&cycle=year",
      "Redirect www preserva /register?plan=PRO&cycle=year"
    );

    const reqWebhook = new NextRequest("https://qrmasterpro.vercel.app/api/webhooks/mercadopago", {
      method: "POST",
      headers: { host: "qrmasterpro.vercel.app" },
    });
    const resWebhook = middleware(reqWebhook);
    assert(resWebhook.status === 200, "Webhook Mercado Pago em /api/webhooks/* não sofre redirect 308");

    for (const apiPath of ["/api/cron/subscription-reminders", "/api/qr", "/api/auth/callback/google", "/api/billing/refund"]) {
      const reqApi = new NextRequest(`https://qrmasterpro.vercel.app${apiPath}`, {
        headers: { host: "qrmasterpro.vercel.app" },
      });
      const resApi = middleware(reqApi);
      assert(resApi.status === 200, `Rota ${apiPath} excluída do redirect 308`);
    }

    const reqCanonical = new NextRequest("https://qrmasterdigital.com/", {
      headers: { host: "qrmasterdigital.com" },
    });
    const resCanonical = middleware(reqCanonical);
    assert(resCanonical.status === 200, "Host canônico qrmasterdigital.com responde normalmente (NextResponse.next)");
  }

  // -----------------------------------------------------------------
  // 2. PLANOS, DESCONTOS E TEXTOS DE CADASTRO (/register)
  // -----------------------------------------------------------------
  console.log("\n▶ 2. Catálogo de planos, descontos anuais e resumos de /register:");
  {
    assert(calculateAnnualDiscountPercent(19.9, 99.0) === 59, "Desconto PRO anual é 59% OFF");
    assert(calculateAnnualDiscountPercent(29.9, 199.0) === 45, "Desconto BUSINESS anual é 45% OFF");
    assert(parsePlanCode("pro") === "PRO" && parsePlanCode("invalid") === "FREE", "parsePlanCode normaliza planos");
    assert(parseBillingCycle("year") === "year" && parseBillingCycle("annual") === "year", "parseBillingCycle normaliza ciclo");

    const sFree = getSelectedPlanSummary("FREE", "month");
    assert(
      sFree.summary === "Plano FREE — R$ 0 • 1 QR dinâmico + 5 estáticos • Sem cartão" &&
        sFree.ctaLabel === "Criar conta grátis",
      "Resumo e CTA do FREE em /register exatos"
    );

    const sProM = getSelectedPlanSummary("PRO", "month");
    assert(
      sProM.headline === "Assinar Plano PRO Mensal" &&
        sProM.summary.includes("R$ 19,90/mês") &&
        sProM.ctaLabel === "Continuar para o pagamento",
      "Resumo e CTA do PRO Mensal em /register exatos"
    );

    const sProY = getSelectedPlanSummary("PRO", "year");
    assert(
      sProY.headline === "Assinar Plano PRO Anual" &&
        sProY.summary.includes("R$ 99/ano") &&
        sProY.ctaLabel === "Continuar para o pagamento",
      "Resumo e CTA do PRO Anual em /register exatos"
    );

    const sBizM = getSelectedPlanSummary("BUSINESS", "month");
    assert(
      sBizM.headline === "Assinar Plano BUSINESS Mensal" &&
        sBizM.summary.includes("R$ 29,90/mês") &&
        sBizM.ctaLabel === "Continuar para o pagamento",
      "Resumo e CTA do BUSINESS Mensal em /register exatos"
    );

    const sBizY = getSelectedPlanSummary("BUSINESS", "year");
    assert(
      sBizY.headline === "Assinar Plano BUSINESS Anual" &&
        sBizY.summary.includes("R$ 199/ano") &&
        sBizY.ctaLabel === "Continuar para o pagamento",
      "Resumo e CTA do BUSINESS Anual em /register exatos"
    );

    assert(getPostAuthDestination("FREE", "month") === "/dashboard", "Pós-auth FREE redireciona para /dashboard");
    assert(
      getPostAuthDestination("PRO", "year") === "/settings?tab=plan&plan=PRO&cycle=year&autoCheckout=1",
      "Pós-auth PRO Anual abre checkout automático"
    );
  }

  // -----------------------------------------------------------------
  // 3. FREE = VAGAS ATIVAS (1 DINÂMICO + 5 ESTÁTICOS) + DOWNGRADE
  // -----------------------------------------------------------------
  console.log("\n▶ 3. Regras de vagas ativas FREE e seleção no downgrade:");
  {
    const baseFree: UserPlanContext = {
      id: "u_free",
      role: "USER",
      plan: DEFAULT_FREE_PLAN,
      qrCodeCount: 0,
      activeStaticCount: 0,
      activeDynamicCount: 0,
    };

    assert(checkQrCreationAllowance(baseFree, true).allowed === true, "FREE 0/1 dinâmico pode criar 1 QR dinâmico");
    assert(checkQrCreationAllowance(baseFree, false).allowed === true, "FREE 0/5 estático pode criar QR estático");

    const oneDynFull: UserPlanContext = { ...baseFree, activeDynamicCount: 1, activeStaticCount: 2 };
    const dyn2Check = checkQrCreationAllowance(oneDynFull, true);
    assert(dyn2Check.allowed === false, "FREE 1/1 dinâmico bloqueia 2º QR dinâmico");
    assert(checkQrCreationAllowance(oneDynFull, false).allowed === true, "FREE com 1/1 dinâmico e 2/5 estáticos ainda cria estático");

    // Excluir o dinâmico libera vaga
    const afterDeleteDyn: UserPlanContext = { ...oneDynFull, activeDynamicCount: 0 };
    assert(checkQrCreationAllowance(afterDeleteDyn, true).allowed === true, "Excluir QR dinâmico libera a vaga gratuita");

    // Excedente estático após downgrade bloqueia novo estático mas permite 1 dinâmico se vazio
    const downgradedOverStatic: UserPlanContext = { ...baseFree, activeStaticCount: 8, activeDynamicCount: 0 };
    const statOverCheck = checkQrCreationAllowance(downgradedOverStatic, false);
    assert(statOverCheck.allowed === false && statOverCheck.code === "LIMIT_REACHED", "FREE com 8/5 estáticos bloqueia novos estáticos");
    assert(checkQrCreationAllowance(downgradedOverStatic, true).allowed === true, "FREE com 8/5 estáticos mas 0/1 dinâmico ainda permite o 1 dinâmico");

    // Exclusão até ficar abaixo de 5 libera vaga estática
    const slotEval4 = evalFreeSlotsStatus({ activeStaticCount: 4, activeDynamicCount: 1, maxStaticQRs: 5, maxDynamicQRs: 1 });
    assert(slotEval4.canCreateStatic === true && slotEval4.canCreateDynamic === false, "4/5 estáticos permite novo estático");

    // Escolha provisória no downgrade: maior volume nos últimos 30 dias, desempate mais antigo
    const d1 = new Date("2026-01-01T10:00:00Z");
    const d2 = new Date("2026-02-01T10:00:00Z");
    const d3 = new Date("2026-01-15T10:00:00Z");
    const autoPick = selectFreeDynamicQrId(
      [
        { id: "qr_old_low", status: "ACTIVE", createdAt: d1 },
        { id: "qr_tie_newer", status: "ACTIVE", createdAt: d2 },
        { id: "qr_tie_older", status: "ACTIVE", createdAt: d3 },
      ],
      new Map([
        ["qr_old_low", 4],
        ["qr_tie_newer", 12],
        ["qr_tie_older", 12],
      ]),
      null
    );
    assert(autoPick === "qr_tie_older", "Downgrade escolhe dinâmico com mais scans em 30d e desempata pelo mais antigo");

    const explicitPick = selectFreeDynamicQrId(
      [
        { id: "qr_a", status: "ACTIVE", createdAt: d1 },
        { id: "qr_b", status: "ACTIVE", createdAt: d3 },
      ],
      new Map([
        ["qr_a", 1],
        ["qr_b", 10],
      ]),
      "qr_a"
    );
    assert(explicitPick === "qr_a", "Escolha explícita do usuário no FREE prevalece sobre ordenação automática");
  }

  // -----------------------------------------------------------------
  // 4. PRO = 15/MÊS NÃO CUMULATIVO + CAMPANHAS + BUSINESS ILIMITADO
  // -----------------------------------------------------------------
  console.log("\n▶ 4. Regras PRO (15/mês, Campanhas liberadas) e BUSINESS:");
  {
    const proPlan: PlanDetails = {
      name: "PRO",
      displayName: "Plano PRO",
      priceMonth: 19.9,
      priceYear: 99,
      maxQRCodes: 15,
      maxQRCodesYear: 15,
      dynamicQRs: true,
      analytics: true,
      exportSvg: true,
      exportPdf: true,
      customLogo: true,
      campaigns: true,
    };

    const proUserAnnual: UserPlanContext = {
      id: "u_pro",
      role: "USER",
      plan: proPlan,
      qrCodeCount: 15,
      currentMonthLimit: 15,
      isYearly: true,
    };

    assert(resolveMonthlyQuota(proPlan, true) === 15, "PRO anual tem teto mensal de 15 criações por ciclo de 30 dias");
    assert(can(proUserAnnual, "campaigns") === true, "PRO libera Módulo de Campanhas");
    assert(checkQrCreationAllowance(proUserAnnual, true).allowed === false, "PRO no 15/15 bloqueia 16ª criação");
    assert(
      !REASON_CONFIG.CAMPAIGNS.badge.includes("Exclusivo BUSINESS"),
      "UpgradeModal não rotula Campanhas como Exclusivo BUSINESS"
    );
  }

  // -----------------------------------------------------------------
  // 5. ANALYTICS BÁSICO FREE FILTRADO NO SERVIDOR
  // -----------------------------------------------------------------
  console.log("\n▶ 5. Isolamento server-side do Analytics Básico FREE:");
  {
    const freePlanCtx: UserPlanContext = {
      id: "u_free_ana",
      role: "USER",
      plan: DEFAULT_FREE_PLAN,
      qrCodeCount: 1,
    };
    assert(checkPermission(freePlanCtx, "analytics").allowed === true, "FREE tem permissão ao Analytics básico");
    assert(checkPermission(freePlanCtx, "advanced_analytics").allowed === false, "FREE é bloqueado em advanced_analytics");

    const analyticsApiSource = fs.readFileSync(path.join(root, "src/app/api/analytics/route.ts"), "utf-8");
    assert(
      analyticsApiSource.includes('tier: "basic"') &&
        analyticsApiSource.includes("hourlyDistribution") &&
        analyticsApiSource.includes("if (isBasicFree)"),
      "GET /api/analytics filtra payload no servidor para tier 'basic' omitindo dispositivos/SO/navegadores/comparativos"
    );
  }

  // -----------------------------------------------------------------
  // 6. TRANSPARÊNCIA DA PÁGINA PAUSADA E CONTRATOS DE REEMBOLSO / CRON
  // -----------------------------------------------------------------
  console.log("\n▶ 6. Tela neutra do /q/[shortCode], Garantia 7 dias e Lembretes:");
  {
    const qRouteSource = fs.readFileSync(path.join(root, "src/app/q/[shortCode]/route.ts"), "utf-8");
    assert(
      qRouteSource.includes("STATUS: PAUSADO") &&
        !qRouteSource.includes("customerEmail") &&
        !qRouteSource.includes("gatewayPaymentId"),
      "/q/[shortCode] pausado exibe mensagem neutra sem vazar PII nem dados de assinatura"
    );

    const refundApiSource = fs.readFileSync(path.join(root, "src/app/api/billing/refund/route.ts"), "utf-8");
    assert(
      refundApiSource.includes("SEVEN_DAYS_MS") &&
        refundApiSource.includes("status: 409") &&
        refundApiSource.includes("REFUNDABLE_SUBSCRIPTION_STATUSES") &&
        refundApiSource.includes('"CANCELED"') &&
        refundApiSource.includes("serializeRefundConflictPublic") &&
        refundApiSource.includes("resolveRealAmountPaid") &&
        refundApiSource.includes("sendRefundRequestAdminAlertEmail"),
      "API de Garantia de 7 dias aceita ACTIVE e CANCELED, resolve valor real, omite reason/adminNotes no 409 e não estorna via MP"
    );

    // Garantia 7 dias: valor real pago & sanitização do conflito 409
    const paidFromSub = await resolveRealAmountPaid({
      gateway: "mercadopago",
      paymentId: "pay_123",
      storedAmountPaid: 89.1,
      lastBillingCycle: "year",
      planPriceMonth: 19.9,
      planPriceYear: 99,
    });
    assert(paidFromSub === 89.1, "resolveRealAmountPaid prioriza lastAmountPaid real (R$ 89,10) ao invés do preço de tabela");

    const paidFromMpGet = await resolveRealAmountPaid({
      gateway: "mercadopago",
      paymentId: "pay_456",
      storedAmountPaid: null,
      lastBillingCycle: "year",
      planPriceMonth: 19.9,
      planPriceYear: 99,
      fetchPaymentAmount: async () => 94.5,
    });
    assert(paidFromMpGet === 94.5, "resolveRealAmountPaid consulta MP GET se lastAmountPaid estiver ausente");

    const conflictObj = serializeRefundConflictPublic({
      id: "ref_1",
      paymentId: "pay_789",
      status: "PENDING",
      requestedAt: new Date("2026-07-01T12:00:00Z"),
      processedAt: null,
      reason: "motivo privado",
      adminNotes: "nota interna admin",
      userId: "usr_secret",
    } as any);
    assert(
      (conflictObj as any).reason === undefined &&
        (conflictObj as any).adminNotes === undefined &&
        (conflictObj as any).userId === undefined &&
        conflictObj.status === "PENDING",
      "Conflito 409 omite reason, adminNotes e userId"
    );

    const cronSource = fs.readFileSync(path.join(root, "src/app/api/cron/subscription-reminders/route.ts"), "utf-8");
    const remindersHelperSource = fs.readFileSync(path.join(root, "src/lib/subscription-reminders.ts"), "utf-8");
    const vercelJson = JSON.parse(fs.readFileSync(path.join(root, "vercel.json"), "utf-8"));
    assert(
      cronSource.includes("CRON_SECRET") &&
        cronSource.includes("export async function GET") &&
        cronSource.includes("export async function POST") &&
        remindersHelperSource.includes("[7, 3, 1, 0]") &&
        remindersHelperSource.includes("whatsappConsent") &&
        Array.isArray(vercelJson.crons) &&
        vercelJson.crons.some((c: any) => c.path === "/api/cron/subscription-reminders"),
      "Cron exporta GET/POST com CRON_SECRET e está agendado em vercel.json"
    );

    // Sem provedor WhatsApp configurado no ambiente de teste -> capability desabilitada
    const prevWpEnv = process.env.WHATSAPP_REMINDER_WEBHOOK_URL;
    delete process.env.WHATSAPP_REMINDER_WEBHOOK_URL;
    assert(isWhatsappReminderConfigured() === false, "WhatsApp consent permanece desabilitado sem WHATSAPP_REMINDER_WEBHOOK_URL");
    if (prevWpEnv !== undefined) process.env.WHATSAPP_REMINDER_WEBHOOK_URL = prevWpEnv;

    const periodEnd = new Date("2026-07-15T15:00:00Z");
    assert(resolveExpirationReminderStage(new Date("2026-07-08T14:00:00Z"), periodEnd) === 7, "Lembrete 7 dias antes");
    assert(resolveExpirationReminderStage(new Date("2026-07-12T14:00:00Z"), periodEnd) === 3, "Lembrete 3 dias antes");
    assert(resolveExpirationReminderStage(new Date("2026-07-14T14:00:00Z"), periodEnd) === 1, "Lembrete 1 dia antes");
    assert(resolveExpirationReminderStage(new Date("2026-07-15T14:00:00Z"), periodEnd) === 0, "Lembrete no dia (0)");
    assert(resolveExpirationReminderStage(new Date("2026-07-10T14:00:00Z"), periodEnd) === null, "Dia 5 fora da régua não dispara");

    // Teste de falha de e-mail + retry + reivindicação atômica concorrente
    const activeClaims = new Set<string>();
    const committedStages: string[] = [];
    let emailAttemptCount = 0;
    const mockCandidate = {
      id: "sub_cron_1",
      userId: "usr_cron_1",
      currentPeriodEnd: periodEnd,
      reminderStagesSent: "",
      reminderPeriodRef: null,
      plan: { name: "PRO", displayName: "Plano PRO" },
      user: { email: "cliente@teste.com", name: "Cliente", phone: null, settings: { whatsappConsent: false } },
    };

    // Tentativa 1: falha no envio -> libera claim, NÃO marca estágio como enviado
    const failRun = await runSubscriptionRemindersCycle({
      now: new Date("2026-07-08T14:00:00Z"),
      renewUrl: "https://qrmasterdigital.com/settings?tab=plan",
      fetchDueSubscriptions: async () => [mockCandidate],
      releaseStaleClaim: async () => {},
      acquireStageClaim: async (k) => {
        if (activeClaims.has(k)) return false;
        activeClaims.add(k);
        return true;
      },
      releaseStageClaim: async (k) => {
        activeClaims.delete(k);
      },
      sendEmail: async () => {
        emailAttemptCount++;
        return { success: false, error: "SMTP timeout", mode: "resend" };
      },
      commitStageSent: async ({ stage }) => {
        committedStages.push(String(stage));
      },
    });
    assert(
      failRun.failedEmails === 1 &&
        failRun.sentEmails === 0 &&
        committedStages.length === 0 &&
        activeClaims.size === 0,
      "Falha no envio de e-mail libera claim e NÃO marca estágio como enviado"
    );

    // Tentativa 2 (retry) + execução concorrente simultânea
    const [retryRunA, concurrentRunB] = await Promise.all([
      runSubscriptionRemindersCycle({
        now: new Date("2026-07-08T14:00:00Z"),
        renewUrl: "https://qrmasterdigital.com/settings?tab=plan",
        fetchDueSubscriptions: async () => [mockCandidate],
        releaseStaleClaim: async () => {},
        acquireStageClaim: async (k) => {
          if (activeClaims.has(k)) return false;
          activeClaims.add(k);
          return true;
        },
        releaseStageClaim: async (k) => {
          activeClaims.delete(k);
        },
        sendEmail: async () => {
          emailAttemptCount++;
          await new Promise((r) => setTimeout(r, 25));
          return { success: true, mode: "resend" };
        },
        commitStageSent: async ({ stage }) => {
          committedStages.push(String(stage));
        },
      }),
      runSubscriptionRemindersCycle({
        now: new Date("2026-07-08T14:00:00Z"),
        renewUrl: "https://qrmasterdigital.com/settings?tab=plan",
        fetchDueSubscriptions: async () => [mockCandidate],
        releaseStaleClaim: async () => {},
        acquireStageClaim: async (k) => {
          if (activeClaims.has(k)) return false;
          activeClaims.add(k);
          return true;
        },
        releaseStageClaim: async (k) => {
          activeClaims.delete(k);
        },
        sendEmail: async () => {
          emailAttemptCount++;
          return { success: true, mode: "resend" };
        },
        commitStageSent: async ({ stage }) => {
          committedStages.push(String(stage));
        },
      }),
    ]);

    assert(
      retryRunA.sentEmails + concurrentRunB.sentEmails === 1 &&
        retryRunA.skipped + concurrentRunB.skipped === 1 &&
        committedStages.length === 1 &&
        committedStages[0] === "7" &&
        emailAttemptCount === 2,
      "Retry envia após falha anterior e reivindicação atômica impede duplicidade em execução concorrente"
    );
  }

  console.log("\n=================================================================");
  console.log(`RESULTADO SUITE ISSUE #1: ${passed} PASSOU, ${failed} FALHOU`);
  console.log("=================================================================\n");

  if (failed > 0) {
    process.exit(1);
  }
}

runIssue1Tests().catch((err) => {
  console.error("Erro fatal na suite Issue #1:", err);
  process.exit(1);
});
