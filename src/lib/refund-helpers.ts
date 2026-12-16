export interface RefundRequestPublicView {
  id: string;
  paymentId: string;
  planName: string | null;
  amountPaid: number | null;
  status: string;
  paidAt: Date;
  requestedAt: Date;
  processedAt: Date | null;
}

/**
 * Serialização pública do pedido de reembolso (omite adminNotes).
 */
export function serializeRefundRequestPublic(reqRecord: RefundRequestPublicView): RefundRequestPublicView {
  return {
    id: reqRecord.id,
    paymentId: reqRecord.paymentId,
    planName: reqRecord.planName,
    amountPaid: reqRecord.amountPaid,
    status: reqRecord.status,
    paidAt: reqRecord.paidAt,
    requestedAt: reqRecord.requestedAt,
    processedAt: reqRecord.processedAt,
  };
}

/**
 * Serialização mínima para conflito 409 (omite reason, adminNotes e userId).
 */
export function serializeRefundConflictPublic(reqRecord: {
  id: string;
  paymentId: string;
  status: string;
  requestedAt: Date;
  processedAt: Date | null;
}) {
  return {
    id: reqRecord.id,
    paymentId: reqRecord.paymentId,
    status: reqRecord.status,
    requestedAt: reqRecord.requestedAt,
    processedAt: reqRecord.processedAt,
  };
}

async function fetchMercadoPagoPaymentAmount(paymentId: string): Promise<number | null> {
  const token = process.env.MERCADO_PAGO_ACCESS_TOKEN?.trim();
  if (!token) return null;

  const res = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(paymentId)}`, {
    method: "GET",
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (!res.ok) return null;

  const data = await res.json();
  const amount = Number(data?.transaction_amount);
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

/**
 * Obtém o valor real pago:
 * 1) Subscription.lastAmountPaid gravado na aprovação;
 * 2) Consulta somente-leitura no Mercado Pago (GET /v1/payments/{id}) quando ausente;
 * 3) Fallback para o preço do plano/ciclo caso gateway não forneça o valor.
 */
export async function resolveRealAmountPaid(params: {
  gateway?: string | null;
  paymentId: string;
  storedAmountPaid?: number | null;
  lastBillingCycle?: string | null;
  planPriceMonth?: number | null;
  planPriceYear?: number | null;
  fetchPaymentAmount?: (paymentId: string) => Promise<number | null>;
}): Promise<number> {
  if (
    typeof params.storedAmountPaid === "number" &&
    Number.isFinite(params.storedAmountPaid) &&
    params.storedAmountPaid > 0
  ) {
    return Number(params.storedAmountPaid.toFixed(2));
  }

  if (params.gateway === "mercadopago") {
    try {
      const fetched = params.fetchPaymentAmount
        ? await params.fetchPaymentAmount(params.paymentId)
        : await fetchMercadoPagoPaymentAmount(params.paymentId);
      if (typeof fetched === "number" && Number.isFinite(fetched) && fetched > 0) {
        return Number(fetched.toFixed(2));
      }
    } catch {
      // Fallback silencioso para valor de tabela caso MP GET falhe
    }
  }

  const isYearly = params.lastBillingCycle === "year";
  const fallback = isYearly ? Number(params.planPriceYear || 0) : Number(params.planPriceMonth || 0);
  return Number.isFinite(fallback) ? Number(fallback.toFixed(2)) : 0;
}
