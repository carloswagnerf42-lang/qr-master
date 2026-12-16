import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { checkRateLimit, createRateLimitResponse } from "@/lib/rate-limit";
import {
  sendRefundRequestConfirmationEmail,
  sendRefundRequestAdminAlertEmail,
} from "@/lib/email";
import {
  resolveRealAmountPaid,
  serializeRefundConflictPublic,
  serializeRefundRequestPublic,
} from "@/lib/refund-helpers";

export const dynamic = "force-dynamic";

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const REFUNDABLE_SUBSCRIPTION_STATUSES = new Set(["ACTIVE", "CANCELED"]);

/**
 * GET /api/billing/refund
 * Lista o histórico de pedidos de reembolso do usuário autenticado (sem adminNotes).
 */
export async function GET(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }

    const requests = await prisma.refundRequest.findMany({
      where: { userId: session.id },
      orderBy: { requestedAt: "desc" },
      select: {
        id: true,
        paymentId: true,
        planName: true,
        amountPaid: true,
        status: true,
        paidAt: true,
        requestedAt: true,
        processedAt: true,
      },
    });

    return NextResponse.json({ success: true, requests });
  } catch (error) {
    console.error("Erro ao listar solicitações de reembolso:", error);
    return NextResponse.json({ error: "Erro ao consultar solicitações de reembolso." }, { status: 500 });
  }
}

/**
 * POST /api/billing/refund
 * Registra pedido formal de reembolso dentro da garantia de 7 dias (assinatura ativa ou cancelada).
 * Execução manual pelo responsável no Mercado Pago em até 2 dias úteis;
 * não chama API de reembolso nem aplica downgrade automático antes da confirmação do estorno.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }

    const rateCheck = await checkRateLimit(session.id, "checkout");
    if (!rateCheck.allowed) {
      return createRateLimitResponse("checkout", rateCheck.retryAfter, rateCheck.resetAt);
    }

    const body = await req.json().catch(() => ({}));
    const reason =
      typeof body?.reason === "string" && body.reason.trim()
        ? body.reason.trim().slice(0, 500)
        : null;

    const user = await prisma.user.findUnique({
      where: { id: session.id },
      include: {
        subscription: {
          include: { plan: true },
        },
      },
    });

    if (!user || !user.subscription) {
      return NextResponse.json(
        { error: "Nenhuma assinatura paga encontrada para reembolso." },
        { status: 400 }
      );
    }

    const sub = user.subscription;
    if (sub.status === "REFUNDED" || sub.status === "CHARGED_BACK") {
      return NextResponse.json(
        { error: "O pagamento desta assinatura já foi estornado ou contestado." },
        { status: 400 }
      );
    }

    if (!REFUNDABLE_SUBSCRIPTION_STATUSES.has(sub.status)) {
      return NextResponse.json(
        { error: "Somente assinaturas pagas (ativas ou canceladas dentro de 7 dias) são elegíveis à garantia." },
        { status: 400 }
      );
    }

    const paymentId =
      sub.lastPaymentId ||
      (sub.gateway === "mercadopago" ? sub.gatewaySubscriptionId : null);

    if (!paymentId) {
      return NextResponse.json(
        {
          error:
            "Não encontramos o identificador do pagamento nesta assinatura. Entre em contato com qrmasterdigital@gmail.com informando seu e-mail.",
        },
        { status: 400 }
      );
    }

    const paidAt = sub.lastPaidAt ? new Date(sub.lastPaidAt) : null;
    if (!paidAt || isNaN(paidAt.getTime())) {
      return NextResponse.json(
        {
          error:
            "Não foi possível confirmar a data do pagamento para validação automática. Fale com qrmasterdigital@gmail.com.",
        },
        { status: 400 }
      );
    }

    const elapsedMs = Date.now() - paidAt.getTime();
    if (elapsedMs > SEVEN_DAYS_MS || elapsedMs < 0) {
      return NextResponse.json(
        {
          error:
            "O prazo de 7 dias da garantia após a aprovação do pagamento já expirou.",
          code: "REFUND_WINDOW_EXPIRED",
        },
        { status: 400 }
      );
    }

    // Bloqueia solicitação duplicada para o mesmo pagamento (nunca retorna reason ou adminNotes)
    const existing = await prisma.refundRequest.findUnique({
      where: { paymentId },
      select: {
        id: true,
        paymentId: true,
        status: true,
        requestedAt: true,
        processedAt: true,
      },
    });

    if (existing) {
      return NextResponse.json(
        {
          error: "Já existe uma solicitação de reembolso registrada para este pagamento.",
          code: "REFUND_ALREADY_REQUESTED",
          request: serializeRefundConflictPublic(existing),
        },
        { status: 409 }
      );
    }

    const amountPaid = await resolveRealAmountPaid({
      gateway: sub.gateway,
      paymentId,
      storedAmountPaid: sub.lastAmountPaid,
      lastBillingCycle: sub.lastBillingCycle,
      planPriceMonth: sub.plan.priceMonth,
      planPriceYear: sub.plan.priceYear,
    });

    const requestedAt = new Date();
    const created = await prisma.$transaction(async (tx) => {
      const reqRecord = await tx.refundRequest.create({
        data: {
          userId: user.id,
          subscriptionId: sub.id,
          paymentId,
          planName: sub.plan.name,
          amountPaid,
          reason,
          status: "PENDING",
          paidAt,
          requestedAt,
        },
      });

      await tx.activityLog.create({
        data: {
          userId: user.id,
          action: "REFUND_REQUESTED",
          entityId: paymentId,
          description: `Solicitação de reembolso (garantia de 7 dias) registrada para pagamento #${paymentId}.`,
        },
      });

      return reqRecord;
    });

    await Promise.allSettled([
      sendRefundRequestConfirmationEmail({
        to: user.email,
        userName: user.name,
        paymentId,
        planName: sub.plan.displayName || sub.plan.name,
        requestedAt,
      }),
      sendRefundRequestAdminAlertEmail({
        userId: user.id,
        userName: user.name,
        userEmail: user.email,
        paymentId,
        planName: sub.plan.displayName || sub.plan.name,
        amountPaid,
        paidAt,
        requestedAt,
        reason,
      }),
    ]);

    return NextResponse.json(
      {
        success: true,
        message:
          "Solicitação registrada com sucesso. Confira seu e-mail; o reembolso será processado manualmente no Mercado Pago em até 2 dias úteis.",
        request: serializeRefundRequestPublic(created),
      },
      { status: 201 }
    );
  } catch (error: any) {
    if (error?.code === "P2002") {
      return NextResponse.json(
        {
          error: "Já existe uma solicitação de reembolso registrada para este pagamento.",
          code: "REFUND_ALREADY_REQUESTED",
        },
        { status: 409 }
      );
    }
    console.error("Erro ao registrar pedido de reembolso:", error);
    return NextResponse.json(
      { error: "Erro interno ao registrar solicitação de reembolso." },
      { status: 500 }
    );
  }
}
