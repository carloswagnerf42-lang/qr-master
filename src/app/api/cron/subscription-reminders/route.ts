import { NextRequest, NextResponse } from "next/server";
import { runSubscriptionRemindersCycle } from "@/lib/subscription-reminders";

export const dynamic = "force-dynamic";

async function handleCronReminders(req: NextRequest) {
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

    const summary = await runSubscriptionRemindersCycle();

    return NextResponse.json({
      success: true,
      ...summary,
    });
  } catch (error) {
    console.error("Erro no cron de lembretes de vencimento:", error);
    return NextResponse.json(
      { error: "Erro interno ao processar lembretes de assinatura." },
      { status: 500 }
    );
  }
}

/**
 * GET /api/cron/subscription-reminders
 * Invocado pelo Vercel Cron diariamente com header `Authorization: Bearer ${CRON_SECRET}`.
 */
export async function GET(req: NextRequest) {
  return handleCronReminders(req);
}

/**
 * POST /api/cron/subscription-reminders
 * Permite disparo manual/externo autenticado com `Authorization: Bearer ${CRON_SECRET}`.
 */
export async function POST(req: NextRequest) {
  return handleCronReminders(req);
}
