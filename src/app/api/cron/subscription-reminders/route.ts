import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getAppUrl } from "@/lib/app-url";
import { sendSubscriptionExpirationReminderEmail } from "@/lib/email";
import { resolveExpirationReminderStage } from "@/lib/subscription-reminders";

export const dynamic = "force-dynamic";

/**
 * POST /api/cron/subscription-reminders
 * Dispara avisos de vencimento 7, 3, 1 dia antes e no dia do vencimento por e-mail
 * e, exclusivamente com consentimento explícito (`UserSettings.whatsappConsent === true`),
 * via provedor WhatsApp caso configurado.
 */
export async function POST(req: NextRequest) {
  try {
    const cronSecret = process.env.CRON_SECRET?.trim();
    if (!cronSecret) {
      return NextResponse.json(
        { error: "CRON_SECRET não configurado no servidor." },
        { status: 503 }
      );
    }

    const authHeader = req.headers.get("authorization") || "";
    if (authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
    }

    const now = new Date();
    const minEnd = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const maxEnd = new Date(now.getTime() + 8 * 24 * 60 * 60 * 1000);

    const subscriptions = await prisma.subscription.findMany({
      where: {
        status: { in: ["ACTIVE", "CANCELED"] },
        currentPeriodEnd: {
          gte: minEnd,
          lte: maxEnd,
        },
      },
      include: {
        plan: true,
        user: {
          include: {
            settings: true,
          },
        },
      },
    });

    const appUrl = getAppUrl();
    const renewUrl = `${appUrl}/settings?tab=plan`;
    const whatsappWebhookUrl = process.env.WHATSAPP_REMINDER_WEBHOOK_URL?.trim();
    const whatsappWebhookToken = process.env.WHATSAPP_REMINDER_TOKEN?.trim();

    let sentEmails = 0;
    let sentWhatsapp = 0;
    let skipped = 0;

    for (const sub of subscriptions) {
      if (sub.plan.name === "FREE") {
        skipped++;
        continue;
      }

      const stage = resolveExpirationReminderStage(now, new Date(sub.currentPeriodEnd));
      if (stage === null) {
        skipped++;
        continue;
      }

      const periodRef = new Date(sub.currentPeriodEnd);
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

      const emailRes = await sendSubscriptionExpirationReminderEmail({
        to: sub.user.email,
        userName: sub.user.name,
        planName: sub.plan.displayName || sub.plan.name,
        daysRemaining: stage,
        expiresAt: periodRef,
        renewUrl,
      });

      if (emailRes.success) {
        sentEmails++;
      }

      // Envio opcional via WhatsApp SOMENTE com consentimento explícito do usuário
      if (sub.user.settings?.whatsappConsent === true && sub.user.phone && whatsappWebhookUrl) {
        try {
          const wpRes = await fetch(whatsappWebhookUrl, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...(whatsappWebhookToken ? { Authorization: `Bearer ${whatsappWebhookToken}` } : {}),
            },
            body: JSON.stringify({
              phone: sub.user.phone,
              userId: sub.userId,
              planName: sub.plan.displayName || sub.plan.name,
              daysRemaining: stage,
              expiresAt: periodRef.toISOString(),
              renewUrl,
            }),
          });
          if (wpRes.ok) {
            sentWhatsapp++;
          }
        } catch (wpErr) {
          console.warn("[SubscriptionReminders] Falha ao enviar lembrete WhatsApp:", wpErr);
        }
      }

      const updatedStages = [...sentStages, String(stage)].join(",");
      await prisma.$transaction([
        prisma.subscription.update({
          where: { id: sub.id },
          data: {
            reminderStagesSent: updatedStages,
            reminderPeriodRef: periodRef,
          },
        }),
        prisma.activityLog.create({
          data: {
            userId: sub.userId,
            action: "SUBSCRIPTION_REMINDER_SENT",
            entityId: sub.id,
            description: `Aviso de vencimento (${stage} dia(s)) enviado para ${sub.user.email}.`,
          },
        }),
      ]);
    }

    return NextResponse.json({
      success: true,
      checked: subscriptions.length,
      sentEmails,
      sentWhatsapp,
      skipped,
    });
  } catch (error) {
    console.error("Erro no cron de lembretes de vencimento:", error);
    return NextResponse.json(
      { error: "Erro interno ao processar lembretes de assinatura." },
      { status: 500 }
    );
  }
}
