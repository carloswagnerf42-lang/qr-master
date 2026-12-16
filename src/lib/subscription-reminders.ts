import { prisma } from "@/lib/db";
import { getAppUrl } from "@/lib/app-url";
import { sendSubscriptionExpirationReminderEmail } from "@/lib/email";

const TARGET_REMINDER_DAYS = [7, 3, 1, 0] as const;
const STALE_CLAIM_TTL_MS = 10 * 60 * 1000;

function getSaoPauloDateParts(date: Date): number {
  const formatted = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
  const [y, m, d] = formatted.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

/**
 * Resolve o estágio de lembrete (7, 3, 1 ou 0 dias antes do vencimento em America/Sao_Paulo).
 */
export function resolveExpirationReminderStage(now: Date, periodEnd: Date): number | null {
  const todayUtc = getSaoPauloDateParts(now);
  const endUtc = getSaoPauloDateParts(periodEnd);
  const diffDays = Math.round((endUtc - todayUtc) / (24 * 60 * 60 * 1000));

  for (const stage of TARGET_REMINDER_DAYS) {
    if (diffDays === stage) {
      return stage;
    }
  }
  return null;
}

/**
 * Indica se o canal opcional de avisos via WhatsApp está configurado no servidor.
 */
export function isWhatsappReminderConfigured(): boolean {
  return Boolean(process.env.WHATSAPP_REMINDER_WEBHOOK_URL?.trim());
}

export interface ReminderSubscriptionCandidate {
  id: string;
  userId: string;
  currentPeriodEnd: Date | string;
  reminderStagesSent: string;
  reminderPeriodRef: Date | string | null;
  plan: { name: string; displayName?: string | null };
  user: {
    email: string;
    name: string;
    phone?: string | null;
    settings?: { whatsappConsent?: boolean | null } | null;
  };
}

export interface ReminderRunnerDeps {
  now?: Date;
  renewUrl?: string;
  whatsappWebhookUrl?: string;
  whatsappWebhookToken?: string;
  fetchDueSubscriptions?: (minEnd: Date, maxEnd: Date) => Promise<ReminderSubscriptionCandidate[]>;
  releaseStaleClaim?: (claimKey: string, staleBefore: Date) => Promise<void>;
  acquireStageClaim?: (claimKey: string, payloadJson: string) => Promise<boolean>;
  releaseStageClaim?: (claimKey: string) => Promise<void>;
  sendEmail?: typeof sendSubscriptionExpirationReminderEmail;
  sendWhatsapp?: (url: string, token: string | undefined, body: Record<string, unknown>) => Promise<boolean>;
  commitStageSent?: (params: {
    subscriptionId: string;
    userId: string;
    userEmail: string;
    stage: number;
    periodRef: Date;
    claimKey: string;
  }) => Promise<void>;
}

export interface ReminderRunSummary {
  checked: number;
  sentEmails: number;
  failedEmails: number;
  sentWhatsapp: number;
  skipped: number;
}

export async function runSubscriptionRemindersCycle(
  deps: ReminderRunnerDeps = {}
): Promise<ReminderRunSummary> {
  const now = deps.now ?? new Date();
  const minEnd = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const maxEnd = new Date(now.getTime() + 8 * 24 * 60 * 60 * 1000);
  const renewUrl = deps.renewUrl ?? `${getAppUrl()}/settings?tab=plan`;
  const whatsappWebhookUrl = deps.whatsappWebhookUrl ?? process.env.WHATSAPP_REMINDER_WEBHOOK_URL?.trim();
  const whatsappWebhookToken = deps.whatsappWebhookToken ?? process.env.WHATSAPP_REMINDER_TOKEN?.trim();

  const fetchDueSubscriptions =
    deps.fetchDueSubscriptions ??
    (async (min, max) =>
      prisma.subscription.findMany({
        where: {
          status: { in: ["ACTIVE", "CANCELED"] },
          currentPeriodEnd: { gte: min, lte: max },
        },
        include: {
          plan: true,
          user: { include: { settings: true } },
        },
      }));

  const releaseStaleClaim =
    deps.releaseStaleClaim ??
    (async (claimKey, staleBefore) => {
      await prisma.webhookEvent.deleteMany({
        where: {
          eventId: claimKey,
          status: "CLAIMING",
          createdAt: { lt: staleBefore },
        },
      });
    });

  const acquireStageClaim =
    deps.acquireStageClaim ??
    (async (claimKey, payloadJson) => {
      try {
        await prisma.webhookEvent.create({
          data: {
            gateway: "cron",
            eventId: claimKey,
            eventType: "subscription.reminder",
            status: "CLAIMING",
            payload: payloadJson,
          },
        });
        return true;
      } catch (err: any) {
        if (err?.code === "P2002") {
          return false;
        }
        throw err;
      }
    });

  const releaseStageClaim =
    deps.releaseStageClaim ??
    (async (claimKey) => {
      await prisma.webhookEvent.deleteMany({
        where: {
          eventId: claimKey,
          status: "CLAIMING",
        },
      });
    });

  const sendEmail = deps.sendEmail ?? sendSubscriptionExpirationReminderEmail;

  const sendWhatsapp =
    deps.sendWhatsapp ??
    (async (url, token, body) => {
      const wpRes = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(body),
      });
      return wpRes.ok;
    });

  const commitStageSent =
    deps.commitStageSent ??
    (async ({ subscriptionId, userId, userEmail, stage, periodRef, claimKey }) => {
      await prisma.$transaction(async (tx) => {
        const latestSub = await tx.subscription.findUnique({
          where: { id: subscriptionId },
          select: { reminderStagesSent: true, reminderPeriodRef: true },
        });

        const samePeriod =
          latestSub?.reminderPeriodRef &&
          new Date(latestSub.reminderPeriodRef).getTime() === periodRef.getTime();
        const currentStages = samePeriod
          ? (latestSub?.reminderStagesSent || "").split(",").filter(Boolean)
          : [];
        const stageStr = String(stage);
        const updatedStages = currentStages.includes(stageStr)
          ? currentStages.join(",")
          : [...currentStages, stageStr].join(",");

        await tx.subscription.update({
          where: { id: subscriptionId },
          data: {
            reminderStagesSent: updatedStages,
            reminderPeriodRef: periodRef,
          },
        });

        await tx.webhookEvent.updateMany({
          where: { eventId: claimKey },
          data: {
            status: "PROCESSED",
            processedAt: new Date(),
          },
        });

        await tx.activityLog.create({
          data: {
            userId,
            action: "SUBSCRIPTION_REMINDER_SENT",
            entityId: subscriptionId,
            description: `Aviso de vencimento (${stage} dia(s)) enviado para ${userEmail}.`,
          },
        });
      });
    });

  const subscriptions = await fetchDueSubscriptions(minEnd, maxEnd);

  let sentEmails = 0;
  let failedEmails = 0;
  let sentWhatsapp = 0;
  let skipped = 0;

  for (const sub of subscriptions) {
    if (sub.plan.name === "FREE") {
      skipped++;
      continue;
    }

    const periodRef = new Date(sub.currentPeriodEnd);
    const stage = resolveExpirationReminderStage(now, periodRef);
    if (stage === null) {
      skipped++;
      continue;
    }

    const isSamePeriodRef =
      sub.reminderPeriodRef &&
      new Date(sub.reminderPeriodRef).getTime() === periodRef.getTime();

    const sentStages = isSamePeriodRef
      ? (sub.reminderStagesSent || "").split(",").filter(Boolean)
      : [];

    if (sentStages.includes(String(stage))) {
      skipped++;
      continue;
    }

    const claimKey = `reminder:${sub.id}:${periodRef.toISOString()}:${stage}`;
    const staleBefore = new Date(Date.now() - STALE_CLAIM_TTL_MS);

    await releaseStaleClaim(claimKey, staleBefore);

    const claimed = await acquireStageClaim(
      claimKey,
      JSON.stringify({
        subscriptionId: sub.id,
        userId: sub.userId,
        stage,
        periodRef: periodRef.toISOString(),
      })
    );

    if (!claimed) {
      skipped++;
      continue;
    }

    let emailSuccess = false;
    try {
      const emailRes = await sendEmail({
        to: sub.user.email,
        userName: sub.user.name,
        planName: sub.plan.displayName || sub.plan.name,
        daysRemaining: stage,
        expiresAt: periodRef,
        renewUrl,
      });
      emailSuccess = Boolean(emailRes?.success);
    } catch (emailErr) {
      console.error(`[SubscriptionReminders] Exceção ao enviar e-mail (stage=${stage}, sub=${sub.id}):`, emailErr);
      emailSuccess = false;
    }

    if (!emailSuccess) {
      // Libera a reivindicação para permitir retry na próxima execução sem marcar estágio como enviado
      try {
        await releaseStageClaim(claimKey);
      } catch (releaseErr) {
        console.error(`[SubscriptionReminders] Falha ao liberar claim ${claimKey}:`, releaseErr);
      }
      failedEmails++;
      continue;
    }

    sentEmails++;

    // Somente após envio bem-sucedido do e-mail grava o estágio como enviado e conclui o claim
    await commitStageSent({
      subscriptionId: sub.id,
      userId: sub.userId,
      userEmail: sub.user.email,
      stage,
      periodRef,
      claimKey,
    });

    // Envio opcional via WhatsApp SOMENTE se provedor estiver configurado e com consentimento explícito
    if (whatsappWebhookUrl && sub.user.settings?.whatsappConsent === true && sub.user.phone) {
      try {
        const ok = await sendWhatsapp(whatsappWebhookUrl, whatsappWebhookToken, {
          phone: sub.user.phone,
          userId: sub.userId,
          planName: sub.plan.displayName || sub.plan.name,
          daysRemaining: stage,
          expiresAt: periodRef.toISOString(),
          renewUrl,
        });
        if (ok) {
          sentWhatsapp++;
        }
      } catch (wpErr) {
        console.warn("[SubscriptionReminders] Falha ao enviar lembrete WhatsApp:", wpErr);
      }
    }
  }

  return {
    checked: subscriptions.length,
    sentEmails,
    failedEmails,
    sentWhatsapp,
    skipped,
  };
}
