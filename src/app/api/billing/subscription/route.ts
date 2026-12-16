import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getUserPlanAndUsage, isSubscriptionActive } from "@/lib/permissions";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export async function GET(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }

    const [userContext, availablePlans, latestRefundRequest] = await Promise.all([
      getUserPlanAndUsage(session.id),
      prisma.plan.findMany({
        orderBy: { priceMonth: "asc" },
        select: {
          id: true,
          name: true,
          displayName: true,
          priceMonth: true,
          priceYear: true,
          maxQRCodes: true,
          maxQRCodesYear: true,
          maxDynamicQRs: true,
          dynamicQRs: true,
          analytics: true,
          exportSvg: true,
          exportPdf: true,
          customLogo: true,
          campaigns: true,
        },
      }),
      prisma.refundRequest.findFirst({
        where: { userId: session.id },
        orderBy: { requestedAt: "desc" },
      }),
    ]);

    if (!userContext) {
      return NextResponse.json({ error: "Usuário não encontrado." }, { status: 404 });
    }

    const sub = userContext.subscription;
    const isActive = isSubscriptionActive(sub);

    const lastPaymentId = sub?.lastPaymentId || (sub?.gateway === "mercadopago" ? sub?.gatewaySubscriptionId : null) || null;
    const lastPaidAt = sub?.lastPaidAt ? new Date(sub.lastPaidAt) : null;
    const subAllowsGuarantee = Boolean(
      sub &&
        sub.status !== "REFUNDED" &&
        sub.status !== "CHARGED_BACK" &&
        (sub.status === "ACTIVE" || sub.status === "CANCELED")
    );
    const withinSevenDays = Boolean(
      subAllowsGuarantee &&
        lastPaidAt &&
        Date.now() - lastPaidAt.getTime() <= SEVEN_DAYS_MS &&
        Date.now() - lastPaidAt.getTime() >= 0
    );

    const hasPendingRefundForPayment = Boolean(
      latestRefundRequest &&
        lastPaymentId &&
        latestRefundRequest.paymentId === lastPaymentId
    );

    return NextResponse.json({
      plan: userContext.plan,
      availablePlans,
      subscription: sub
        ? {
            id: sub.id,
            status: sub.status,
            gateway: sub.gateway,
            lastPaymentId,
            lastPaidAt: sub.lastPaidAt || null,
            lastBillingCycle: sub.lastBillingCycle || (userContext.isYearly ? "year" : "month"),
            currentPeriodStart: sub.currentPeriodStart,
            currentPeriodEnd: sub.currentPeriodEnd,
            cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
            canceledAt: sub.canceledAt,
            isActive,
            hasCustomerPortal:
              sub.gateway === "stripe" &&
              typeof sub.gatewayCustomerId === "string" &&
              sub.gatewayCustomerId.trim().length > 0,
          }
        : null,
      refund: {
        eligible: withinSevenDays && !hasPendingRefundForPayment && Boolean(lastPaymentId),
        withinSevenDays,
        lastPaymentId,
        lastPaidAt: sub?.lastPaidAt || null,
        deadlineAt: lastPaidAt ? new Date(lastPaidAt.getTime() + SEVEN_DAYS_MS).toISOString() : null,
        latestRequest: latestRefundRequest
          ? {
              id: latestRefundRequest.id,
              paymentId: latestRefundRequest.paymentId,
              status: latestRefundRequest.status,
              requestedAt: latestRefundRequest.requestedAt,
              processedAt: latestRefundRequest.processedAt,
            }
          : null,
      },
      usage: {
        qrCodes: userContext.qrCodeCount,
        maxQRCodes: userContext.plan?.maxQRCodes ?? 5,
        remainingQRCodes: Math.max(0, (userContext.plan?.maxQRCodes ?? 5) - userContext.qrCodeCount),
        totalQrCodes: userContext.totalQrCodeCount || 0,
        activeStaticCount: userContext.activeStaticCount ?? 0,
        activeDynamicCount: userContext.activeDynamicCount ?? 0,
        maxStaticQRs: userContext.maxStaticQRs ?? 5,
        maxDynamicQRs: userContext.maxDynamicQRs ?? null,
        resolvedFreeDynamicQrId: userContext.resolvedFreeDynamicQrId ?? null,
        analyticsTier: userContext.analyticsTier ?? "full",
        isYearly: Boolean(userContext.isYearly),
        currentMonthStart: userContext.currentMonthStart || null,
        currentMonthEnd: userContext.currentMonthEnd || null,
      },
    }, {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
        Pragma: "no-cache",
        Expires: "0",
      },
    });
  } catch (error: any) {
    console.error("Erro ao obter detalhes da assinatura:", error);
    return NextResponse.json(
      { error: "Falha ao consultar assinatura." },
      { status: 500 }
    );
  }
}
